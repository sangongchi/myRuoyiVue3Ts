import { saveAs } from 'file-saver'
import { jsPDF } from 'jspdf'
import html2canvas from 'html2canvas'
import {
  AlignmentType,
  BorderStyle,
  Document as DocxDocument,
  HeightRule,
  ImageRun,
  PageBreak,
  PageOrientation,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TableLayoutType,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
} from 'docx'
import type { CompType, DataContext, PaletteItem, PageSettings, PageSizeKey, ReportComponent, ReportPage, PageRow, LayoutStyle } from './types'
import { createDefaultDataSource } from './api'

export function uid(): string {
  return 'c' + Date.now() + '_' + Math.random().toString(36).substring(2, 8)
}

export function todayStr(): string {
  return new Date().toISOString().slice(0, 10)
}

export const PAGE_PRESETS: Record<Exclude<PageSizeKey, 'custom'>, { width: number; height: number; label: string }> = {
  A4: { width: 210, height: 297, label: 'A4 (210 × 297 mm)' },
  A5: { width: 148, height: 210, label: 'A5 (148 × 210 mm)' },
  B5: { width: 176, height: 250, label: 'B5 (176 × 250 mm)' },
  Letter: { width: 215.9, height: 279.4, label: 'Letter (215.9 × 279.4 mm)' },
  Legal: { width: 215.9, height: 355.6, label: 'Legal (215.9 × 355.6 mm)' },
}

export interface PageMetrics {
  widthMm: number
  heightMm: number
  widthPx: number
  heightPx: number
  marginTopPx: number
  marginRightPx: number
  marginBottomPx: number
  marginLeftPx: number
  contentWidthPx: number
  contentHeightPx: number
}

export function defaultPageSettings(): PageSettings {
  return {
    size: 'A4',
    orientation: 'portrait',
    width: 210,
    height: 297,
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
  }
}

export function mmToPx(mm: number): number {
  return (Number(mm) || 0) * (96 / 25.4)
}

export function getPageSizeMm(settings: PageSettings): { width: number; height: number } {
  const preset = settings.size !== 'custom' ? PAGE_PRESETS[settings.size as Exclude<PageSizeKey, 'custom'>] : undefined
  const baseWidth = Math.max(10, preset ? preset.width : Number(settings.width) || 210)
  const baseHeight = Math.max(10, preset ? preset.height : Number(settings.height) || 297)
  return settings.orientation === 'landscape'
    ? { width: baseHeight, height: baseWidth }
    : { width: baseWidth, height: baseHeight }
}

export function getPageMarginsMm(settings: PageSettings): { top: number; right: number; bottom: number; left: number } {
  const { width, height } = getPageSizeMm(settings)
  const clamp = (value: number, max: number) => Math.min(Math.max(0, Number(value) || 0), max)
  return {
    top: clamp(settings.marginTop, height * 0.4),
    right: clamp(settings.marginRight, width * 0.4),
    bottom: clamp(settings.marginBottom, height * 0.4),
    left: clamp(settings.marginLeft, width * 0.4),
  }
}

export function getPageMetrics(settings: PageSettings): PageMetrics {
  const { width, height } = getPageSizeMm(settings)
  const margins = getPageMarginsMm(settings)
  const marginTopPx = mmToPx(margins.top)
  const marginRightPx = mmToPx(margins.right)
  const marginBottomPx = mmToPx(margins.bottom)
  const marginLeftPx = mmToPx(margins.left)
  const widthPx = mmToPx(width)
  const heightPx = mmToPx(height)
  return {
    widthMm: width,
    heightMm: height,
    widthPx,
    heightPx,
    marginTopPx,
    marginRightPx,
    marginBottomPx,
    marginLeftPx,
    contentWidthPx: Math.max(50, widthPx - marginLeftPx - marginRightPx),
    contentHeightPx: Math.max(50, heightPx - marginTopPx - marginBottomPx),
  }
}

export function escapeHtml(s: string | undefined): string {
  if (!s) return ''
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function getByPath(obj: any, path: string): any {
  if (!path) return obj
  return path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean)
    .reduce((acc, key) => (acc == null ? undefined : acc[key]), obj)
}

export function renderTemplate(text: unknown, ctx: DataContext = {}, escapeValue = false): string {
  if (text === null || text === undefined) return ''
  const raw = String(text)
  if (!ctx || Object.keys(ctx).length === 0) return raw
  return raw.replace(/\$\{([^{}]+)\}|\{\{([^{}]+)\}\}/g, (match, dollarKey, braceKey) => {
    const key = String(dollarKey || braceKey || '').trim()
    const value = getByPath(ctx, key)
    if (value === undefined || value === null) return match
    const output = Array.isArray(value) ? value.join(',') : typeof value === 'object' ? JSON.stringify(value) : String(value)
    return escapeValue ? escapeHtml(output) : output
  })
}

function templateHtml(text: unknown, ctx: DataContext): string {
  return renderTemplate(escapeHtml(String(text ?? '')), ctx, true)
}

export function defaultLayout(): LayoutStyle {
  return {
    layoutWidth: 100,
    layoutHeightMode: 'auto',
    layoutHeight: 0,
    newRowBefore: false,
    paddingTop: 0,
    paddingRight: 0,
    paddingBottom: 0,
    paddingLeft: 0,
    marginTop: 0,
    marginRight: 0,
    marginBottom: 0,
    marginLeft: 0,
    borderRadius: 0,
    borderWidth: 0,
    borderStyle: 'none',
    borderColor: '#e2e5ec',
    background: 'transparent',
    boxShadow: 'none',
  }
}

export function componentWidth(comp: ReportComponent): number {
  const value = Number((comp.style as any).layoutWidth)
  if (!Number.isFinite(value)) return 100
  return Math.min(100, Math.max(10, value))
}

export function componentFixedHeight(comp: ReportComponent): number | null {
  const style = comp.style as any
  if (style.layoutHeightMode !== 'fixed') return null
  const value = Number(style.layoutHeight)
  return Number.isFinite(value) && value > 0 ? value : null
}

export function buildPageRows(components: ReportComponent[]): PageRow[] {
  const rows: PageRow[] = []
  let current: PageRow | null = null
  let usedWidth = 0

  const flush = () => {
    if (current) {
      rows.push(current)
      current = null
      usedWidth = 0
    }
  }

  components.forEach((comp, index) => {
    if (comp.type === 'pagebreak' || comp.type === 'blankpage') {
      flush()
      const marker = comp.type === 'blankpage' ? 'blank' : 'pagebreak'
      rows.push({
        id: 'marker-' + comp.id,
        items: [{ comp, index, marker }],
        marker,
      })
      return
    }

    const width = componentWidth(comp)
    if (current && ((comp.style as any).newRowBefore || usedWidth + width > 100.5)) {
      flush()
    }
    if (!current) {
      current = { id: 'row-' + comp.id, items: [] }
      usedWidth = 0
    }
    current.items.push({ comp, index })
    usedWidth += width
    if (usedWidth >= 99.5) flush()
  })

  flush()
  return rows
}

export function layoutCss(style: Record<string, any>): string {  const s = { ...defaultLayout(), ...(style || {}) }
  const parts: string[] = []
  if (s.paddingTop || s.paddingRight || s.paddingBottom || s.paddingLeft) {
    parts.push(`padding:${s.paddingTop}px ${s.paddingRight}px ${s.paddingBottom}px ${s.paddingLeft}px`)
  }
  if (s.marginTop || s.marginRight || s.marginBottom || s.marginLeft) {
    parts.push(`margin:${s.marginTop}px ${s.marginRight}px ${s.marginBottom}px ${s.marginLeft}px`)
  }
  if (s.borderRadius) parts.push(`border-radius:${s.borderRadius}px`)
  if (s.borderWidth && s.borderStyle !== 'none') {
    parts.push(`border:${s.borderWidth}px ${s.borderStyle} ${s.borderColor}`)
  }
  if (s.background && s.background !== 'transparent') parts.push(`background:${s.background}`)
  if (s.boxShadow && s.boxShadow !== 'none') parts.push(`box-shadow:${s.boxShadow}`)
  return parts.join(';')
}

export const PALETTE: PaletteItem[] = [
  { type: 'heading', label: '标题', group: '文本', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16M4 12h10"/></svg>' },
  { type: 'subheading', label: '副标题', group: '文本', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h10"/></svg>' },
  { type: 'text', label: '正文', group: '文本', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 10h14M4 14h12M4 18h10"/></svg>' },
  { type: 'table', label: '表格', group: '数据', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>' },
  { type: 'chart', label: '图表', group: '数据', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 20V10M12 20V4M6 20v-6"/></svg>' },
  { type: 'image', label: '图片', group: '数据', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>' },
  { type: 'divider', label: '分割线', group: '布局', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12h16"/></svg>' },
  { type: 'spacer', label: '间距', group: '布局', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h16M4 16h16" stroke-dasharray="3 2"/></svg>' },
  { type: 'pagebreak', label: '分页符', group: '布局', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v6M20 4v6M4 10h16M4 14h16M4 20v-6M20 20v-6"/></svg>' },
  { type: 'blankpage', label: '空白页', group: '布局', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2" stroke-dasharray="4 2"/><path d="M9 9h6M9 13h6"/></svg>' },
]

export function makeComp(type: CompType): ReportComponent {
  const id = uid()
  const base = defaultLayout()
  const c: ReportComponent = { id, type, props: {}, style: {} }

  switch (type) {
    case 'heading':
      c.props = { text: '报告标题' }
      c.style = { ...base, paddingTop: 20, paddingRight: 24, paddingBottom: 12, paddingLeft: 24, fontSize: 22, fontWeight: '700', color: '#1a1d23', background: '#ffffff', align: 'left', lineHeight: 1.4, letterSpacing: 0, textDecoration: 'none' }
      break
    case 'subheading':
      c.props = { text: '章节副标题' }
      c.style = { ...base, paddingTop: 12, paddingRight: 24, paddingBottom: 8, paddingLeft: 24, fontSize: 16, fontWeight: '600', color: '#1a1d23', background: '#ffffff', align: 'left', lineHeight: 1.4, letterSpacing: 0, textDecoration: 'none' }
      break
    case 'text':
      c.props = { text: '这是正文内容，支持多行输入。可详细描述数据背景、分析结论与建议。' }
      c.style = { ...base, paddingTop: 8, paddingRight: 24, paddingBottom: 8, paddingLeft: 24, fontSize: 14, fontWeight: '400', color: '#1a1d23', background: '#ffffff', align: 'left', lineHeight: 1.8, letterSpacing: 0, textDecoration: 'none' }
      break
    case 'divider':
      c.style = { ...base, height: 1, borderStyle: 'solid', color: '#e2e5ec' }
      break
    case 'image':
      c.props = { src: '', alt: '图片说明', width: 100 }
      c.style = { ...base, align: 'center', radius: 8 }
      break
    case 'table':
      c.props = {
        headers: ['项目', '数值', '占比', '趋势'],
        rows: [
          ['项目A', '128', '32%', '↑'],
          ['项目B', '96', '24%', '↓'],
          ['项目C', '84', '21%', '→'],
          ['项目D', '92', '23%', '↑'],
        ],
        dataSource: createDefaultDataSource('manual'),
      }
      c.style = { ...base, paddingTop: 8, paddingRight: 24, paddingBottom: 8, paddingLeft: 24, tableFontSize: 13, thBg: '#4f6ef7', thColor: '#ffffff', borderColor: '#e2e5ec', striped: true, stripeBg: '#f8f9fb', hoverBg: '#eef1fe', headerAlign: 'center', cellAlign: 'left', cellPadding: '8px 12px' }
      break
    case 'chart':
      c.props = { chartType: 'bar', title: '数据分析', _cats: 'Q1,Q2,Q3,Q4', _vals: '120,200,150,180', dataSource: createDefaultDataSource('manual') }
      c.style = { ...base, paddingTop: 12, paddingRight: 24, paddingBottom: 12, paddingLeft: 24, chartHeight: 280, chartBg: '#ffffff', showLegend: true, legendPosition: 'top' }
      break
    case 'pagebreak':
      c.style = { ...base }
      break
    case 'blankpage':
      c.style = { ...base }
      break
    case 'spacer':
      c.props = { height: 40 }
      c.style = { ...base }
      break
  }
  return c
}

export function textStyle(comp: ReportComponent): Record<string, string> {
  const s = comp.style as any
  return {
    fontSize: (s.fontSize || 14) + 'px',
    fontWeight: String(s.fontWeight || 400),
    color: s.color || '#1a1d23',
    background: s.background && s.background !== 'transparent' ? s.background : 'transparent',
    textAlign: s.align || 'left',
    lineHeight: String(s.lineHeight || 1.6),
    letterSpacing: (s.letterSpacing || 0) + 'px',
    textDecoration: s.textDecoration || 'none',
    paddingTop: (s.paddingTop || 0) + 'px',
    paddingRight: (s.paddingRight || 0) + 'px',
    paddingBottom: (s.paddingBottom || 0) + 'px',
    paddingLeft: (s.paddingLeft || 0) + 'px',
    marginTop: (s.marginTop || 0) + 'px',
    marginRight: (s.marginRight || 0) + 'px',
    marginBottom: (s.marginBottom || 0) + 'px',
    marginLeft: (s.marginLeft || 0) + 'px',
    borderRadius: (s.borderRadius || 0) + 'px',
  }
}

export function dividerStyle(comp: ReportComponent): Record<string, string> {
  const s = comp.style as any
  return {
    height: (s.height || 1) + 'px',
    borderStyle: s.borderStyle || 'solid',
    background: s.color || '#e2e5ec',
    border: 'none',
    marginTop: (s.marginTop || 0) + 'px',
    marginBottom: (s.marginBottom || 0) + 'px',
    marginLeft: (s.marginLeft || 0) + 'px',
    marginRight: (s.marginRight || 0) + 'px',
  }
}

function renderComponentHtml(comp: ReportComponent, chartImages: Record<string, string>, dataContext: DataContext): string {
  const s = comp.style as any
  const p = comp.props as any
  const ls = layoutCss(s)

  switch (comp.type) {
    case 'heading':
      return `<div class="ch" style="font-size:${s.fontSize || 22}px;font-weight:${s.fontWeight || 700};color:${s.color || '#1a1d23'};text-align:${s.align || 'left'};line-height:${s.lineHeight || 1.4};letter-spacing:${s.letterSpacing || 0}px;text-decoration:${s.textDecoration || 'none'};${ls}">${templateHtml(p.text, dataContext)}</div>`
    case 'subheading':
      return `<div class="csh" style="font-size:${s.fontSize || 16}px;font-weight:${s.fontWeight || 600};color:${s.color || '#1a1d23'};text-align:${s.align || 'left'};line-height:${s.lineHeight || 1.4};letter-spacing:${s.letterSpacing || 0}px;text-decoration:${s.textDecoration || 'none'};${ls}">${templateHtml(p.text, dataContext)}</div>`
    case 'text':
      return `<div class="ct" style="font-size:${s.fontSize || 14}px;font-weight:${s.fontWeight || 400};color:${s.color || '#1a1d23'};text-align:${s.align || 'left'};line-height:${s.lineHeight || 1.8};letter-spacing:${s.letterSpacing || 0}px;text-decoration:${s.textDecoration || 'none'};${ls}">${templateHtml(p.text, dataContext)}</div>`
    case 'divider':
      return `<div class="cd"><hr style="height:${s.height || 1}px;border-style:${s.borderStyle || 'solid'};background:${s.color || '#e2e5ec'};${ls}"></div>`
    case 'image': {
      const src = renderTemplate(p.src, dataContext)
      if (src) {
        return `<div class="ci" style="text-align:${s.align || 'center'};${ls}"><img src="${escapeHtml(src)}" alt="${templateHtml(p.alt || '图片', dataContext)}" style="width:${p.width || 100}%;border-radius:${s.radius || 8}px"></div>`
      }
      return `<div class="ci" style="color:#999;font-size:12px;${ls}">[${templateHtml(p.alt || '图片', dataContext)}]</div>`
    }
    case 'table': {
      const thBg = s.thBg || '#4f6ef7'
      const thColor = s.thColor || '#ffffff'
      const bColor = s.borderColor || '#e2e5ec'
      const striped = s.striped !== false
      const stripeBg = s.stripeBg || '#f8f9fb'
      const cellPad = s.cellPadding || '8px 12px'
      const hAlign = s.headerAlign || 'center'
      const cAlign = s.cellAlign || 'left'
      const rows: string[] = []
      rows.push(`<div class="ctable" style="${ls}">`)
      rows.push(`<table style="font-size:${s.tableFontSize || 13}px">`)
      rows.push('<thead><tr>')
      for (const h of (p.headers || [])) {
        rows.push(`<th style="background:${thBg};color:${thColor};border-color:${bColor};text-align:${hAlign};padding:${cellPad}">${templateHtml(h, dataContext)}</th>`)
      }
      rows.push('</tr></thead><tbody>')
      for (let ri = 0; ri < (p.rows || []).length; ri++) {
        const row = p.rows[ri]
        const rowStyle = striped && ri % 2 === 1 ? `background:${stripeBg};` : ''
        rows.push(`<tr style="${rowStyle}">`)
        for (const cell of row) {
          rows.push(`<td style="border-color:${bColor};text-align:${cAlign};padding:${cellPad}">${templateHtml(cell, dataContext)}</td>`)
        }
        rows.push('</tr>')
      }
      rows.push('</tbody></table></div>')
      return rows.join('')
    }
    case 'chart':
      if (chartImages[comp.id]) {
        return `<div class="cc" style="${ls}"><img src="${chartImages[comp.id]}" alt="${templateHtml(p.title || '图表', dataContext)}"></div>`
      }
      return ''
    case 'spacer':
      return `<div class="csp" style="height:${p.height || 40}px;${ls}"></div>`
    default:
      return ''
  }
}

function renderRowHtml(row: PageRow, chartImages: Record<string, string>, dataContext: DataContext): string {
  if (row.marker) return ''
  const columns = row.items
    .map((item) => {
      const width = componentWidth(item.comp)
      const fixedHeight = componentFixedHeight(item.comp)
      const heightStyle = fixedHeight ? `height:${fixedHeight}px;overflow:hidden;` : ''
      return `<div class="pdf-col" style="width:${width}%;min-width:0;${heightStyle}">${renderComponentHtml(item.comp, chartImages, dataContext)}</div>`
    })
    .join('')
  return `<div class="pdf-row">${columns}</div>`
}

export function genHtml(
  components: ReportComponent[],
  chartImages: Record<string, string> = {},
  dataContext: DataContext = {},
  pages?: ReportPage[],
  pageSettings: PageSettings = defaultPageSettings()
): string {
  const parts: string[] = []
  const metrics = getPageMetrics(pageSettings)
  const margins = getPageMarginsMm(pageSettings)
  const paginated = !!pages && pages.length > 0

  parts.push('<!DOCTYPE html>')
  parts.push('<html lang="zh-CN"><head><meta charset="UTF-8"><title>报告单</title><style>')
  parts.push('*{margin:0;padding:0;box-sizing:border-box}')
  parts.push('body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#1a1d23;line-height:1.6}')

  if (paginated) {
    parts.push(`@page{size:${metrics.widthMm}mm ${metrics.heightMm}mm;margin:0}`)
    parts.push('body{background:#eef1f5}')
    parts.push(`.pdf-page{width:${metrics.widthMm}mm;height:${metrics.heightMm}mm;padding:${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm;background:#fff;overflow:hidden;page-break-after:always;position:relative;margin:0 auto 20px}`)
    parts.push(`.pdf-page.is-overflow{height:auto;min-height:${metrics.heightMm}mm;overflow:visible}`)
    parts.push('.pdf-page:last-child{page-break-after:auto;margin-bottom:0}')
    parts.push('@media screen{.pdf-page{box-shadow:0 4px 18px rgba(0,0,0,.12)}}')
    parts.push('@media print{body{background:#fff}.pdf-page{margin:0;box-shadow:none}}')
  } else {
    parts.push('.report{max-width:794px;margin:0 auto;padding:30px 40px}')
  }

  parts.push('.ch{font-size:22px;font-weight:700;line-height:1.4}')
  parts.push('.csh{font-size:16px;font-weight:600;line-height:1.4}')
  parts.push('.ct{font-size:14px;line-height:1.8}')
  parts.push('.cd{margin:12px 0}')
  parts.push('.cd hr{border:none;height:1px;background:#e2e5ec}')
  parts.push('.ci{margin:12px 0;text-align:center}')
  parts.push('.ci img{max-width:100%;border-radius:8px}')
  parts.push('.ctable{margin:12px 0}')
  parts.push('.ctable table{width:100%;border-collapse:collapse;font-size:13px}')
  parts.push('.ctable th,.ctable td{border:1px solid #e2e5ec;padding:8px 12px}')
  parts.push('.ctable th{background:#4f6ef7;color:#fff;font-weight:600}')
  parts.push('.ctable tr.striped{background:#f8f9fb}')
  parts.push('.ctable tr:hover{background:#eef1fe}')
  parts.push('.cc{margin:12px 0}')
  parts.push('.cc img{max-width:100%;display:block;margin:0 auto}')
  parts.push('.cpb{page-break-after:always;margin:16px 0}')
  parts.push('.csp{margin:0}')
  parts.push('.pdf-row{display:flex;align-items:flex-start;width:100%}')
  parts.push('.pdf-col{min-width:0}')
  parts.push('</style></head><body>')

  if (paginated) {
    for (const page of pages!) {
      const classes = ['pdf-page']
      if (page.blank) classes.push('is-blank')
      if (page.overflow) classes.push('is-overflow')
      parts.push(`<div class="${classes.join(' ')}">`)
      if (!page.blank) {
        for (const row of page.rows) {
          if (row.marker) continue
          parts.push(renderRowHtml(row, chartImages, dataContext))
        }
      }
      parts.push('</div>')
    }
  } else {
    parts.push('<div class="report">')
    for (const row of buildPageRows(components)) {
      if (row.marker === 'pagebreak') {
        parts.push('<div class="cpb"></div>')
      } else if (row.marker === 'blank') {
        parts.push('<div class="cpb"></div><div class="cpb"></div>')
      } else {
        parts.push(renderRowHtml(row, chartImages, dataContext))
      }
    }
    parts.push('</div>')
  }

  parts.push('</body></html>')
  return parts.join('\n')
}

export function exportHTML(
  components: ReportComponent[],
  chartImages: Record<string, string> = {},
  dataContext: DataContext = {},
  pages?: ReportPage[],
  pageSettings: PageSettings = defaultPageSettings()
) {
  const blob = new Blob([genHtml(components, chartImages, dataContext, pages, pageSettings)], { type: 'text/html;charset=utf-8' })
  saveAs(blob, `报告单_${todayStr()}.html`)
}

function hexColor(color: string | undefined, fallback: string): string {
  if (!color) return fallback
  let value = color.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(value)) {
    value = value.split('').map((char) => char + char).join('')
  }
  return /^[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback
}

function pxToTwip(value: number): number {
  const num = Number(value || 0)
  return Number.isFinite(num) ? Math.round(num * 15) : 0
}

function mmToTwip(value: number): number {
  const num = Number(value || 0)
  return Number.isFinite(num) ? Math.round(num * 56.6929) : 0
}

function pxToHalfPoint(value: number): number {
  const num = Number(value || 14)
  return Number.isFinite(num) ? Math.max(2, Math.round(num * 1.5)) : 21
}

function alignmentOf(align: string | undefined): (typeof AlignmentType)[keyof typeof AlignmentType] {
  if (align === 'center') return AlignmentType.CENTER
  if (align === 'right') return AlignmentType.RIGHT
  if (align === 'justify') return AlignmentType.BOTH
  return AlignmentType.LEFT
}

function borderStyleOf(style: string | undefined): BorderStyle {
  if (style === 'dashed') return BorderStyle.DASHED
  if (style === 'dotted') return BorderStyle.DOTTED
  if (style === 'double') return BorderStyle.DOUBLE
  return BorderStyle.SINGLE
}

function shadingOf(background: string | undefined): { type: ShadingType; color: string; fill: string } | undefined {
  if (!background || background === 'transparent' || background === 'none') return undefined
  return { type: ShadingType.CLEAR, color: 'auto', fill: hexColor(background, 'FFFFFF') }
}

function paragraphBorder(style: any) {
  if (!style || !style.borderWidth || style.borderStyle === 'none') return undefined
  const border = {
    style: borderStyleOf(style.borderStyle),
    size: Math.max(2, Math.round(Number(style.borderWidth) * 6)),
    color: hexColor(style.borderColor, 'E2E5EC'),
    space: 1,
  }
  return { top: border, bottom: border, left: border, right: border }
}

function makeTextRuns(
  text: string,
  options: { size: number; bold?: boolean; color?: string; underline?: boolean; strike?: boolean; spacing?: number }
): TextRun[] {
  const lines = String(text ?? '').split('\n')
  const runs: TextRun[] = []
  lines.forEach((line, index) => {
    runs.push(
      new TextRun({
        text: line,
        size: options.size,
        bold: options.bold,
        color: options.color,
        font: 'Microsoft YaHei',
        characterSpacing: options.spacing,
        underline: options.underline ? { type: UnderlineType.SINGLE } : undefined,
        strike: options.strike,
        break: index > 0 ? 1 : undefined,
      })
    )
  })
  return runs
}

function textParagraph(text: string, style: any, defaults: { fontSize: number; fontWeight: string }) {
  const s = style || {}
  const fontSize = Number(s.fontSize || defaults.fontSize)
  const weight = Number(s.fontWeight || defaults.fontWeight)
  return new Paragraph({
    children: makeTextRuns(text, {
      size: pxToHalfPoint(fontSize),
      bold: weight >= 600,
      color: hexColor(s.color, '1A1D23'),
      underline: s.textDecoration === 'underline',
      strike: s.textDecoration === 'line-through',
      spacing: pxToTwip(Number(s.letterSpacing || 0)),
    }),
    alignment: alignmentOf(s.align),
    spacing: {
      before: pxToTwip(Number(s.paddingTop || 0) + Number(s.marginTop || 0)),
      after: pxToTwip(Number(s.paddingBottom || 0) + Number(s.marginBottom || 0)),
      line: Math.round(Number(s.lineHeight || 1.6) * 240),
    },
    indent: {
      left: pxToTwip(Number(s.paddingLeft || 0) + Number(s.marginLeft || 0)),
      right: pxToTwip(Number(s.paddingRight || 0) + Number(s.marginRight || 0)),
    },
    shading: shadingOf(s.background),
    border: paragraphBorder(s),
  })
}

function placeholderParagraph(text: string) {
  return new Paragraph({
    children: makeTextRuns(text, { size: 21, color: '8E94A8' }),
    spacing: { before: 80, after: 80 },
  })
}

function cellMargins(padding: string | undefined) {
  const match = String(padding || '').match(/(\d+(?:\.\d+)?)px\s+(\d+(?:\.\d+)?)px/)
  const vertical = match ? Number(match[1]) : 8
  const horizontal = match ? Number(match[2]) : 12
  return {
    top: pxToTwip(vertical),
    bottom: pxToTwip(vertical),
    left: pxToTwip(horizontal),
    right: pxToTwip(horizontal),
  }
}

function tableBorders(color: string) {
  const border = { style: BorderStyle.SINGLE, size: 4, color: hexColor(color, 'E2E5EC') }
  return {
    top: border,
    bottom: border,
    left: border,
    right: border,
    insideHorizontal: border,
    insideVertical: border,
  }
}

type WordImageType = 'png' | 'jpg' | 'gif' | 'bmp' | 'svg'

function imageTypeOf(mime: string): WordImageType {
  const value = String(mime || '').toLowerCase()
  if (value.includes('jpeg') || value.includes('jpg')) return 'jpg'
  if (value.includes('gif')) return 'gif'
  if (value.includes('bmp')) return 'bmp'
  if (value.includes('svg')) return 'svg'
  return 'png'
}

async function loadImageBytes(src: string): Promise<{ data: Uint8Array; type: WordImageType }> {
  if (src.startsWith('data:')) {
    const [meta, payload] = src.split(',')
    const mime = (meta.match(/data:([^;]+)/) || [])[1] || 'image/png'
    const binary = atob((payload || '').replace(/\s/g, ''))
    const data = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) {
      data[i] = binary.charCodeAt(i)
    }
    return { data, type: imageTypeOf(mime) }
  }
  const response = await fetch(src)
  if (!response.ok) throw new Error('图片加载失败')
  const buffer = await response.arrayBuffer()
  return {
    data: new Uint8Array(buffer),
    type: imageTypeOf(response.headers.get('content-type') || 'image/png'),
  }
}

function getImageSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth || 600, height: image.naturalHeight || 360 })
    image.onerror = () => resolve({ width: 600, height: 360 })
    image.src = src
  })
}

async function makeImageRun(src: string, widthPercent = 100): Promise<ImageRun | null> {
  try {
    const [{ data, type }, size] = await Promise.all([loadImageBytes(src), getImageSize(src)])
    const maxWidth = 620
    const percent = Number(widthPercent || 100)
    const width = Math.max(40, Math.min(maxWidth, Math.round((maxWidth * percent) / 100)))
    const ratio = size.height > 0 && size.width > 0 ? size.height / size.width : 0.6
    const height = Math.max(30, Math.round(width * ratio))
    return new ImageRun({ type, data, transformation: { width, height } })
  } catch {
    return null
  }
}

async function buildWordComponent(
  comp: ReportComponent,
  chartImages: Record<string, string>,
  dataContext: DataContext,
  availableWidthPercent = 100
): Promise<(Paragraph | Table)[]> {
  const p = comp.props as any
  const s = comp.style as any
  const blocks: (Paragraph | Table)[] = []

  switch (comp.type) {
    case 'heading':
      blocks.push(textParagraph(renderTemplate(p.text, dataContext), s, { fontSize: 22, fontWeight: '700' }))
      break
    case 'subheading':
      blocks.push(textParagraph(renderTemplate(p.text, dataContext), s, { fontSize: 16, fontWeight: '600' }))
      break
    case 'text':
      blocks.push(textParagraph(renderTemplate(p.text, dataContext), s, { fontSize: 14, fontWeight: '400' }))
      break
    case 'divider':
      blocks.push(
        new Paragraph({
          children: [],
          spacing: {
            before: pxToTwip(Number(s.marginTop || 0)),
            after: pxToTwip(Number(s.marginBottom || 0)),
          },
          border: {
            bottom: {
              style: borderStyleOf(s.borderStyle),
              size: Math.max(2, Math.round(Number(s.height || 1) * 6)),
              color: hexColor(s.color, 'E2E5EC'),
              space: 1,
            },
          },
        })
      )
      break
    case 'image': {
      const src = renderTemplate(p.src, dataContext)
      if (src) {
        const run = await makeImageRun(src, (Number(p.width || 100) * availableWidthPercent) / 100)
        if (run) {
          blocks.push(
            new Paragraph({
              children: [run],
              alignment: alignmentOf(s.align),
              spacing: { before: 120, after: 120 },
            })
          )
        } else {
          blocks.push(placeholderParagraph(`[图片加载失败] ${p.alt || ''}`))
        }
      } else {
        blocks.push(placeholderParagraph(`[${p.alt || '图片'}]`))
      }
      break
    }
    case 'table': {
      const headers: string[] = (p.headers || []).map((header: string) => renderTemplate(header, dataContext))
      const rows: string[][] = (p.rows || []).map((row: string[]) => row.map((cell) => renderTemplate(cell, dataContext)))
      if (headers.length > 0) {
        const tableRows: TableRow[] = []
        tableRows.push(
          new TableRow({
            tableHeader: true,
            children: headers.map(
              (header) =>
                new TableCell({
                  shading: shadingOf(s.thBg || '#4f6ef7'),
                  verticalAlign: VerticalAlign.CENTER,
                  margins: cellMargins(s.cellPadding),
                  children: [
                    new Paragraph({
                      alignment: alignmentOf(s.headerAlign),
                      children: makeTextRuns(header, {
                        size: pxToHalfPoint(Number(s.tableFontSize || 13)),
                        bold: true,
                        color: hexColor(s.thColor, 'FFFFFF'),
                      }),
                    }),
                  ],
                })
            ),
          })
        )
        rows.forEach((row, rowIndex) => {
          const striped = s.striped !== false && rowIndex % 2 === 1
          tableRows.push(
            new TableRow({
              children: row.slice(0, headers.length).map(
                (cell) =>
                  new TableCell({
                    shading: striped ? shadingOf(s.stripeBg || '#F8F9FB') : undefined,
                    verticalAlign: VerticalAlign.CENTER,
                    margins: cellMargins(s.cellPadding),
                    children: [
                      new Paragraph({
                        alignment: alignmentOf(s.cellAlign),
                        children: makeTextRuns(cell, {
                          size: pxToHalfPoint(Number(s.tableFontSize || 13)),
                          color: '1A1D23',
                        }),
                      }),
                    ],
                  })
              ),
            })
          )
        })
        blocks.push(
          new Table({
            rows: tableRows,
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: tableBorders(s.borderColor || '#e2e5ec'),
          })
        )
        blocks.push(new Paragraph({ children: [], spacing: { after: 80 } }))
      }
      break
    }
    case 'chart': {
      const src = chartImages[comp.id]
      if (src) {
        const run = await makeImageRun(src, availableWidthPercent)
        if (run) {
          blocks.push(
            new Paragraph({
              children: [run],
              alignment: AlignmentType.CENTER,
              spacing: { before: 120, after: 120 },
            })
          )
        } else {
          blocks.push(placeholderParagraph(`[${renderTemplate(p.title || '图表', dataContext)}]`))
        }
      } else {
        blocks.push(placeholderParagraph(`[${renderTemplate(p.title || '图表', dataContext)}]`))
      }
      break
    }
    case 'pagebreak':
      blocks.push(new Paragraph({ children: [new PageBreak()] }))
      break
    case 'blankpage':
      blocks.push(new Paragraph({ children: [new PageBreak()] }))
      blocks.push(new Paragraph({ children: [new PageBreak()] }))
      break
    case 'spacer':
      blocks.push(
        new Paragraph({
          children: [],
          spacing: { after: pxToTwip(Number(p.height || 40)) },
        })
      )
      break
  }

  return blocks
}

async function buildWordRow(
  row: PageRow,
  chartImages: Record<string, string>,
  dataContext: DataContext
): Promise<(Paragraph | Table)[]> {
  const items = row.items.filter((item) => !item.marker)
  if (items.length === 0) return []

  const widths = items.map((item) => componentWidth(item.comp))
  const totalWidth = widths.reduce((sum, width) => sum + width, 0)
  if (items.length === 1 && widths[0] >= 99.5) {
    return buildWordComponent(items[0].comp, chartImages, dataContext, widths[0])
  }

  const cells: TableCell[] = []
  const fixedHeights: number[] = []

  for (let i = 0; i < items.length; i += 1) {
    const comp = items[i].comp
    const blocks = await buildWordComponent(comp, chartImages, dataContext, widths[i])
    const fixedHeight = componentFixedHeight(comp)
    if (fixedHeight) fixedHeights.push(fixedHeight)
    cells.push(
      new TableCell({
        width: { size: widths[i], type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.TOP,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        children: blocks.length > 0 ? blocks : [new Paragraph({ children: [] })],
      })
    )
  }

  const remaining = 100 - totalWidth
  if (remaining > 0.5) {
    cells.push(
      new TableCell({
        width: { size: remaining, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.TOP,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        children: [new Paragraph({ children: [] })],
      })
    )
  }

  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const rowHeight = fixedHeights.length > 0 ? Math.max(...fixedHeights) : 0
  return [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: {
        top: noBorder,
        bottom: noBorder,
        left: noBorder,
        right: noBorder,
        insideHorizontal: noBorder,
        insideVertical: noBorder,
      },
      rows: [
        new TableRow({
          ...(rowHeight > 0 ? { height: { value: pxToTwip(rowHeight), rule: HeightRule.ATLEAST } } : {}),
          children: cells,
        }),
      ],
    }),
    new Paragraph({ children: [], spacing: { before: 0, after: 0 } }),
  ]
}

export async function exportWord(
  components: ReportComponent[],
  chartImages: Record<string, string> = {},
  dataContext: DataContext = {},
  pages?: ReportPage[],
  pageSettings: PageSettings = defaultPageSettings()
) {
  const groups: ReportPage[] = pages && pages.length > 0
    ? pages
    : [{ rows: buildPageRows(components), blank: false, overflow: false }]
  const children: (Paragraph | Table)[] = []
  for (let pageIndex = 0; pageIndex < groups.length; pageIndex += 1) {
    if (pageIndex > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }))
    }
    const group = groups[pageIndex]
    if (group.blank) {
      children.push(new Paragraph({ children: [] }))
      continue
    }
    for (const row of group.rows) {
      if (row.marker) continue
      children.push(...(await buildWordRow(row, chartImages, dataContext)))
    }
  }

  if (children.length === 0) {
    children.push(placeholderParagraph('暂无内容'))
  }

  const { width: widthMm, height: heightMm } = getPageSizeMm(pageSettings)
  const margins = getPageMarginsMm(pageSettings)
  const document = new DocxDocument({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: mmToTwip(widthMm),
              height: mmToTwip(heightMm),
              orientation: widthMm > heightMm ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: {
              top: mmToTwip(margins.top),
              right: mmToTwip(margins.right),
              bottom: mmToTwip(margins.bottom),
              left: mmToTwip(margins.left),
            },
          },
        },
        children,
      },
    ],
  })

  const blob = await Packer.toBlob(document)
  saveAs(blob, `报告单_${todayStr()}.docx`)
}

async function waitForImages(doc: Document): Promise<void> {
  const images = Array.from(doc.images)
  await Promise.all(
    images.map((image) => {
      if (image.complete) return Promise.resolve()
      return new Promise<void>((resolve) => {
        image.addEventListener('load', () => resolve(), { once: true })
        image.addEventListener('error', () => resolve(), { once: true })
      })
    })
  )
}

export async function exportPDF(
  components: ReportComponent[],
  chartImages: Record<string, string> = {},
  dataContext: DataContext = {},
  pages?: ReportPage[],
  pageSettings: PageSettings = defaultPageSettings()
) {
  if (typeof document === 'undefined') throw new Error('仅支持浏览器环境导出 PDF')

  const metrics = getPageMetrics(pageSettings)
  const html = genHtml(components, chartImages, dataContext, pages, pageSettings)
  const iframe = document.createElement('iframe')
  iframe.setAttribute('aria-hidden', 'true')
  iframe.style.cssText = `position:fixed;left:-10000px;top:0;width:${Math.round(metrics.widthPx)}px;height:${Math.round(metrics.heightPx)}px;border:0;opacity:0;pointer-events:none`
  document.body.appendChild(iframe)

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false
      const timer = window.setTimeout(() => {
        if (settled) return
        settled = true
        reject(new Error('报告渲染超时'))
      }, 20000)
      iframe.onload = () => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        resolve()
      }
      iframe.srcdoc = html
    })

    const doc = iframe.contentDocument
    if (!doc) throw new Error('无法创建报告渲染文档')

    await waitForImages(doc)
    await new Promise((resolve) => window.setTimeout(resolve, 120))

    const pageElements = Array.from(doc.querySelectorAll<HTMLElement>('.pdf-page'))
    const targets = pageElements.length > 0 ? pageElements : [doc.body]
    const widthPx = Math.round(metrics.widthPx)
    const orientation = metrics.widthMm > metrics.heightMm ? 'landscape' : 'portrait'
    const pdf = new jsPDF({ orientation, unit: 'mm', format: [metrics.widthMm, metrics.heightMm], compress: true })
    let renderedPages = 0

    for (const target of targets) {
      const targetHeight = Math.max(target.scrollHeight, Math.round(metrics.heightPx), 1)
      if (targetHeight > 32000) throw new Error('报告内容过长，请拆分后导出 PDF')
      const scale = targetHeight > 14000 ? 1 : 2
      const canvas = await html2canvas(target, {
        scale,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        width: widthPx,
        height: targetHeight,
        windowWidth: widthPx,
        windowHeight: targetHeight,
      })

      const pagePx = Math.floor((canvas.width / metrics.widthMm) * metrics.heightMm)
      let offset = 0
      while (offset < canvas.height) {
        const remaining = canvas.height - offset
        if (renderedPages > 0 && remaining < 4) break
        if (renderedPages > 0) {
          pdf.addPage([metrics.widthMm, metrics.heightMm], orientation)
        }
        const sliceHeight = Math.min(pagePx, remaining)
        const slice = document.createElement('canvas')
        slice.width = canvas.width
        slice.height = pagePx
        const context = slice.getContext('2d')
        if (!context) throw new Error('无法创建 PDF 画布')
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, slice.width, slice.height)
        context.drawImage(canvas, 0, offset, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight)
        pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, metrics.widthMm, metrics.heightMm)
        offset += sliceHeight
        renderedPages += 1
      }
    }

    pdf.save(`报告单_${todayStr()}.pdf`)
  } finally {
    iframe.remove()
  }
}
