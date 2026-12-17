import type { TableColumnWidthMode, TableMerge, TableProps, TableRuleStyle, TableStyleRule, TemplateElement } from './types'
import { MM_TO_PX } from './constants'
import { round } from './factory'

/** 按当前表格内容估算元素所需高度（mm），用于取消拖拽造成的拉伸 */
export function estimateTableHeightMm(element: TemplateElement): number {
  const props = element.props as TableProps
  const rowCount = Math.max(1, (props.showHeader === false ? 0 : 1) + (props.rows?.length || 0))
  const fixedCellHeight = Math.max(0, Number(props.cellHeight) || 0)
  const rowHeightPx =
    fixedCellHeight > 0
      ? fixedCellHeight
      : Math.max(1, Number(element.style.fontSize) || 14) * (Number(element.style.lineHeight) || 1.5) +
        Math.max(0, Number(props.cellPadding) || 0) * 2
  const borderPx =
    fixedCellHeight > 0 ? 0 : (rowCount + 1) * Math.max(0, Number(props.borderWidth) || 0)
  return Math.ceil(((rowHeightPx * rowCount + borderPx) / MM_TO_PX) * 10) / 10
}

/** 列宽按比例归一化到 100%，长度不足时均分补齐 */
export function normalizeColumnWidths(widths: number[] | undefined, count: number): number[] {
  const safeCount = Math.max(1, Math.floor(count) || 1)
  if (!Array.isArray(widths) || widths.length === 0) {
    return Array.from({ length: safeCount }, () => round(100 / safeCount, 2))
  }
  const base = Array.from({ length: safeCount }, (_, index) => Math.max(0, Number(widths[index]) || 0))
  const total = base.reduce((sum, value) => sum + value, 0)
  if (total <= 0) {
    return Array.from({ length: safeCount }, () => round(100 / safeCount, 2))
  }
  return base.map(value => round((value / total) * 100, 2))
}

/** 统一表头、行数据、列宽的列数，避免行列错位 */
export function ensureTableShape(
  headers: string[],
  rows: string[][],
  columnWidths: number[]
): { headers: string[]; rows: string[][]; columnWidths: number[] } {
  const columnCount = Math.max(1, headers.length)
  const nextHeaders = Array.from({ length: columnCount }, (_, index) => String(headers[index] ?? ''))
  const nextRows = rows.map(row => Array.from({ length: columnCount }, (_, index) => String(row?.[index] ?? '')))
  return {
    headers: nextHeaders,
    rows: nextRows,
    columnWidths: normalizeColumnWidths(columnWidths, columnCount)
  }
}

/** 固定列使用 mm 宽度，其余列均分剩余宽度，返回百分比数组 */
export function resolveColumnWidths(props: TableProps, columnCount: number, tableWidthMm: number): number[] {
  const count = Math.max(1, Math.floor(columnCount) || 1)
  const width = Math.max(0, Number(tableWidthMm) || 0)
  const modes: TableColumnWidthMode[] = Array.from({ length: count }, (_, index) => {
    const mode = props.columnWidthModes?.[index]
    if (mode === 'fixed' || mode === 'percent' || mode === 'auto') return mode
    return Number(props.columnFixedWidths?.[index]) > 0 ? 'fixed' : 'auto'
  })

  if (!width) {
    return Array.from({ length: count }, () => round(100 / count, 2))
  }

  const base = modes.map((mode, index) => {
    if (mode === 'fixed') return (Math.max(0, Number(props.columnFixedWidths?.[index]) || 0) / width) * 100
    if (mode === 'percent') return Math.max(0, Number(props.columnWidths?.[index]) || 0)
    return 0
  })
  const autoCount = modes.filter(mode => mode === 'auto').length
  const definedTotal = base.reduce((sum, value) => sum + value, 0)

  if (autoCount === 0) {
    if (definedTotal <= 0) {
      return Array.from({ length: count }, () => round(100 / count, 2))
    }
    return base.map(value => round((value / definedTotal) * 100, 2))
  }

  if (definedTotal >= 100) {
    return base.map(value => round((value / definedTotal) * 100, 2))
  }

  const autoPercent = (100 - definedTotal) / autoCount
  return modes.map((mode, index) => round(mode === 'auto' ? autoPercent : base[index], 2))
}
/** 查找以当前单元格为起点的合并区域 */
export function getMergeAt(
  merges: TableMerge[] | undefined,
  section: 'header' | 'body',
  row: number,
  col: number
): TableMerge | undefined {
  return (merges || []).find(merge => merge.section === section && merge.row === row && merge.col === col)
}

/** 当前单元格是否被其他合并区域覆盖 */
export function isCoveredByMerge(
  merges: TableMerge[] | undefined,
  section: 'header' | 'body',
  row: number,
  col: number
): boolean {
  return (merges || []).some(merge => {
    if (merge.section !== section) return false
    if (merge.row === row && merge.col === col) return false
    return (
      row >= merge.row &&
      row < merge.row + merge.rowSpan &&
      col >= merge.col &&
      col < merge.col + merge.colSpan
    )
  })
}

/** 合并区域裁剪到表格范围后的实际跨度 */
export function getEffectiveSpan(
  merge: TableMerge,
  row: number,
  col: number,
  maxRows: number,
  maxCols: number
): { rowSpan: number; colSpan: number } {
  return {
    rowSpan: Math.max(1, Math.min(merge.rowSpan, maxRows - row)),
    colSpan: Math.max(1, Math.min(merge.colSpan, maxCols - col))
  }
}

function getRuleFieldValue(data: Record<string, any> | null | undefined, field: string): any {
  if (!data || !field) return undefined
  if (Object.prototype.hasOwnProperty.call(data, field)) return data[field]
  return field.split('.').reduce<any>((acc, key) => (acc == null ? acc : acc[key]), data)
}

/** 判断样式规则是否作用于当前单元格 */
export function matchesTableRule(
  rule: TableStyleRule,
  data: Record<string, any>,
  section: 'header' | 'body',
  rowIndex: number,
  colIndex: number
): boolean {
  if (rule.section && rule.section !== section) return false

  if (rule.scope === 'cell') {
    if (!rule.section && section !== 'body') return false
    if (rule.row !== rowIndex || rule.col !== colIndex) return false
  } else if (rule.scope === 'row') {
    if (!rule.section && section !== 'body') return false
    if (rule.row !== rowIndex) return false
  } else if (rule.scope === 'column') {
    if (rule.col !== colIndex) return false
  }

  if (!rule.conditionField) return true
  const value = getRuleFieldValue(data, rule.conditionField)
  const target = rule.conditionValue ?? ''
  switch (rule.conditionOperator || 'eq') {
    case 'notEmpty':
      return value !== undefined && value !== null && String(value).trim() !== ''
    case 'neq':
      return String(value ?? '') !== target
    case 'contains':
      return String(value ?? '').includes(target)
    case 'gt':
      return Number(value) > Number(target)
    case 'lt':
      return Number(value) < Number(target)
    default:
      return String(value ?? '') === target
  }
}

/** 汇总当前单元格命中的规则样式，后添加的规则优先 */
export function resolveRuleStyle(
  rules: TableStyleRule[] | undefined,
  data: Record<string, any>,
  section: 'header' | 'body',
  rowIndex: number,
  colIndex: number
): TableRuleStyle {
  const result: TableRuleStyle = {}
  ;(rules || []).forEach(rule => {
    if (!matchesTableRule(rule, data, section, rowIndex, colIndex)) return
    const style = rule.style || {}
    if (style.background) result.background = style.background
    if (style.color) result.color = style.color
    if (style.fontWeight !== undefined) result.fontWeight = style.fontWeight
    if (style.textAlign) result.textAlign = style.textAlign
    if (style.borderColor) result.borderColor = style.borderColor
  })
  return result
}
export interface CellFormatResult {
  text: string
  style: TableRuleStyle
  fromCode: boolean
}

function normalizeCodeStyle(style: any): TableRuleStyle {
  const result: TableRuleStyle = {}
  if (!style || typeof style !== 'object') return result
  if (typeof style.background === 'string' && style.background) result.background = style.background
  if (typeof style.color === 'string' && style.color) result.color = style.color
  if (style.fontWeight !== undefined && Number(style.fontWeight) > 0) result.fontWeight = Number(style.fontWeight)
  if (style.textAlign === 'left' || style.textAlign === 'center' || style.textAlign === 'right') {
    result.textAlign = style.textAlign
  }
  return result
}

function evaluateFormatCode(code: string, context: Record<string, any>): { text?: string; style?: TableRuleStyle } {
  try {
    const fn = new Function('ctx', `"use strict";\n${code}\n`)
    const result = fn(context)
    if (result === undefined || result === null) return {}
    if (typeof result === 'string' || typeof result === 'number') return { text: String(result) }
    if (typeof result === 'object') {
      return {
        text: result.text !== undefined ? String(result.text) : undefined,
        style: normalizeCodeStyle(result.style)
      }
    }
  } catch {
    return {}
  }
  return {}
}

/** 应用静态规则和自定义格式化代码，返回最终文本与样式 */
export function resolveCellFormat(
  rules: TableStyleRule[] | undefined,
  data: Record<string, any>,
  section: 'header' | 'body',
  rowIndex: number,
  colIndex: number,
  sourceText: string
): CellFormatResult {
  let text = sourceText
  let fromCode = false
  const style: TableRuleStyle = {}

  ;(rules || []).forEach(rule => {
    if (!matchesTableRule(rule, data, section, rowIndex, colIndex)) return
    const ruleStyle = rule.style || {}
    if (ruleStyle.background) style.background = ruleStyle.background
    if (ruleStyle.color) style.color = ruleStyle.color
    if (ruleStyle.fontWeight !== undefined) style.fontWeight = ruleStyle.fontWeight
    if (ruleStyle.textAlign) style.textAlign = ruleStyle.textAlign
    if (ruleStyle.borderColor) style.borderColor = ruleStyle.borderColor

    if (rule.formatCode) {
      fromCode = true
      const result = evaluateFormatCode(rule.formatCode, {
        value: text,
        sourceText,
        row: rowIndex,
        col: colIndex,
        section,
        data
      })
      if (result.text !== undefined) text = result.text
      if (result.style) Object.assign(style, result.style)
    }
  })

  return { text, style, fromCode }
}