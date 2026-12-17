import type {
  CheckboxProps,
  DividerProps,
  DynamicTableProps,
  ImageListItem,
  ImageListProps,
  ImageProps,
  PageNumberProps,
  RenderResult,
  ReportTemplate,
  RichTextProps,
  RuntimeTableData,
  TableProps,
  TableRuleStyle,
  TemplateElement,
  TextProps,
  ValidationIssue
} from './types'
import { getPageFooterHeight, getPageHeaderHeight, isFooterElement, isHeaderElement } from './pageLayout'
import { resolveDynamicTable } from './dynamicTable'
import { compileReport, type CompileReportOptions } from './compileReport'
import { round } from './factory'
import { formatBoundValue, getFieldValue, VARIABLE_RE } from './binding'

export { formatBoundValue, getFieldValue } from './binding'
import {
  getEffectiveSpan,
  getMergeAt,
  isCoveredByMerge,
  resolveCellFormat,
  resolveColumnWidths
} from './table'

const ALLOWED_RICH_TAGS = new Set([
  'P',
  'BR',
  'SPAN',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'UL',
  'OL',
  'LI',
  'DIV',
  'H1',
  'H2',
  'H3',
  'H4',
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TH',
  'TD'
])

const ALLOWED_STYLE_PROPS = new Set([
  'color',
  'font-size',
  'font-weight',
  'font-style',
  'font-family',
  'text-align',
  'text-decoration',
  'line-height',
  'letter-spacing',
  'background-color'
])

const ALLOWED_QUILL_CLASS = /^ql-size-(small|large|huge)$/

function filterClass(value: string): string {
  return value
    .split(/\s+/)
    .map(item => item.trim())
    .filter(Boolean)
    .filter(item => ALLOWED_QUILL_CLASS.test(item))
    .join(' ')
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function escapeAttr(value: unknown): string {
  return escapeHtml(value).replace(/`/g, '&#96;')
}

function nl2br(value: string): string {
  return value.replace(/\r\n|\r|\n/g, '<br/>')
}

function filterStyle(style: string): string {
  return style
    .split(';')
    .map(item => item.trim())
    .filter(Boolean)
    .filter(item => {
      const [prop, ...rest] = item.split(':')
      if (!prop || rest.length === 0) return false
      const name = prop.trim().toLowerCase()
      const value = rest.join(':').trim().toLowerCase()
      if (!ALLOWED_STYLE_PROPS.has(name)) return false
      return !/url\s*\(|expression\s*\(|javascript:|@import/.test(value)
    })
    .join(';')
}

/** 富文本白名单清洗，避免模板中的原始 HTML 注入脚本 */
export function sanitizeRichText(html: string): string {
  if (!html) return ''
  if (typeof DOMParser === 'undefined') return escapeHtml(html)

  const doc = new DOMParser().parseFromString(`<div id="__rt_root__">${html}</div>`, 'text/html')
  const root = doc.getElementById('__rt_root__')
  if (!root) return ''

  const walk = (node: Element) => {
    Array.from(node.children).forEach(child => {
      if (!ALLOWED_RICH_TAGS.has(child.tagName)) {
        child.replaceWith(doc.createTextNode(child.textContent || ''))
        return
      }

      const style = child.getAttribute('style')
      const className = child.getAttribute('class')
      Array.from(child.attributes).forEach(attr => child.removeAttribute(attr.name))
      if (style) child.setAttribute('style', filterStyle(style))
      if (className) {
        const safeClass = filterClass(className)
        if (safeClass) child.setAttribute('class', safeClass)
      }

      walk(child)
    })
  }

  walk(root)
  return root.innerHTML
}

/** 把 list/imageList 字段值归一化成图片项，兼容字符串、URL 对象和 { images: [...] } */
export function normalizeImageListValue(value: any): ImageListItem[] {
  const toItem = (raw: any): ImageListItem | null => {
    if (!raw) return null
    if (typeof raw === 'string') return raw.trim() ? { src: raw } : null
    if (typeof raw === 'object') {
      const src = raw.src ?? raw.url ?? raw.path ?? raw.image ?? raw.imageUrl ?? raw.fileUrl ?? raw.value
      if (typeof src === 'string' && src.trim()) {
        return {
          src,
          alt: raw.alt || raw.name || raw.title || ''
        }
      }
    }
    return null
  }
  if (Array.isArray(value)) {
    return value.flatMap(item => normalizeImageListValue(item))
  }
  if (value && typeof value === 'object') {
    if (Array.isArray(value.images)) return normalizeImageListValue(value.images)
    const item = toItem(value)
    return item ? [item] : []
  }
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map(item => item.trim())
      .filter(Boolean)
      .map(src => ({ src }))
  }
  return []
}

function createDiagnostics() {
  const issues: ValidationIssue[] = []
  const seen = new Set<string>()
  return {
    issues,
    warn(message: string, elementId?: string) {
      const key = `${elementId ?? ''}|${message}`
      if (seen.has(key)) return
      seen.add(key)
      issues.push({ level: 'warning', message, elementId })
    },
    error(message: string, elementId?: string) {
      const key = `${elementId ?? ''}|${message}`
      if (seen.has(key)) return
      seen.add(key)
      issues.push({ level: 'error', message, elementId })
    }
  }
}

type Diagnostics = ReturnType<typeof createDiagnostics>

function resolveValue(
  key: string,
  data: Record<string, any>,
  format: string,
  defaultValue: string,
  diagnostics: Diagnostics,
  element: TemplateElement
): string {
  if (!key) return defaultValue
  const raw = getFieldValue(data, key)
  if (raw === undefined || raw === null) {
    diagnostics.warn(`字段「${key}」在样例数据中不存在，预览将显示为空`, element.id)
  }
  return formatBoundValue(raw, element.binding, data, element)
}

function interpolate(text: string, data: Record<string, any>, diagnostics: Diagnostics, element: TemplateElement): string {
  if (!text) return ''
  return text.replace(VARIABLE_RE, (_match, key: string) => {
    const value = resolveValue(key, data, element.binding.format, element.binding.defaultValue, diagnostics, element)
    return escapeHtml(value)
  })
}

function elementStyleObject(el: TemplateElement, top: number): Record<string, string | number> {
  const s = el.style
  return {
    position: 'absolute',
    left: `${round(el.x)}mm`,
    top: `${round(top)}mm`,
    width: `${round(el.width)}mm`,
    height: `${round(el.height)}mm`,
    zIndex: el.z,
    transform: `rotate(${el.rotate}deg)`,
    fontFamily: s.fontFamily,
    fontSize: `${s.fontSize}px`,
    fontWeight: s.fontWeight,
    fontStyle: s.fontStyle,
    color: s.color,
    background: s.background,
    textAlign: s.textAlign,
    lineHeight: s.lineHeight,
    letterSpacing: `${s.letterSpacing}px`,
    textDecoration: s.textDecoration,
    borderWidth: `${s.borderWidth}px`,
    borderStyle: s.borderStyle,
    borderColor: s.borderColor,
    borderRadius: `${s.borderRadius}px`,
    padding: `${s.padding}px`,
    opacity: s.opacity,
    boxSizing: 'border-box',
    overflow: 'hidden'
  }
}

function styleObjectToCss(style: Record<string, string | number>): string {
  return Object.entries(style)
    .map(([key, value]) => `${key.replace(/[A-Z]/g, match => `-${match.toLowerCase()}`)}:${value}`)
    .join(';')
}

/** 编辑画布与导出共用同一套元素样式 */
export function elementBoxStyle(el: TemplateElement, top = el.y): Record<string, string | number> {
  return elementStyleObject(el, top)
}

export function elementBoxCss(el: TemplateElement, top = el.y): string {
  return styleObjectToCss(elementStyleObject(el, top))
}

function renderCheckbox(el: TemplateElement, data: Record<string, any>, diagnostics: Diagnostics, top: number): string {
  const props = el.props as CheckboxProps
  const key = el.key || el.binding.key
  if (!key) diagnostics.warn('复选框没有绑定字段', el.id)
  const raw = key ? getFieldValue(data, key) : false
  const checked = Boolean(raw)
  const text = interpolate(props.text || '', data, diagnostics, el)
  return `<div style="${elementBoxCss(el, top)}"><input type="checkbox" ${checked ? 'checked' : ''} style="width:3.2mm;height:3.2mm;vertical-align:middle;margin:0 1mm 0 0"/><span style="vertical-align:middle">${text}</span></div>`
}

function renderTable(
  el: TemplateElement,
  data: Record<string, any>,
  diagnostics: Diagnostics,
  top: number,
  headersOverride?: string[],
  rowsOverride?: string[][],
  rowOffset = 0
): string {
  const props = el.props as TableProps
  const borderColor = props.borderColor || '#333333'
  const padding = props.cellPadding ?? 2
  const borderWidth = Math.max(0, Number(props.borderWidth ?? 1))
  const borderStyle = ['solid', 'dashed', 'dotted', 'none'].includes(props.borderStyle) ? props.borderStyle : 'solid'
  const showSides = props.showSideBorders !== false
  const headers = headersOverride ?? (props.headers || [])
  const rows = rowsOverride ?? (props.rows || [])
  const columnCount = Math.max(1, headers.length, ...rows.map(row => (row || []).length))
  const columnWidths = resolveColumnWidths(props, columnCount, el.width)
  const colgroup = `<colgroup>${columnWidths.map(width => `<col style="width:${width}%"/>`).join('')}</colgroup>`

  const cellStyleCss = (
    section: 'header' | 'body',
    rowIndex: number,
    colIndex: number,
    colSpan: number,
    ruleStyle: TableRuleStyle
  ): string => {
    const isHeader = section === 'header'
    const color = ruleStyle.borderColor || (isHeader ? props.headerBorderColor || borderColor : borderColor)
    const border = `${borderWidth}px ${borderStyle} ${escapeAttr(color)}`
    const left = showSides || colIndex > 0 ? border : 'none'
    const right = showSides || colIndex + colSpan - 1 < columnCount - 1 ? border : 'none'
    const background = ruleStyle.background || (isHeader ? props.headerBg || '#f2f3f5' : props.cellBg || 'transparent')
    const textColor = ruleStyle.color || (isHeader ? props.headerColor || '#000000' : 'inherit')
    const fontWeight = ruleStyle.fontWeight ?? (isHeader ? Number(props.headerFontWeight ?? 700) : 400)
    const textAlign =
      ruleStyle.textAlign ||
      (isHeader ? props.headerTextAlign : props.cellTextAlign) ||
      (isHeader ? 'center' : 'left')
    const height = props.cellHeight > 0 ? `height:${props.cellHeight}px;` : ''
    return `border-top:${border};border-bottom:${border};border-left:${left};border-right:${right};padding:${padding}px;${height}background:${escapeAttr(background)};color:${escapeAttr(textColor)};font-weight:${fontWeight};text-align:${textAlign};word-break:break-word;white-space:pre-wrap;`
  }

  const buildCells = (
    section: 'header' | 'body',
    values: string[],
    rowIndex: number,
    maxRows: number,
    tag: 'th' | 'td'
  ): string => {
    return Array.from({ length: columnCount }, (_, colIndex) => {
      if (isCoveredByMerge(props.merges, section, rowIndex, colIndex)) return ''
      const merge = getMergeAt(props.merges, section, rowIndex, colIndex)
      const span = merge ? getEffectiveSpan(merge, rowIndex, colIndex, maxRows, columnCount) : { rowSpan: 1, colSpan: 1 }
      const value = values[colIndex] ?? ''
      const format = resolveCellFormat(props.styleRules, data, section, rowIndex, colIndex, value)
      const content = format.fromCode
        ? nl2br(escapeHtml(format.text))
        : nl2br(interpolate(format.text, data, diagnostics, el))
      return `<${tag} rowspan="${span.rowSpan}" colspan="${span.colSpan}" style="${cellStyleCss(
        section,
        rowIndex,
        colIndex,
        span.colSpan,
        format.style
      )}">${content}</${tag}>`
    }).join('')
  }

  const head =
    props.showHeader !== false ? `<thead><tr>${buildCells('header', headers, 0, 1, 'th')}</tr></thead>` : ''
  const body = `<tbody>${rows
    .map(
      (row, rowIndex) =>
        `<tr>${buildCells('body', row || [], rowIndex + rowOffset, rowOffset + rows.length, 'td')}</tr>`
    )
    .join('')}</tbody>`
  return `<div style="${elementBoxCss(el, top)};padding:0;border-width:0;border-style:none;background:transparent"><table style="width:100%;height:${props.cellHeight > 0 ? 'auto' : '100%'};border-collapse:collapse;table-layout:fixed;font-size:inherit;color:inherit;font-family:inherit">${colgroup}${head}${body}</table></div>`
}
function renderPageNumber(el: TemplateElement, currentPage: number, totalPages: number, top: number): string {
  const props = el.props as PageNumberProps
  if (props.hideSinglePage && totalPages <= 1) return ''
  const page = Math.max(1, Number(props.startPage) || 1) + currentPage - 1
  let text = ''
  if (props.format === 'X/Y') text = `${page}/${totalPages}`
  else if (props.format === '第X页') text = `第${page}页`
  else text = `第${page}页/共${totalPages}页`
  return `<div style="${elementBoxCss(el, top)}"><span style="white-space:pre-wrap">${escapeHtml(text)}</span></div>`
}

function renderElement(
  el: TemplateElement,
  data: Record<string, any>,
  diagnostics: Diagnostics,
  top: number,
  currentPage: number,
  totalPages: number
): string {
  if (el.hidden) return ''

  switch (el.type) {
    case 'text': {
      const props = el.props as TextProps
      const key = el.key || el.binding.key
      const runtimeText = el.props.__runtimeText
      if (runtimeText !== undefined) {
        return `<div style="${elementBoxCss(el, top)}"><span style="white-space:pre-wrap">${nl2br(
          escapeHtml(runtimeText)
        )}</span></div>`
      }
      let text = props.text || ''
      if (!text && key) {
        text = resolveValue(key, data, el.binding.format, el.binding.defaultValue, diagnostics, el)
        return `<div style="${elementBoxCss(el, top)}"><span style="white-space:pre-wrap">${nl2br(escapeHtml(text))}</span></div>`
      }
      const html = nl2br(interpolate(text, data, diagnostics, el))
      return `<div style="${elementBoxCss(el, top)}"><span style="white-space:pre-wrap">${html}</span></div>`
    }
    case 'placeholder': {
      const key = el.key || el.binding.key
      const runtimeText = el.props.__runtimeText
      if (runtimeText !== undefined) {
        return `<div style="${elementBoxCss(el, top)}"><span style="white-space:pre-wrap">${nl2br(
          escapeHtml(runtimeText)
        )}</span></div>`
      }
      if (!key) {
        diagnostics.warn('占位符没有绑定字段', el.id)
        return `<div style="${elementBoxCss(el, top)}"></div>`
      }
      const value = resolveValue(key, data, el.binding.format, el.binding.defaultValue, diagnostics, el)
      return `<div style="${elementBoxCss(el, top)}"><span style="white-space:pre-wrap">${nl2br(escapeHtml(value))}</span></div>`
    }
    case 'richtext': {
      const props = el.props as RichTextProps
      const html = interpolate(props.html || '', data, diagnostics, el)
      return `<div style="${elementBoxCss(el, top)}">${sanitizeRichText(html)}</div>`
    }
    case 'image': {
      const props = el.props as ImageProps
      const rawSrc = props.src || (el.key || el.binding.key ? getFieldValue(data, el.key || el.binding.key) : '')
      const src = rawSrc ? interpolate(String(rawSrc), data, diagnostics, el) : ''
      if (!src || src.includes('{{')) {
        diagnostics.warn('图片元素没有可用的图片地址，预览将显示为空', el.id)
        return `<div style="${elementBoxCss(el, top)}"></div>`
      }
      return `<div style="${elementBoxCss(el, top)}"><img src="${escapeAttr(src)}" style="width:100%;height:100%;object-fit:${
        props.objectFit || 'contain'
      };display:block" alt="${escapeAttr(props.alt || '')}"/></div>`
    }
    case 'imageList': {
      const props = el.props as ImageListProps
      const key = el.key || el.binding.key
      const images = (
        key ? normalizeImageListValue(getFieldValue(data, key)) : props.images || []
      ).filter(item => item?.src)
      if (images.length === 0) {
        diagnostics.warn('多图片元素没有图片，预览将显示为空', el.id)
        return `<div style="${elementBoxCss(el, top)}"></div>`
      }
      const columns = Math.max(1, Number(props.columns) || 1)
      const gap = Math.max(0, Number(props.gap) || 0)
      const fit = props.objectFit === 'cover' ? 'cover' : 'contain'
      const itemBackground = props.showBackground === false ? 'transparent' : '#fafafa'
      const cells = images
        .map(item => {
          const src = interpolate(String(item.src || ''), data, diagnostics, el)
          if (!src || src.includes('{{')) return ''
          return `<div style="min-width:0;min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center;background:${itemBackground}"><img src="${escapeAttr(
            src
          )}" style="width:100%;height:100%;object-fit:${fit};display:block" alt="${escapeAttr(
            item.alt || ''
          )}"/></div>`
        })
        .join('')
      if (!cells) {
        diagnostics.warn('多图片元素没有可用的图片地址，预览将显示为空', el.id)
        return `<div style="${elementBoxCss(el, top)}"></div>`
      }
      return `<div style="${elementBoxCss(el, top)};display:grid;grid-template-columns:repeat(${columns},minmax(0,1fr));gap:${gap}mm;grid-auto-rows:minmax(0,1fr)">${cells}</div>`
    }
    case 'table':
    case 'dynamicTable': {
      const runtime = el.props.__runtimeTable as RuntimeTableData | undefined
      if (runtime) {
        return renderTable(
          el,
          data,
          diagnostics,
          top,
          runtime.headers,
          runtime.rows,
          Number(runtime.rowOffset) || 0
        )
      }
      if (el.type === 'table') return renderTable(el, data, diagnostics, top)
      const props = el.props as DynamicTableProps
      const key = el.key || el.binding.key
      const raw = key ? getFieldValue(data, key) : undefined
      if (!key) diagnostics.warn('动态表格没有绑定数据字段', el.id)
      const resolved = resolveDynamicTable(props, raw, data)
      if (resolved.error) diagnostics.warn(`动态表格转换代码执行失败：${resolved.error}`, el.id)
      return renderTable(el, data, diagnostics, top, resolved.headers, resolved.rows)
    }
    case 'divider': {
      const props = el.props as DividerProps
      const thickness = Math.max(1, Number(props.thickness) || 1)
      return `<div style="${elementBoxCss(el, top)};display:flex;align-items:center"><div style="width:100%;height:${thickness}px;background:${escapeAttr(
        props.color || '#000000'
      )}"></div></div>`
    }
    case 'pageNumber':
      return renderPageNumber(el, currentPage, totalPages, top)
    case 'checkbox':
      return renderCheckbox(el, data, diagnostics, top)
    default:
      return ''
  }
}

function pageIndexOf(el: TemplateElement, pageHeight: number, pageCount: number): number {
  const index = Math.floor(el.y / pageHeight)
  return Math.max(0, Math.min(pageCount - 1, index))
}

export { isFooterElement, isHeaderElement } from './pageLayout'

export function renderTemplateHtml(
  template: ReportTemplate,
  rawData: Record<string, any> = {},
  options: CompileReportOptions = {}
): RenderResult {
  const diagnostics = createDiagnostics()
  const compiled = compileReport(template, rawData, options)
  compiled.diagnostics.forEach(issue => diagnostics.warn(issue.message, issue.elementId))
  const data = compiled.data
  const effectiveTemplate = compiled.template
  const settings = effectiveTemplate.settings
  const pageWidth = compiled.pageWidth
  const pageHeight = compiled.pageHeight
  const pageCount = compiled.pageCount
  const headerHeight = getPageHeaderHeight(settings, 0)
  const footerHeight = getPageFooterHeight(settings, 0)
  const allElements = effectiveTemplate.elements || []
  const elements = compiled.elements

  allElements.forEach(el => {
    if (el.hidden) return
    if (el.x < 0 || el.y < 0 || el.x + el.width > pageWidth + 0.5 || el.y + el.height > pageHeight * pageCount + 0.5) {
      diagnostics.warn(`元素「${el.name}」超出画布范围，打印时可能被裁剪`, el.id)
    }
  })

  const headerElements = elements.filter(el => !el.hidden && isHeaderElement(el, headerHeight, pageHeight))
  const footerElements = elements.filter(el => !el.hidden && isFooterElement(el, footerHeight, pageHeight))
  const bodyElements = elements.filter(el => !el.hidden && !headerElements.includes(el) && !footerElements.includes(el))
  const pageBackground = escapeAttr(settings.backgroundColor || '#ffffff')

  const pages: string[] = []
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const isCover = settings.cover && pageIndex === 0
    const isBackCover = settings.backCover && pageIndex === pageCount - 1
    const showHeader = isCover ? settings.showHeaderOnCover : isBackCover ? settings.showHeaderOnBackCover : true
    const showFooter = isCover ? settings.showFooterOnCover : isBackCover ? settings.showFooterOnBackCover : true

    const pageFooterHeight = getPageFooterHeight(settings, pageIndex)
    const headerHtml = showHeader
      ? headerElements
          .map(el => renderElement(el, data, diagnostics, el.y, pageIndex + 1, pageCount))
          .join('')
      : ''
    const footerHtml = showFooter
      ? footerElements
          .map(el => {
            const offset = el.y - (pageHeight - footerHeight)
            return renderElement(
              el,
              data,
              diagnostics,
              pageHeight - pageFooterHeight + offset,
              pageIndex + 1,
              pageCount
            )
          })
          .join('')
      : ''
    const bodyHtml = bodyElements
      .filter(el => pageIndexOf(el, pageHeight, pageCount) === pageIndex)
      .map(el => {
        if (el.y + el.height > (pageIndex + 1) * pageHeight + 0.5) {
          diagnostics.warn(`元素「${el.name}」跨页，单页预览会被裁剪`, el.id)
        }
        return renderElement(el, data, diagnostics, el.y - pageIndex * pageHeight, pageIndex + 1, pageCount)
      })
      .join('')

    const classes = ['rt-page']
    if (isCover) classes.push('rt-cover')
    if (isBackCover) classes.push('rt-back-cover')

    pages.push(
      `<section class="${classes.join(' ')}" data-page="${pageIndex + 1}" style="width:${pageWidth}mm;height:${pageHeight}mm;background:${pageBackground}">${headerHtml}${bodyHtml}${footerHtml}</section>`
    )
  }

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8"/>
<title>${escapeHtml(settings.name || '报告模板')}</title>
<style>
  @page { size: ${pageWidth}mm ${pageHeight}mm; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: ${escapeAttr(settings.defaultFontFamily || 'SimSun, 宋体, serif')};
    color: #000;
    background: #e9ebef;
    -webkit-print-color-adjust: ${settings.printBackground ? 'exact' : 'economy'};
    print-color-adjust: ${settings.printBackground ? 'exact' : 'economy'};
  }
  .rt-page {
    position: relative;
    overflow: hidden;
    background: #fff;
    margin: 0 auto;
  }
  .rt-page + .rt-page { margin-top: 20px; }
  .rt-page table { border-collapse: collapse; }
  .rt-page img { max-width: 100%; }
  .rt-page p { margin: 0; }
  .rt-page .ql-size-small { font-size: 0.75em; }
  .rt-page .ql-size-large { font-size: 1.5em; }
  .rt-page .ql-size-huge { font-size: 2.5em; }
  @media screen {
    body { padding: 24px 0; }
    .rt-page { box-shadow: 0 4px 18px rgba(0, 0, 0, 0.12); }
  }
  @media print {
    body { padding: 0; background: #fff; }
    .rt-page { margin: 0 !important; box-shadow: none !important; page-break-after: always; break-after: page; }
    .rt-page:last-child { page-break-after: auto; break-after: auto; }
  }
</style>
</head>
<body>
${pages.join('\n')}
</body>
</html>`

  return { html, diagnostics: diagnostics.issues, pageCount }
}

export function renderElementToHtml(el: TemplateElement, top = el.y): string {
  const diagnostics = createDiagnostics()
  return renderElement(el, {}, diagnostics, top, 1, 1)
}
