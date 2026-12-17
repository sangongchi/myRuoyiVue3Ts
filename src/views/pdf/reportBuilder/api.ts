/**
 * 报告生成器 — API 服务层
 * 封装表格/图表的后端数据获取逻辑
 */
import request from '@/utils/request'
import type { DataSourceConfig } from './types'

/**
 * 从嵌套对象中按路径取值
 * @example getNestedValue({ data: { list: [1,2] } }, 'data.list') => [1,2]
 */
function getNestedValue(obj: any, path: string): any {
  if (!path) return obj
  return path.split('.').reduce((acc, key) => {
    if (acc == null) return undefined
    return acc[key]
  }, obj)
}

/**
 * 从接口获取数据
 * @param config 数据源配置
 * @returns 解析后的数据
 */
export async function fetchApiData(config: DataSourceConfig): Promise<any> {
  if (!config.apiUrl) {
    throw new Error('未配置接口地址')
  }

  const response = await request({
    url: config.apiUrl,
    method: config.apiMethod || 'GET',
    [config.apiMethod === 'POST' ? 'data' : 'params']: config.apiParams || {},
  })

  const resData = response?.data ?? response

  if (config.apiDataPath) {
    return getNestedValue(resData, config.apiDataPath)
  }

  return resData
}

/**
 * 将接口返回的表格数据转为 { headers, rows } 格式
 * 支持两种常见后端结构:
 *  1. { headers: ['列1','列2'], rows: [['v1','v2'],...] }
 *  2. [{ col1: 'v1', col2: 'v2' }, ...] → 自动推导 headers
 */
export function normalizeTableData(raw: any): { headers: string[]; rows: string[][] } {
  if (!raw) return { headers: [], rows: [] }

  if (raw.headers && Array.isArray(raw.rows)) {
    return {
      headers: raw.headers.map(String),
      rows: raw.rows.map((r: any) => (Array.isArray(r) ? r.map(String) : Object.values(r || {}).map(String))),
    }
  }

  if (Array.isArray(raw.rows)) {
    const rows = raw.rows
    if (rows.length === 0) return { headers: [], rows: [] }
    if (Array.isArray(rows[0])) {
      const [headerRow, ...dataRows] = rows
      return {
        headers: headerRow.map(String),
        rows: dataRows.map((r: any[]) => r.map(String)),
      }
    }
    if (typeof rows[0] === 'object') {
      const headers = Object.keys(rows[0])
      return {
        headers,
        rows: rows.map((item: Record<string, any>) => headers.map((h) => String(item[h] ?? ''))),
      }
    }
    return {
      headers: ['值'],
      rows: rows.map((value: any) => [String(value ?? '')]),
    }
  }

  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'object' && !Array.isArray(raw[0])) {
    const headers = Object.keys(raw[0])
    const rows = raw.map((item: Record<string, any>) => headers.map((h) => String(item[h] ?? '')))
    return { headers, rows }
  }

  if (Array.isArray(raw) && Array.isArray(raw[0])) {
    const [headerRow, ...dataRows] = raw
    return {
      headers: headerRow.map(String),
      rows: dataRows.map((r: any[]) => r.map(String)),
    }
  }

  return { headers: [], rows: [] }
}

/**
 * 将接口返回的图表数据转为 { categories, values } 格式
 * 支持多种结构:
 *  1. { categories: ['Q1','Q2'], values: [120, 200] }
 *  2. [{ name: 'Q1', value: 120 }, ...]
 *  3. { xAxis: ['Q1','Q2'], series: [120, 200] }
 */
export function normalizeChartData(raw: any): { categories: string[]; values: number[] } {
  if (!raw) return { categories: [], values: [] }

  if (raw.categories && raw.values) {
    return {
      categories: raw.categories.map(String),
      values: raw.values.map(Number),
    }
  }

  if (raw.xAxis && raw.series) {
    return {
      categories: raw.xAxis.map(String),
      values: raw.series.map(Number),
    }
  }

  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw.rows)
      ? raw.rows
      : Array.isArray(raw.list)
        ? raw.list
        : null

  if (list && list.length > 0) {
    if (Array.isArray(list[0])) {
      return {
        categories: list.map((row: any[]) => String(row[0] ?? '')),
        values: list.map((row: any[]) => Number(row[1] ?? 0)),
      }
    }
    if (typeof list[0] === 'object') {
      const nameKey = list[0].name !== undefined ? 'name' : Object.keys(list[0])[0]
      const valKey = list[0].value !== undefined ? 'value' : Object.keys(list[0]).find((k) => k !== nameKey) || 'value'
      return {
        categories: list.map((item: any) => String(item[nameKey] ?? '')),
        values: list.map((item: any) => Number(item[valKey] ?? 0)),
      }
    }
    return {
      categories: list.map((_: any, index: number) => String(index + 1)),
      values: list.map((value: any) => Number(value ?? 0)),
    }
  }

  return { categories: [], values: [] }
}

/**
 * 创建默认数据源配置
 */
export function createDefaultDataSource(type: 'manual' | 'api' = 'manual'): DataSourceConfig {
  return {
    type,
    apiUrl: '',
    apiMethod: 'GET',
    apiParams: {},
    apiDataPath: '',
    refreshInterval: 0,
    lastFetchAt: 0,
    loading: false,
    error: '',
  }
}
