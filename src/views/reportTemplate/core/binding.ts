import type { ElementBinding, TemplateElement } from './types'
import { round } from './factory'

export const VARIABLE_RE = /\{\{\s*([^{}\s]+)\s*\}\}/g

export function getFieldValue(data: Record<string, any> | null | undefined, key: string): any {
  if (!data || !key) return undefined
  if (Object.prototype.hasOwnProperty.call(data, key)) return data[key]

  const parts = key.replace(/\[(\*|\d+)\]/g, '.$1').split('.').filter(Boolean)
  const walk = (value: any, index: number): any => {
    if (index >= parts.length) return value
    if (value === null || value === undefined) return undefined
    const part = parts[index]
    if (Array.isArray(value)) {
      if (part === '*') return value.map(item => walk(item, index + 1))
      if (/^\d+$/.test(part)) return walk(value[Number(part)], index + 1)
      return value.map(item => walk(item, index))
    }
    return walk(value[part], index + 1)
  }

  return walk(data, 0)
}

function formatListValue(value: any[]): string {
  return value
    .map(item => {
      if (Array.isArray(item)) return formatListValue(item)
      if (item && typeof item === 'object') {
        for (const key of ['label', 'name', 'text', 'title', 'value']) {
          if (item[key] !== undefined && item[key] !== null) return String(item[key])
        }
        try {
          return JSON.stringify(item)
        } catch {
          return String(item)
        }
      }
      return String(item ?? '')
    })
    .filter(text => text !== '')
    .join('、')
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

export function formatFieldValue(value: any, format: string, defaultValue = ''): string {
  const empty = value === undefined || value === null || value === ''
  if (empty) return defaultValue
  if (Array.isArray(value)) return formatListValue(value)
  if (format === 'date') {
    if (typeof value === 'number' || /^\d{10,13}$/.test(String(value))) {
      const time = Number(value) < 1e12 ? Number(value) * 1000 : Number(value)
      const date = new Date(time)
      if (!Number.isNaN(date.getTime())) {
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
      }
    }
    const text = String(value)
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
    return match ? `${match[1]}-${match[2]}-${match[3]}` : text
  }
  if (format === 'number') {
    const num = Number(value)
    return Number.isNaN(num) ? String(value) : String(round(num, 2))
  }
  if (format === 'boolean') {
    return value ? '是' : '否'
  }
  return String(value)
}

export function formatBoundValue(
  raw: any,
  binding: ElementBinding,
  data: Record<string, any> = {},
  element?: TemplateElement
): string {
  if (binding.format === 'code' && binding.code && binding.code.trim()) {
    try {
      const fn = new Function('ctx', `"use strict";\n${binding.code}\n`)
      const result = fn({ value: raw, data, element })
      if (result === undefined || result === null) return ''
      if (typeof result === 'object') {
        if ('text' in result) return String((result as any).text ?? '')
        if (Array.isArray(result)) return formatListValue(result)
        return JSON.stringify(result)
      }
      return String(result)
    } catch {
      return formatFieldValue(raw, '', binding.defaultValue)
    }
  }
  return formatFieldValue(raw, binding.format === 'code' ? '' : binding.format, binding.defaultValue)
}

export function interpolateBoundText(
  text: string,
  data: Record<string, any>,
  binding: ElementBinding,
  element?: TemplateElement
): string {
  if (!text) return ''
  return text.replace(VARIABLE_RE, (_match, key: string) =>
    formatBoundValue(getFieldValue(data, key), binding, data, element)
  )
}
