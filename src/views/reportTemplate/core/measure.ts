import type { TableProps, TemplateElement, TextAlign } from './types'
import { MM_TO_PX } from './constants'
import { interpolateBoundText } from './binding'
import { resolveCellFormat } from './table'

let measureContext: CanvasRenderingContext2D | null = null

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (measureContext) return measureContext
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  measureContext = canvas.getContext('2d')
  return measureContext
}

export function measureTextLines(
  text: string,
  widthPx: number,
  element: TemplateElement,
  fontWeight?: number
): string[] {
  const paragraphs = String(text || '').split(/\r\n|\r|\n/)
  const context = getMeasureContext()
  const fontSize = Math.max(1, Number(element.style.fontSize) || 14)
  if (!context || widthPx <= 0) {
    const fallback = Math.max(1, Math.floor(widthPx / Math.max(1, fontSize)))
    return paragraphs.flatMap(paragraph => {
      if (!paragraph) return ['']
      const chunks: string[] = []
      for (let index = 0; index < paragraph.length; index += fallback) {
        chunks.push(paragraph.slice(index, index + fallback))
      }
      return chunks
    })
  }
  const style = element.style
  const weight = Math.max(100, Number(fontWeight ?? style.fontWeight) || 400)
  context.font = `${style.fontStyle || 'normal'} ${weight} ${fontSize}px ${style.fontFamily || 'SimSun'}`
  return paragraphs.flatMap(paragraph => {
    if (!paragraph) return ['']
    const lines: string[] = []
    let current = ''
    for (const char of paragraph) {
      const next = current + char
      if (current && context.measureText(next).width > widthPx) {
        lines.push(current)
        current = char
      } else {
        current = next
      }
    }
    if (current) lines.push(current)
    return lines
  })
}

export function measureTextLineCount(
  text: string,
  widthPx: number,
  element: TemplateElement,
  fontWeight?: number
): number {
  return measureTextLines(text, widthPx, element, fontWeight).length
}

export function resolveMeasuredCell(
  source: string,
  props: TableProps,
  data: Record<string, any>,
  section: 'header' | 'body',
  rowIndex: number,
  colIndex: number,
  element: TemplateElement
): { text: string; fontWeight: number; textAlign: TextAlign } {
  const format = resolveCellFormat(props.styleRules, data, section, rowIndex, colIndex, source)
  const text = format.fromCode
    ? format.text
    : interpolateBoundText(format.text, data, element.binding, element)
  const fontWeight =
    format.style.fontWeight ?? (section === 'header' ? Number(props.headerFontWeight ?? 700) : 400)
  const textAlign =
    format.style.textAlign ||
    (section === 'header' ? props.headerTextAlign : props.cellTextAlign) ||
    (section === 'header' ? 'center' : 'left')
  return { text, fontWeight, textAlign }
}

export function measureTableCellHeightMm(
  source: string,
  columnWidthPercent: number,
  props: TableProps,
  data: Record<string, any>,
  section: 'header' | 'body',
  rowIndex: number,
  colIndex: number,
  element: TemplateElement
): number {
  const cell = resolveMeasuredCell(source, props, data, section, rowIndex, colIndex, element)
  const fontSize = Math.max(1, Number(element.style.fontSize) || 14)
  const lineHeightPx = fontSize * (Number(element.style.lineHeight) || 1.5)
  const paddingPx = Math.max(0, Number(props.cellPadding) || 0)
  const borderPx = Math.max(0, Number(props.borderWidth) || 0) * 2
  const widthPx = Math.max(
    8,
    ((columnWidthPercent || 0) / 100) * element.width * MM_TO_PX - paddingPx * 2 - borderPx
  )
  const contentHeight = measureTextLineCount(cell.text, widthPx, element, cell.fontWeight) * lineHeightPx
  const fixed = Math.max(0, Number(props.cellHeight) || 0)
  return Math.max(1, Math.max(contentHeight, fixed) + paddingPx * 2 + borderPx) / MM_TO_PX
}

export function measureTableRowHeightMm(
  row: string[],
  widths: number[],
  props: TableProps,
  data: Record<string, any>,
  section: 'header' | 'body',
  rowIndex: number,
  element: TemplateElement
): number {
  let height = 0
  const columnCount = Math.max(1, widths.length, row.length)
  for (let colIndex = 0; colIndex < columnCount; colIndex += 1) {
    height = Math.max(
      height,
      measureTableCellHeightMm(
        row[colIndex] ?? '',
        widths[colIndex] ?? 0,
        props,
        data,
        section,
        rowIndex,
        colIndex,
        element
      )
    )
  }
  return height
}
