import type { DynamicTableColumn, DynamicTableProps } from './types'

export interface DynamicTableResult {
  headers: string[]
  rows: string[][]
  error?: string
}

const MAX_COLUMNS = 30

function toText(value: any): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value)
  }
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return String(value)
    }
  }
  return String(value)
}

function readPath(source: any, key: string): any {
  if (!key) return ''
  if (source === null || source === undefined) return ''
  if (Object.prototype.hasOwnProperty.call(source, key)) return source[key]
  const parts = key.replace(/\[(\*|\d+)\]/g, '.$1').split('.').filter(Boolean)
  let current = source
  for (const part of parts) {
    if (current === null || current === undefined) return ''
    current = current[part]
  }
  return current
}

function columnTitle(column: DynamicTableColumn): string {
  return column.title?.trim() || column.key || '列'
}

function normalizeColumns(raw: any): DynamicTableColumn[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map(item => {
      if (typeof item === 'string') return { key: item.trim(), title: item.trim() }
      if (item && typeof item === 'object') {
        const key = String(item.key ?? item.value ?? item.prop ?? '').trim()
        const title = String(item.title ?? item.label ?? item.name ?? key).trim()
        if (key || title) return { key, title: title || key }
      }
      return null
    })
    .filter((item): item is DynamicTableColumn => Boolean(item && item.key))
    .slice(0, MAX_COLUMNS)
}

function inferColumns(rows: any[]): DynamicTableColumn[] {
  const keys = new Set<string>()
  rows.slice(0, 50).forEach(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return
    Object.keys(row).forEach(key => keys.add(key))
  })
  return Array.from(keys)
    .slice(0, MAX_COLUMNS)
    .map(key => ({ key, title: key }))
}

function normalizeHeaderValue(value: any): string[] {
  if (value === null || value === undefined) return []
  if (Array.isArray(value)) {
    return value
      .flatMap(item => {
        if (typeof item === 'string' || typeof item === 'number') return [String(item)]
        if (item && typeof item === 'object') {
          return [String(item.title ?? item.label ?? item.name ?? item.key ?? item.value ?? '')]
        }
        return []
      })
      .map(item => item.trim())
      .filter(Boolean)
  }
  if (typeof value === 'object') {
    if (Array.isArray(value.headers)) return normalizeHeaderValue(value.headers)
    if (Array.isArray(value.columns)) return normalizeColumns(value.columns).map(columnTitle)
    return normalizeColumns([value]).map(columnTitle).filter(Boolean)
  }
  return [String(value).trim()].filter(Boolean)
}

function padRow(row: any[], count: number): string[] {
  return Array.from({ length: count }, (_, index) => toText(row?.[index]))
}

function normalizeRows(
  rows: any[],
  columns: DynamicTableColumn[],
  headersOverride: string[] | undefined,
  firstRowAsHeader: boolean,
  fallbackHeaders: string[] | undefined
): { headers: string[]; rows: string[][] } {
  const hasObjects = rows.some(row => row && typeof row === 'object' && !Array.isArray(row))
  const hasArrays = rows.some(row => Array.isArray(row))

  if (hasObjects) {
    const cols = columns.length > 0 ? columns : inferColumns(rows)
    const baseHeaders =
      headersOverride && headersOverride.length > 0
        ? headersOverride
        : cols.length > 0
          ? cols.map(columnTitle)
          : fallbackHeaders || []
    const rawRows = rows.map(row => cols.map(column => toText(readPath(row, column.key))))
    const count = Math.max(
      1,
      baseHeaders.length,
      cols.length,
      ...rawRows.map(row => row.length)
    )
    const headers = Array.from(
      { length: count },
      (_, index) => baseHeaders[index] || cols[index]?.title || cols[index]?.key || `列${index + 1}`
    )
    return {
      headers,
      rows: rawRows.map(row => padRow(row, count))
    }
  }

  if (hasArrays) {
    const useFirstRow = firstRowAsHeader && !headersOverride && columns.length === 0
    const headers = headersOverride
      ? [...headersOverride]
      : columns.length > 0
        ? columns.map(columnTitle)
        : useFirstRow
          ? (rows[0] || []).map(toText)
          : (fallbackHeaders || [])
    const body = useFirstRow ? rows.slice(1) : rows
    const count = Math.max(
      1,
      headers.length,
      columns.length,
      ...body.map(row => (Array.isArray(row) ? row.length : 1))
    )
    const normalizedHeaders = Array.from(
      { length: count },
      (_, index) => headers[index] || `列${index + 1}`
    )
    return {
      headers: normalizedHeaders,
      rows: body.map(row => padRow(Array.isArray(row) ? row : [row], count))
    }
  }

  const count = Math.max(1, columns.length, headersOverride?.length || 0)
  const headers = headersOverride?.length
    ? headersOverride
    : columns.length > 0
      ? columns.map(columnTitle)
      : fallbackHeaders?.length
        ? fallbackHeaders
        : ['值']
  return {
    headers: Array.from({ length: count }, (_, index) => headers[index] || `列${index + 1}`),
    rows: rows.map(row => padRow([row], count))
  }
}

export interface DynamicTableResolveOptions {
  /** 仅设计器使用：未绑定或数据为空时显示编辑器样例行 */
  fallbackToSample?: boolean
}

/** 按绑定值解析动态表格；转换代码返回数组或 { headers, rows } / { columns, rows } */
export function resolveDynamicTable(
  props: DynamicTableProps,
  rawValue: any,
  data: Record<string, any> = {},
  options: DynamicTableResolveOptions = {}
): DynamicTableResult {
  let value: any = rawValue
  let error: string | undefined
  const columns = normalizeColumns(props.tableColumns)
  const showHeader = props.showHeader !== false
  let headerValue = showHeader && props.headerKey ? readPath(data, props.headerKey) : undefined
  const headerCode = showHeader ? String(props.headerTransformCode || '').trim() : ''
  if (headerCode) {
    try {
      const fn = new Function('ctx', '"use strict";\n' + headerCode + '\n')
      headerValue = fn({ raw: headerValue, value: headerValue, data })
    } catch (err: any) {
      error = '表头转换失败：' + (err?.message || String(err))
      headerValue = props.headerKey ? readPath(data, props.headerKey) : undefined
    }
  }
  const boundHeaders = normalizeHeaderValue(headerValue)

  // 样例数据只允许设计器使用，正式预览和导出不得用设计数据替代真实空值
  if (
    options.fallbackToSample === true &&
    (rawValue === undefined || rawValue === null) &&
    Array.isArray(props.rows) &&
    props.rows.length > 0
  ) {
    return {
      ...normalizeRows(
        props.rows,
        columns,
        boundHeaders.length ? boundHeaders : props.headers?.length ? props.headers : undefined,
        false,
        props.headers
      ),
      error
    }
  }

  const code = String(props.transformCode || '').trim()
  if (code) {
    try {
      const fn = new Function('ctx', `"use strict";\n${code}\n`)
      value = fn({ raw: rawValue, value: rawValue, data })
    } catch (err: any) {
      error = error ? error + '；' + (err?.message || String(err)) : (err?.message || String(err))
      value = rawValue
    }
  }

  let rowsInput: any = value
  let headersOverride: string[] | undefined = boundHeaders.length ? [...boundHeaders] : undefined
  let resultColumns = columns

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (Array.isArray(value.rows)) {
      rowsInput = value.rows
      if (!headersOverride && Array.isArray(value.headers)) headersOverride = normalizeHeaderValue(value.headers)
      if (Array.isArray(value.columns)) resultColumns = normalizeColumns(value.columns)
    } else if (Array.isArray(value.data)) {
      rowsInput = value.data
      if (!headersOverride && Array.isArray(value.headers)) headersOverride = normalizeHeaderValue(value.headers)
    } else {
      rowsInput = [value]
    }
  }
  if (!Array.isArray(rowsInput)) rowsInput = rowsInput === null || rowsInput === undefined ? [] : [rowsInput]
  const normalized = normalizeRows(
    rowsInput,
    resultColumns,
    headersOverride,
    props.firstRowAsHeader !== false,
    props.headers
  )
  return { ...normalized, error }
}
