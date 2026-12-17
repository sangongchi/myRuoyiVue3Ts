import type {
  DynamicTableProps,
  ReportTemplate,
  TableProps,
  TemplateElement,
  ValidationIssue
} from './types'
import { getPaperSize } from './constants'
import { getPageBodyBounds, getPageFooterHeight, getPageHeaderHeight } from './pageLayout'
import { resolveDynamicTable } from './dynamicTable'
import { resolveColumnWidths } from './table'
import { round, uid } from './factory'
import { getFieldValue } from './binding'
import { isElementVisibleInGroup } from './group'
import { measureTableRowHeightMm } from './measure'
import { ensurePageCount, shiftElementsBelow } from './pageFlow'

interface RuntimeTable {
  headers: string[]
  rows: string[][]
  rowOffset?: number
  totalRows?: number
}

interface TableLayoutResult {
  fragments: TemplateElement[]
  lastBottom: number
}

function measureRowMm(
  cells: string[],
  widths: number[],
  element: TemplateElement,
  props: TableProps,
  data: Record<string, any>,
  section: 'header' | 'body',
  rowIndex: number
): number {
  return measureTableRowHeightMm(cells, widths, props, data, section, rowIndex, element)
}

function isBodyElement(
  element: TemplateElement,
  settings: ReportTemplate['settings'],
  pageHeight: number
): boolean {
  if (element.type === 'pageNumber') return false
  const pageIndex = Math.max(0, Math.floor(element.y / pageHeight))
  const pageStart = pageIndex * pageHeight
  const pageEnd = pageStart + pageHeight
  const header = getPageHeaderHeight(settings, pageIndex)
  const footer = getPageFooterHeight(settings, pageIndex)
  if (element.y >= pageStart && element.y + element.height <= pageStart + header + 0.5) return false
  if (element.y >= pageEnd - footer - 0.5) return false
  return true
}

function ensurePage(template: ReportTemplate, targetPageIndex: number, pageHeight: number) {
  ensurePageCount(template, targetPageIndex, pageHeight)
}

function layoutTableAt(
  template: ReportTemplate,
  table: TemplateElement,
  data: Record<string, any>,
  pageHeight: number,
  pageWidth: number,
  diagnostics: ValidationIssue[],
  fallbackToSample = false
): TableLayoutResult {
  const props = table.props as DynamicTableProps
  const key = table.key || table.binding.key
  const raw = key ? getFieldValue(data, key) : undefined
  const resolved = resolveDynamicTable(props, raw, data, { fallbackToSample })
  if (resolved.error) {
    diagnostics.push({
      level: 'warning',
      message: `动态表格转换代码执行失败：${resolved.error}`,
      elementId: table.id
    })
  }
  const headers = resolved.headers
  const rows = resolved.rows
  const columnCount = Math.max(1, headers.length, ...rows.map(row => row.length))
  const widths = resolveColumnWidths(props, columnCount, table.width)
  const headerHeight =
    props.showHeader !== false ? measureRowMm(headers, widths, table, props, data, 'header', 0) : 0
  const rowHeights = rows.map((row, rowIndex) =>
    measureRowMm(row, widths, table, props, data, 'body', rowIndex)
  )
  const fragments: TemplateElement[] = []
  let rowOffset = 0
  let startY = table.y
  let pageIndex = Math.max(0, Math.floor(startY / pageHeight))
  let first = true
  let guard = 0
  let lastBottom = startY + table.height

  while ((rowOffset < rows.length || fragments.length === 0) && guard < 300) {
    guard += 1
    const body = getPageBodyBounds(template.settings, pageIndex, pageHeight, pageWidth)
    if (startY < body.bodyTop) startY = body.bodyTop
    if (startY >= body.bodyBottom - 0.01) {
      pageIndex += 1
      ensurePage(template, pageIndex, pageHeight)
      startY = getPageBodyBounds(template.settings, pageIndex, pageHeight, pageWidth).bodyTop
      continue
    }
    const showHeader = props.showHeader !== false && (first || props.repeatHeader !== false)
    const header = showHeader ? headerHeight : 0
    const available = body.bodyBottom - startY
    let used = header
    let take = 0
    while (
      rowOffset + take < rows.length &&
      used + rowHeights[rowOffset + take] <= available + 0.01
    ) {
      used += rowHeights[rowOffset + take]
      take += 1
    }
    if (take === 0 && rowOffset < rows.length) {
      if (available > 0.1) {
        take = 1
        used = Math.min(available, header + rowHeights[rowOffset])
        diagnostics.push({
          level: 'warning',
          message: `动态表格「${table.name}」存在单行高度超过当前页正文，已按页高截断`,
          elementId: table.id
        })
      } else {
        pageIndex += 1
        ensurePage(template, pageIndex, pageHeight)
        startY = getPageBodyBounds(template.settings, pageIndex, pageHeight, pageWidth).bodyTop
        continue
      }
    }
    const fragmentRows = rows.slice(rowOffset, rowOffset + take)
    const fragment = JSON.parse(JSON.stringify(table)) as TemplateElement
    if (!first) {
      fragment.id = uid()
      fragment.groupId = undefined
    }
    fragment.y = round(startY)
    fragment.height = round(Math.max(1, used))
    const fragmentProps = fragment.props as DynamicTableProps & { __runtimeTable?: RuntimeTable }
    fragmentProps.showHeader = header > 0
    fragmentProps.__runtimeTable = {
      headers,
      rows: fragmentRows,
      rowOffset,
      totalRows: rows.length
    }
    fragments.push(fragment)
    lastBottom = fragment.y + fragment.height
    rowOffset += take
    if (rowOffset >= rows.length) break
    first = false
    pageIndex += 1
    ensurePage(template, pageIndex, pageHeight)
    startY = getPageBodyBounds(template.settings, pageIndex, pageHeight, pageWidth).bodyTop
  }

  if (fragments.length > 1 && props.merges && props.merges.length > 0) {
    diagnostics.push({
      level: 'warning',
      message: `动态表格「${table.name}」含合并单元格，跨页按普通行拆分，合并样式可能不准确`,
      elementId: table.id
    })
  }
  return { fragments, lastBottom }
}

/** 运行时动态表格布局：自动高度、跨页拆行、后续元素下移；不修改传入模板 */
export function layoutDynamicTables(
  source: ReportTemplate,
  data: Record<string, any> = {},
  options: { fallbackToSample?: boolean } = {}
): { template: ReportTemplate; diagnostics: ValidationIssue[] } {
  const template = JSON.parse(JSON.stringify(source)) as ReportTemplate
  const diagnostics: ValidationIssue[] = []
  const paper = getPaperSize(template.settings.paper, template.settings.orientation)
  const dynamicTables = template.elements
    .filter(
      element =>
        element.type === 'dynamicTable' &&
        !element.hidden &&
        isElementVisibleInGroup(element, template.groups) &&
        isBodyElement(element, template.settings, paper.height)
    )
    .sort((a, b) => a.y - b.y)
  if (dynamicTables.length === 0) return { template, diagnostics }

  const tableIds = dynamicTables.map(table => table.id)
  tableIds.forEach(tableId => {
    const table = template.elements.find(element => element.id === tableId)
    if (!table || table.type !== 'dynamicTable') return
    const originalBottom = table.y + table.height
    const { fragments, lastBottom } = layoutTableAt(
      template,
      table,
      data,
      paper.height,
      paper.width,
      diagnostics,
      options.fallbackToSample === true
    )
    const fragmentIds = new Set(fragments.map(fragment => fragment.id))
    const index = template.elements.indexOf(table)
    if (index >= 0) template.elements.splice(index, 1, ...fragments)
    shiftElementsBelow(
      template,
      originalBottom,
      lastBottom - originalBottom,
      fragmentIds,
      paper.height,
      element => isBodyElement(element, template.settings, paper.height)
    )
  })
  return { template, diagnostics }
}
