import type { CustomVariable, FieldType } from './types'
import { uid } from './factory'

const VARIABLE_TYPES = new Set<FieldType>([
  'text',
  'multiline',
  'date',
  'number',
  'boolean',
  'image',
  'imageList',
  'list',
  'object'
])

export interface CustomVariableError {
  key: string
  message: string
}

export interface CustomVariableResult {
  data: Record<string, any>
  errors: CustomVariableError[]
}

export function normalizeCustomVariables(raw: any): CustomVariable[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  return raw
    .map((item, index) => {
      if (!item || typeof item !== 'object') return null
      const key = String(item.key ?? item.name ?? '').trim()
      const normalizedKey = key.toLowerCase()
      if (!key || seen.has(normalizedKey)) return null
      seen.add(normalizedKey)
      const type: FieldType = VARIABLE_TYPES.has(item.type) ? item.type : 'text'
      return {
        id: String(item.id || `var_${index}_${uid()}`),
        key,
        label: String(item.label || item.title || key).trim() || key,
        type,
        code: typeof item.code === 'string' ? item.code : ''
      }
    })
    .filter((item): item is CustomVariable => Boolean(item))
    .slice(0, 100)
}

/** 按顺序计算自定义变量；后定义的变量可以引用前面已计算的变量 */
export function resolveCustomVariables(
  variables: CustomVariable[] | undefined,
  source: Record<string, any> | null | undefined
): CustomVariableResult {
  const raw = source && typeof source === 'object' ? source : {}
  const data: Record<string, any> = { ...raw }
  const errors: CustomVariableError[] = []
  ;(variables || []).forEach(variable => {
    if (!variable?.key) return
    const code = String(variable.code || '').trim()
    if (!code) {
      if (data[variable.key] === undefined) data[variable.key] = ''
      return
    }
    try {
      const fn = new Function('ctx', `"use strict";\n${code}\n`)
      data[variable.key] = fn({
        data,
        raw,
        value: data[variable.key]
      })
    } catch (error: any) {
      errors.push({ key: variable.key, message: error?.message || String(error) })
      data[variable.key] = ''
    }
  })
  return { data, errors }
}
