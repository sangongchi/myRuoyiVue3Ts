import {
  AlignmentType,
  BorderStyle,
  Document,
  FrameAnchorType,
  FrameWrap,
  HeightRule,
  ImageRun,
  LineRuleType,
  PageBreak,
  PageNumber,
  PageOrientation,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableAnchorType,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType
} from 'docx'
import { htmlToRuns } from 'docx/html'
import type {
  CheckboxProps,
  DividerProps,
  DynamicTableProps,
  ElementStyle,
  FieldDictionary,
  ImageListProps,
  ImageProps,
  PageNumberProps,
  ReportTemplate,
  RichTextProps,
  RuntimeTableData,
  TableProps,
  TemplateElement,
  TextProps
} from './types'
import { getPageFooterHeight, getPageHeaderHeight, isFooterElement, isHeaderElement } from './pageLayout'
import { resolveDynamicTable } from './dynamicTable'
import { escapeHtml, normalizeImageListValue, sanitizeRichText } from './serializer'
import { formatBoundValue, getFieldValue } from './binding'
import { compileReport, type CompileReportOptions } from './compileReport'
import { getEffectiveSpan, getMergeAt, isCoveredByMerge, resolveCellFormat, resolveColumnWidths } from './table'
import { todayStamp } from './templateIO'
import { hexColor, isSolidColor, mmToPx, mmToTwip, pxToHalfPoint, pxToTwip } from './wordUnits'

type WordBlock = Paragraph | Table
type WordImageType = 'png' | 'jpg' | 'gif' | 'bmp'

interface LoadedImage {
  data: Uint8Array
  type: WordImageType
  width: number
  height: number
}

const VARIABLE_RE = /\{\{\s*([^{}\s]+)\s*\}\}/g
const IMAGE_CACHE = new Map<string, Promise<LoadedImage | null>>()

/** 生成 Word 文档并触发下载 */
export async function exportTemplateWord(
  template: ReportTemplate,
  dictionary: FieldDictionary,
  options: CompileReportOptions = {}
): Promise<{ filename: string; diagnostics: string[] }> {
  const result = await buildWordBlob(template, dictionary, options)
  saveBlob(result.blob, result.filename)
  return { filename: result.filename, diagnostics: result.diagnostics }
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 构建 Word Blob，便于测试或后端上传复用 */
export async function buildWordBlob(
  template: ReportTemplate,
  dictionary: FieldDictionary,
  options: CompileReportOptions = {}
): Promise<{ blob: Blob; filename: string; diagnostics: string[] }> {
  const diagnostics: string[] = []
  const seenDiagnostics = new Set<string>()
  const warn = (message: string) => {
    if (seenDiagnostics.has(message)) return
    seenDiagnostics.add(message)
    diagnostics.push(message)
  }

  const compiled = compileReport(template, dictionary.sampleData, options)
  compiled.diagnostics.forEach(issue => warn(issue.message))
  const data = compiled.data
  const effective = compiled.template
  const settings = effective.settings
  const pageWidth = compiled.pageWidth
  const pageHeight = compiled.pageHeight
  const pageCount = compiled.pageCount
  const headerHeight = getPageHeaderHeight(settings, 0)
  const footerHeight = getPageFooterHeight(settings, 0)
  const visibleElements = compiled.elements.filter(element => !element.hidden)

  visibleElements.forEach(element => {
    if (element.x < 0 || element.y < 0 || element.x + element.width > pageWidth + 0.5) {
      warn(`元素「${element.name}」超出画布范围，Word 中可能被裁剪`)
    }
    if (element.rotate) warn(`元素「${element.name}」设置了旋转，Word 暂不支持旋转，已按未旋转导出`)
    if (Number(element.style.opacity) < 1) warn(`元素「${element.name}」设置了透明度，Word 导出会忽略该属性`)
    if (Number(element.style.borderRadius) > 0) warn(`元素「${element.name}」设置了圆角，Word 导出会忽略该属性`)
    if (
      !isSolidColor(element.style.background) &&
      element.style.background &&
      element.style.background.includes('gradient')
    ) {
      warn(`元素「${element.name}」使用了渐变背景，Word 导出会忽略该属性`)
    }
  })

  const headerElements = visibleElements.filter(element => isHeaderElement(element, headerHeight, pageHeight))
  const footerElements = visibleElements.filter(element => isFooterElement(element, footerHeight, pageHeight))
  const bodyElements = visibleElements.filter(
    element => !headerElements.includes(element) && !footerElements.includes(element)
  )

  const children: WordBlock[] = []
  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const isCover = settings.cover && pageIndex === 0
    const isBackCover = settings.backCover && pageIndex === pageCount - 1
    const showHeader = isCover ? settings.showHeaderOnCover : isBackCover ? settings.showHeaderOnBackCover : true
    const showFooter = isCover ? settings.showFooterOnCover : isBackCover ? settings.showFooterOnBackCover : true

    const pageElements: Array<{ element: TemplateElement; top: number }> = []

    if (showHeader) {
      headerElements.forEach(element => pageElements.push({ element, top: element.y }))
    }

    const pageFooterHeight = getPageFooterHeight(settings, pageIndex)
    if (showFooter) {
      footerElements.forEach(element => {
        const offset = element.y - (pageHeight - footerHeight)
        pageElements.push({
          element,
          top: pageHeight - pageFooterHeight + offset
        })
      })
    }

    bodyElements
      .filter(element => pageIndexOf(element, pageHeight, pageCount) === pageIndex)
      .forEach(element => {
        if (element.y + element.height > (pageIndex + 1) * pageHeight + 0.5) {
          warn(`元素「${element.name}」跨页，Word 中可能被裁剪`)
        }
        pageElements.push({ element, top: element.y - pageIndex * pageHeight })
      })

    pageElements.sort((a, b) => {
      const zDiff = Number(a.element.z) - Number(b.element.z)
      if (zDiff !== 0) return zDiff
      return a.top - b.top
    })

    for (const item of pageElements) {
      const block = await buildBlock(item.element, item.top, data, pageIndex + 1, pageCount, warn)
      if (block) children.push(block)
    }

    if (pageIndex < pageCount - 1) {
      children.push(
        new Paragraph({
          children: [new PageBreak()],
          spacing: { before: 0, after: 0, line: 1, lineRule: LineRuleType.EXACT }
        })
      )
    }
  }

  if (children.length === 0) {
    children.push(new Paragraph({ children: [] }))
  }

  const orientation = pageWidth > pageHeight ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT
  const filename = `${settings.name || '报告模板'}_${todayStamp()}.docx`

  const document = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: fontOf(settings.defaultFontFamily),
            size: pxToHalfPoint(Number(settings.defaultFontSize) || 14)
          }
        }
      }
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: mmToTwip(pageWidth),
              height: mmToTwip(pageHeight),
              orientation
            },
            margin: { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0 }
          }
        },
        children
      }
    ]
  })

  const blob = await Packer.toBlob(document)
  return { blob, filename, diagnostics }
}

/* -------------------------------------------------------------------------- */
/* 元素映射                                                                    */
/* -------------------------------------------------------------------------- */

async function buildBlock(
  element: TemplateElement,
  top: number,
  data: Record<string, any>,
  currentPage: number,
  totalPages: number,
  warn: (message: string) => void
): Promise<WordBlock | null> {
  switch (element.type) {
    case 'text':
    case 'placeholder':
      return buildText(element, top, data)
    case 'richtext':
      return buildRichText(element, top, data, warn)
    case 'image':
      return buildImage(element, top, data, warn)
    case 'imageList':
      return buildImageList(element, top, data, warn)
    case 'table':
      return buildTable(element, top, data)
    case 'dynamicTable':
      return buildDynamicTable(element, top, data, warn)
    case 'divider':
      return buildDivider(element, top)
    case 'checkbox':
      return buildCheckbox(element, top, data)
    case 'pageNumber':
      return buildPageNumber(element, top, currentPage, totalPages, warn)
    case 'spacer':
    case 'pageBreak':
    default:
      return null
  }
}

function buildText(element: TemplateElement, top: number, data: Record<string, any>): Paragraph {
  const style = element.style
  const text = resolveElementText(element, data)
  const children = textRuns(text, element)
  return new Paragraph({
    frame: absoluteFrame(element, top),
    alignment: alignmentOf(style.textAlign),
    spacing: {
      before: pxToTwip(style.padding),
      after: 0,
      line: Math.round((Number(style.lineHeight) || 1.5) * 240)
    },
    indent: { left: pxToTwip(style.padding), right: pxToTwip(style.padding) },
    shading: solidShading(style.background),
    border: paragraphBorder(style),
    children
  })
}

async function buildRichText(
  element: TemplateElement,
  top: number,
  data: Record<string, any>,
  warn: (message: string) => void
): Promise<Paragraph> {
  const style = element.style
  const props = element.props as RichTextProps
  const html = sanitizeRichText(resolveHtmlText(props.html || '', data, element))
  const images = await collectHtmlImages(html)
  let children
  try {
    children = htmlToRuns(html, {
      images,
      stylesheet: `
        .ql-size-small { font-size: 0.75em; }
        .ql-size-large { font-size: 1.5em; }
        .ql-size-huge { font-size: 2.5em; }
      `,
      onWarning: warning => warn(`富文本元素「${element.name}」存在 Word 不支持的格式：${warning.message}`)
    })
  } catch {
    children = textRuns(stripHtml(html), element)
  }
  return new Paragraph({
    frame: absoluteFrame(element, top),
    alignment: alignmentOf(style.textAlign),
    spacing: {
      before: pxToTwip(style.padding),
      after: 0,
      line: Math.round((Number(style.lineHeight) || 1.5) * 240)
    },
    indent: { left: pxToTwip(style.padding), right: pxToTwip(style.padding) },
    shading: solidShading(style.background),
    border: paragraphBorder(style),
    children
  })
}

async function buildImage(
  element: TemplateElement,
  top: number,
  data: Record<string, any>,
  warn: (message: string) => void
): Promise<Paragraph | null> {
  const props = element.props as ImageProps
  const key = element.key || element.binding.key
  const rawSrc = props.src || (key ? getFieldValue(data, key) : '')
  const src = rawSrc ? interpolateText(String(rawSrc), data, element) : ''
  if (!src || src.includes('{{')) {
    warn(`图片元素「${element.name}」没有可用的图片地址`)
    return null
  }

  const loaded = await loadImageResource(src)
  if (!loaded) {
    warn(`图片元素「${element.name}」加载失败：${src}`)
    return null
  }

  const boxWidth = mmToPx(element.width)
  const boxHeight = mmToPx(element.height)
  const run = createImageRun(loaded, boxWidth, boxHeight, props.objectFit)

  return new Paragraph({
    frame: absoluteFrame(element, top),
    alignment: alignmentOf(element.style.textAlign),
    spacing: { before: 0, after: 0 },
    shading: solidShading(element.style.background),
    border: paragraphBorder(element.style),
    children: [run]
  })
}

async function buildImageList(
  element: TemplateElement,
  top: number,
  data: Record<string, any>,
  warn: (message: string) => void
): Promise<Table | null> {
  const props = element.props as ImageListProps
  const key = element.key || element.binding.key
  const images = (key ? normalizeImageListValue(getFieldValue(data, key)) : props.images || [])
    .map(item => {
      const src = item?.src ? interpolateText(String(item.src), data, element) : ''
      return { ...item, src }
    })
    .filter(item => item.src && !item.src.includes('{{'))
  if (images.length === 0) {
    warn(`多图片元素「${element.name}」没有可用图片`)
    return null
  }

  const columns = Math.max(1, Number(props.columns) || 1)
  const gap = Math.max(0, Number(props.gap) || 0)
  const rowCount = Math.ceil(images.length / columns)
  const cellWidth = element.width / columns
  const cellHeight = element.height / rowCount
  const columnWidths = Array.from({ length: columns }, () => mmToTwip(cellWidth))
  const fit = props.objectFit || 'contain'
  const background = props.showBackground === false ? '' : '#fafafa'

  const rows: TableRow[] = []
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const cells: TableCell[] = []
    for (let colIndex = 0; colIndex < columns; colIndex += 1) {
      const item = images[rowIndex * columns + colIndex]
      const children: Paragraph[] = []
      if (item?.src) {
        const loaded = await loadImageResource(item.src)
        if (loaded) {
          children.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 0 },
              children: [createImageRun(loaded, mmToPx(cellWidth), mmToPx(cellHeight), fit)]
            })
          )
        }
      }
      cells.push(
        new TableCell({
          width: { size: mmToTwip(cellWidth), type: WidthType.DXA },
          verticalAlign: VerticalAlign.CENTER,
          shading: solidShading(background),
          margins: {
            top: 0,
            bottom: 0,
            left: mmToTwip(gap / 2),
            right: mmToTwip(gap / 2)
          },
          children: children.length > 0 ? children : [new Paragraph({ children: [] })]
        })
      )
    }
    rows.push(new TableRow({ children: cells }))
  }

  return new Table({
    rows,
    width: { size: mmToTwip(element.width), type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    float: tableFloat(element, top),
    borders: noBorders()
  })
}

function buildDynamicTable(
  element: TemplateElement,
  top: number,
  data: Record<string, any>,
  warn: (message: string) => void
): Table | null {
  const runtime = element.props.__runtimeTable as RuntimeTableData | undefined

  if (runtime) {
    return buildTableWithData(
      element,
      top,
      data,
      runtime.headers,
      runtime.rows,
      Number(runtime.rowOffset) || 0
    )
  }

  const props = element.props as DynamicTableProps
  const key = element.key || element.binding.key
  const raw = key ? getFieldValue(data, key) : undefined
  const resolved = resolveDynamicTable(props, raw, data)
  if (resolved.error) warn(`动态表格「${element.name}」转换代码执行失败：${resolved.error}`)
  return buildTableWithData(element, top, data, resolved.headers, resolved.rows)
}

function buildTable(element: TemplateElement, top: number, data: Record<string, any>): Table | null {
  const runtime = element.props.__runtimeTable as RuntimeTableData | undefined
  if (runtime) {
    return buildTableWithData(
      element,
      top,
      data,
      runtime.headers,
      runtime.rows,
      Number(runtime.rowOffset) || 0
    )
  }
  const props = element.props as TableProps
  return buildTableWithData(element, top, data, props.headers || [], props.rows || [])
}

function buildTableWithData(
  element: TemplateElement,
  top: number,
  data: Record<string, any>,
  headers: string[],
  rows: string[][],
  rowOffset = 0
): Table | null {
  const props = element.props as TableProps
  if ((!headers || headers.length === 0) && (!rows || rows.length === 0)) return null

  const columnCount = Math.max(1, headers.length, ...rows.map(row => (row || []).length))
  const widthsPct = resolveColumnWidths(props, columnCount, element.width)
  const columnWidths = widthsPct.map(width => mmToTwip((element.width * width) / 100))
  const showHeader = props.showHeader !== false
  const headerBg = props.headerBg || '#f2f3f5'
  const bodyBg = props.cellBg || 'transparent'
  const borderWidth = Math.max(1, Number(props.borderWidth) || 1)
  const borderStyle = props.borderStyle || 'solid'
  const borderColor = props.borderColor || '#333333'
  const padding = Math.max(0, Number(props.cellPadding) || 0)

  const buildRow = (section: 'header' | 'body', values: string[], rowIndex: number, maxRows: number): TableRow => {
    const cells: TableCell[] = []
    for (let colIndex = 0; colIndex < columnCount; colIndex += 1) {
      if (isCoveredByMerge(props.merges, section, rowIndex, colIndex)) continue

      const merge = getMergeAt(props.merges, section, rowIndex, colIndex)
      const span = merge
        ? getEffectiveSpan(merge, rowIndex, colIndex, maxRows, columnCount)
        : { rowSpan: 1, colSpan: 1 }
      const sourceText = values?.[colIndex] ?? ''
      const format = resolveCellFormat(props.styleRules, data, section, rowIndex, colIndex, sourceText)
      const text = format.fromCode ? format.text : interpolateText(format.text, data, element)
      const isHeader = section === 'header'
      const textColor = format.style.color || (isHeader ? props.headerColor || '#000000' : element.style.color)
      const fontWeight = format.style.fontWeight ?? (isHeader ? Number(props.headerFontWeight ?? 700) : 400)
      const textAlign =
        format.style.textAlign ||
        (isHeader ? props.headerTextAlign : props.cellTextAlign) ||
        (isHeader ? 'center' : 'left')
      const background = format.style.background || (isHeader ? headerBg : bodyBg)
      const cellBorderColor =
        format.style.borderColor || (isHeader ? props.headerBorderColor || borderColor : borderColor)
      const width = columnWidths.slice(colIndex, colIndex + span.colSpan).reduce((sum, value) => sum + value, 0)

      cells.push(
        new TableCell({
          width: { size: width, type: WidthType.DXA },
          rowSpan: span.rowSpan > 1 ? span.rowSpan : undefined,
          columnSpan: span.colSpan > 1 ? span.colSpan : undefined,
          verticalAlign: VerticalAlign.CENTER,
          shading: solidShading(background),
          margins: {
            top: pxToTwip(padding),
            bottom: pxToTwip(padding),
            left: pxToTwip(padding),
            right: pxToTwip(padding)
          },
          borders: cellBorders(
            section,
            colIndex,
            span.colSpan,
            columnCount,
            borderWidth,
            borderStyle,
            cellBorderColor,
            props.showSideBorders !== false
          ),
          children: [
            new Paragraph({
              alignment: alignmentOf(textAlign),
              spacing: { before: 0, after: 0 },
              children: textRuns(text, element, {
                color: textColor,
                fontWeight,
                fontFamily: element.style.fontFamily,
                fontSize: element.style.fontSize
              })
            })
          ]
        })
      )
    }
    return new TableRow({
      tableHeader: section === 'header',
      ...(Number(props.cellHeight) > 0
        ? { height: { value: pxToTwip(Number(props.cellHeight)), rule: HeightRule.ATLEAST } }
        : {}),
      children: cells.length > 0 ? cells : [new TableCell({ children: [new Paragraph({ children: [] })] })]
    })
  }

  const tableRows: TableRow[] = []
  if (showHeader) {
    tableRows.push(buildRow('header', headers, 0, 1))
  }
  rows.forEach((row, rowIndex) => {
    tableRows.push(
      buildRow('body', row || [], rowIndex + rowOffset, Math.max(1, rowOffset + rows.length))
    )
  })

  return new Table({
    rows: tableRows,
    width: { size: mmToTwip(element.width), type: WidthType.DXA },
    columnWidths,
    layout: TableLayoutType.FIXED,
    float: tableFloat(element, top),
    borders: noBorders()
  })
}

function buildDivider(element: TemplateElement, top: number): Paragraph {
  const props = element.props as DividerProps
  return new Paragraph({
    frame: absoluteFrame(element, top),
    spacing: { before: 0, after: 0 },
    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: Math.max(2, Math.round((Number(props.thickness) || 1) * 6)),
        color: hexColor(props.color),
        space: 0
      }
    },
    children: []
  })
}

function buildCheckbox(element: TemplateElement, top: number, data: Record<string, any>): Paragraph {
  const props = element.props as CheckboxProps
  const key = element.key || element.binding.key
  const raw = key ? getFieldValue(data, key) : false
  const checked = Boolean(raw)
  const text = interpolateText(props.text || '', data, element)
  const style = element.style
  const glyph = new TextRun({
    text: checked ? '☑' : '☐',
    font: { ascii: 'Segoe UI Symbol', hAnsi: 'Segoe UI Symbol', eastAsia: 'SimSun' },
    size: pxToHalfPoint(style.fontSize),
    bold: Number(style.fontWeight) >= 600,
    color: hexColor(style.color),
    characterSpacing: pxToTwip(style.letterSpacing)
  })
  return new Paragraph({
    frame: absoluteFrame(element, top),
    alignment: alignmentOf(element.style.textAlign),
    spacing: { before: 0, after: 0 },
    shading: solidShading(element.style.background),
    border: paragraphBorder(element.style),
    children: [glyph, ...textRuns(` ${text}`, element)]
  })
}

function buildPageNumber(
  element: TemplateElement,
  top: number,
  currentPage: number,
  totalPages: number,
  warn: (message: string) => void
): Paragraph | null {
  const props = element.props as PageNumberProps
  if (props.hideSinglePage && totalPages <= 1) return null
  if (Number(props.startPage) > 1) {
    warn(`页码元素「${element.name}」设置了起始页码，Word 导出暂只支持从 1 开始`)
  }

  const style = element.style
  const runOptions = {
    font: fontOf(style.fontFamily),
    size: pxToHalfPoint(style.fontSize),
    bold: Number(style.fontWeight) >= 600,
    italics: style.fontStyle === 'italic',
    color: hexColor(style.color),
    characterSpacing: pxToTwip(style.letterSpacing)
  }

  const children: TextRun[] = []
  if (props.format === 'X/Y') {
    children.push(new TextRun({ children: [PageNumber.CURRENT], ...runOptions }))
    children.push(new TextRun({ text: '/', ...runOptions }))
    children.push(new TextRun({ children: [PageNumber.TOTAL_PAGES], ...runOptions }))
  } else if (props.format === '第X页') {
    children.push(new TextRun({ text: '第', ...runOptions }))
    children.push(new TextRun({ children: [PageNumber.CURRENT], ...runOptions }))
    children.push(new TextRun({ text: '页', ...runOptions }))
  } else {
    children.push(new TextRun({ text: '第', ...runOptions }))
    children.push(new TextRun({ children: [PageNumber.CURRENT], ...runOptions }))
    children.push(new TextRun({ text: '页/共', ...runOptions }))
    children.push(new TextRun({ children: [PageNumber.TOTAL_PAGES], ...runOptions }))
    children.push(new TextRun({ text: '页', ...runOptions }))
  }

  return new Paragraph({
    frame: absoluteFrame(element, top),
    alignment: alignmentOf(style.textAlign),
    spacing: { before: 0, after: 0 },
    children
  })
}

/* -------------------------------------------------------------------------- */
/* docx 基础构造                                                               */
/* -------------------------------------------------------------------------- */

function absoluteFrame(element: TemplateElement, top: number) {
  return {
    type: 'absolute' as const,
    position: { x: mmToTwip(element.x), y: mmToTwip(top) },
    width: mmToTwip(element.width),
    height: mmToTwip(element.height),
    anchor: { horizontal: FrameAnchorType.PAGE, vertical: FrameAnchorType.PAGE },
    wrap: FrameWrap.NONE,
    anchorLock: true,
    rule: HeightRule.EXACT
  }
}

function tableFloat(element: TemplateElement, top: number) {
  return {
    horizontalAnchor: TableAnchorType.PAGE,
    verticalAnchor: TableAnchorType.PAGE,
    absoluteHorizontalPosition: mmToTwip(element.x),
    absoluteVerticalPosition: mmToTwip(top),
    topFromText: 0,
    bottomFromText: 0,
    leftFromText: 0,
    rightFromText: 0
  }
}

function cellBorders(
  section: 'header' | 'body',
  colIndex: number,
  colSpan: number,
  columnCount: number,
  width: number,
  style: string,
  color: string,
  showSideBorders: boolean
): any {
  const border = {
    style: borderStyleOf(style),
    size: Math.max(2, Math.round(width * 6)),
    color: hexColor(color),
    space: 0
  }
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF', space: 0 }
  return {
    top: border,
    bottom: border,
    left: showSideBorders || colIndex > 0 ? border : none,
    right: showSideBorders || colIndex + colSpan - 1 < columnCount - 1 ? border : none
  }
}

function noBorders() {
  const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  return {
    top: none,
    bottom: none,
    left: none,
    right: none,
    insideHorizontal: none,
    insideVertical: none
  }
}

function borderStyleOf(style: string) {
  if (style === 'dashed') return BorderStyle.DASHED
  if (style === 'dotted') return BorderStyle.DOTTED
  if (style === 'double') return BorderStyle.DOUBLE
  if (style === 'none') return BorderStyle.NONE
  return BorderStyle.SINGLE
}

function paragraphBorder(style: ElementStyle) {
  if (!style.borderWidth || style.borderStyle === 'none') return undefined
  const border = {
    style: borderStyleOf(style.borderStyle),
    size: Math.max(2, Math.round(Number(style.borderWidth) * 6)),
    color: hexColor(style.borderColor),
    space: 0
  }
  return { top: border, bottom: border, left: border, right: border }
}

function solidShading(color: string | undefined) {
  if (!isSolidColor(color)) return undefined
  return { type: ShadingType.CLEAR, color: 'auto', fill: hexColor(color, 'FFFFFF') }
}

function alignmentOf(align: string | undefined) {
  if (align === 'center') return AlignmentType.CENTER
  if (align === 'right') return AlignmentType.RIGHT
  if (align === 'justify') return AlignmentType.BOTH
  return AlignmentType.LEFT
}

function fontOf(family: string | undefined) {
  const name =
    String(family || 'SimSun')
      .split(',')[0]
      .replace(/["']/g, '')
      .trim() || 'SimSun'
  return { ascii: name, hAnsi: name, eastAsia: name }
}

function textRuns(
  text: string,
  element: TemplateElement,
  overrides: {
    color?: string
    fontWeight?: number
    fontFamily?: string
    fontSize?: number
  } = {}
): TextRun[] {
  const style = element.style
  const lines = String(text ?? '').split(/\r\n|\r|\n/)
  const runs: TextRun[] = []
  lines.forEach((line, index) => {
    runs.push(
      new TextRun({
        text: line,
        font: fontOf(overrides.fontFamily ?? style.fontFamily),
        size: pxToHalfPoint(Number(overrides.fontSize ?? style.fontSize) || 14),
        bold: Number(overrides.fontWeight ?? style.fontWeight) >= 600,
        italics: style.fontStyle === 'italic',
        color: hexColor(overrides.color ?? style.color),
        underline: style.textDecoration?.includes('underline') ? { type: UnderlineType.SINGLE } : undefined,
        strike: style.textDecoration?.includes('line-through'),
        characterSpacing: pxToTwip(Number(style.letterSpacing) || 0),
        ...(index > 0 ? { break: 1 } : {})
      })
    )
  })
  return runs
}

/* -------------------------------------------------------------------------- */
/* 文本与坐标                                                                  */
/* -------------------------------------------------------------------------- */

function resolveElementText(element: TemplateElement, data: Record<string, any>): string {
  if (element.props.__runtimeText !== undefined) return element.props.__runtimeText
  const props = element.props as TextProps
  const key = element.key || element.binding.key
  const text = props.text || ''
  if (!text && key) {
    return formatBoundValue(getFieldValue(data, key), element.binding, data, element)
  }
  return interpolateText(text, data, element)
}

function interpolateText(text: string, data: Record<string, any>, element: TemplateElement): string {
  if (!text) return ''
  return text.replace(VARIABLE_RE, (_match, key: string) => {
    const raw = getFieldValue(data, key)
    return formatBoundValue(raw, element.binding, data, element)
  })
}

function resolveHtmlText(html: string, data: Record<string, any>, element: TemplateElement): string {
  if (!html) return ''
  return html.replace(VARIABLE_RE, (_match, key: string) => {
    const raw = getFieldValue(data, key)
    return escapeHtml(formatBoundValue(raw, element.binding, data, element))
  })
}

function pageIndexOf(element: TemplateElement, pageHeight: number, pageCount: number): number {
  const index = Math.floor(element.y / pageHeight)
  return Math.max(0, Math.min(pageCount - 1, index))
}

/* -------------------------------------------------------------------------- */
/* 图片处理                                                                    */
/* -------------------------------------------------------------------------- */

function createImageRun(image: LoadedImage, boxWidth: number, boxHeight: number, fit: string | undefined): ImageRun {
  const safeWidth = Math.max(1, Math.round(boxWidth))
  const safeHeight = Math.max(1, Math.round(boxHeight))
  const mode = fit === 'cover' || fit === 'fill' ? fit : 'contain'

  if (mode === 'fill') {
    return new ImageRun({
      type: image.type,
      data: image.data,
      transformation: { width: safeWidth, height: safeHeight }
    })
  }

  if (mode === 'cover') {
    const crop = coverCrop(image.width, image.height, safeWidth, safeHeight)
    return new ImageRun({
      type: image.type,
      data: image.data,
      transformation: { width: safeWidth, height: safeHeight },
      crop
    })
  }

  const scale = Math.min(safeWidth / Math.max(1, image.width), safeHeight / Math.max(1, image.height))
  const width = Math.max(1, Math.round(image.width * scale))
  const height = Math.max(1, Math.round(image.height * scale))
  return new ImageRun({
    type: image.type,
    data: image.data,
    transformation: { width, height }
  })
}

function coverCrop(imageWidth: number, imageHeight: number, boxWidth: number, boxHeight: number) {
  const imageRatio = imageWidth / Math.max(1, imageHeight)
  const boxRatio = boxWidth / Math.max(1, boxHeight)
  if (Math.abs(imageRatio - boxRatio) < 0.001) return undefined

  if (imageRatio > boxRatio) {
    const visible = boxRatio / imageRatio
    const cut = ((1 - visible) / 2) * 100
    return { left: cut, right: cut }
  }
  const visible = imageRatio / boxRatio
  const cut = ((1 - visible) / 2) * 100
  return { top: cut, bottom: cut }
}

async function collectHtmlImages(html: string): Promise<Record<string, { data: Uint8Array }>> {
  const result: Record<string, { data: Uint8Array }> = {}
  const sources = new Set<string>()
  const regex = /<img[^>]+src=["']([^"']+)["']/gi
  let match: RegExpExecArray | null
  while ((match = regex.exec(html)) !== null) {
    if (match[1]) sources.add(match[1])
  }
  await Promise.all(
    Array.from(sources).map(async src => {
      const image = await loadImageResource(src)
      if (image) result[src] = { data: image.data }
    })
  )
  return result
}

function loadImageResource(src: string): Promise<LoadedImage | null> {
  const cached = IMAGE_CACHE.get(src)
  if (cached) return cached
  const task = doLoadImage(src).catch(() => null)
  IMAGE_CACHE.set(src, task)
  return task
}

async function doLoadImage(src: string): Promise<LoadedImage | null> {
  if (!src) return null
  let data: Uint8Array
  let type: WordImageType

  if (src.startsWith('data:')) {
    const parsed = parseDataUrl(src)
    if (!parsed) return null
    data = parsed.data
    type = imageTypeOf(parsed.mime)
    if (needsRasterize(parsed.mime)) {
      return rasterizeImageUrl(src)
    }
  } else {
    const response = await fetch(src)
    if (!response.ok) return null
    const mime = response.headers.get('content-type') || 'image/png'
    data = new Uint8Array(await response.arrayBuffer())
    if (needsRasterize(mime)) {
      const blobUrl = URL.createObjectURL(new Blob([data], { type: mime }))
      const rasterized = await rasterizeImageUrl(blobUrl)
      URL.revokeObjectURL(blobUrl)
      return rasterized
    }
    type = imageTypeOf(mime)
  }

  const size = await measureImage(src)
  return { data, type, width: size.width, height: size.height }
}

function parseDataUrl(src: string): { data: Uint8Array; mime: string } | null {
  const match = src.match(/^data:([^;,]+)?(;base64)?,(.*)$/s)
  if (!match) return null
  const mime = match[1] || 'image/png'
  const isBase64 = Boolean(match[2])
  const payload = match[3] || ''
  try {
    if (isBase64) {
      const binary = atob(payload.replace(/\s/g, ''))
      const data = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) {
        data[index] = binary.charCodeAt(index)
      }
      return { data, mime }
    }
    const text = decodeURIComponent(payload)
    return { data: new TextEncoder().encode(text), mime }
  } catch {
    return null
  }
}

function needsRasterize(mime: string): boolean {
  const value = String(mime || '').toLowerCase()
  return value.includes('svg') || value.includes('webp') || value.includes('avif')
}

function imageTypeOf(mime: string): WordImageType {
  const value = String(mime || '').toLowerCase()
  if (value.includes('jpeg') || value.includes('jpg')) return 'jpg'
  if (value.includes('gif')) return 'gif'
  if (value.includes('bmp')) return 'bmp'
  return 'png'
}

function measureImage(src: string): Promise<{ width: number; height: number }> {
  return new Promise(resolve => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () =>
      resolve({
        width: image.naturalWidth || image.width || 600,
        height: image.naturalHeight || image.height || 360
      })
    image.onerror = () => resolve({ width: 600, height: 360 })
    image.src = src
  })
}

async function rasterizeImageUrl(src: string): Promise<LoadedImage | null> {
  return new Promise(resolve => {
    const image = new Image()
    image.onload = () => {
      const width = image.naturalWidth || 600
      const height = image.naturalHeight || 360
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) {
        resolve(null)
        return
      }
      context.drawImage(image, 0, 0, width, height)
      canvas.toBlob(async blob => {
        if (!blob) {
          resolve(null)
          return
        }
        resolve({
          data: new Uint8Array(await blob.arrayBuffer()),
          type: 'png',
          width,
          height
        })
      }, 'image/png')
    }
    image.onerror = () => resolve(null)
    image.src = src
  })
}

function stripHtml(html: string): string {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}
