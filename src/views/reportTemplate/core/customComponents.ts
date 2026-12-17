import type { CustomElementTemplate, GroupFrame, TemplateElement } from './types'
import { ELEMENT_PRESETS } from './constants'
import { round, uid } from './factory'

export const CUSTOM_COMPONENTS_STORAGE_KEY = 'report-template.custom-components.v1'
const MAX_CUSTOM_COMPONENTS = 60

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function isElementType(type: unknown): boolean {
  return ELEMENT_PRESETS.some(preset => preset.type === type)
}

function computeBounds(elements: TemplateElement[]): GroupFrame {
  const minX = Math.min(...elements.map(element => element.x))
  const minY = Math.min(...elements.map(element => element.y))
  const maxX = Math.max(...elements.map(element => element.x + element.width))
  const maxY = Math.max(...elements.map(element => element.y + element.height))
  return {
    x: round(minX),
    y: round(minY),
    width: round(Math.max(1, maxX - minX)),
    height: round(Math.max(1, maxY - minY))
  }
}

/** 把当前单元素或组合快照归一化为可重复插入的组件 */
export function createCustomElementTemplate(
  name: string,
  sourceElements: TemplateElement[],
  frame?: GroupFrame | null
): CustomElementTemplate {
  const elements = clone(sourceElements)
  if (elements.length === 0) throw new Error('没有可保存的元素')
  const isGroup = elements.length > 1
  const bounds = isGroup ? frame || computeBounds(elements) : {
    x: elements[0].x,
    y: elements[0].y,
    width: elements[0].width,
    height: elements[0].height
  }
  const width = round(Math.max(1, Number(bounds.width) || 1))
  const height = round(Math.max(1, Number(bounds.height) || 1))
  const originX = Number(bounds.x) || 0
  const originY = Number(bounds.y) || 0
  const now = new Date().toISOString()

  return {
    id: `custom_${uid()}`,
    name: name.trim(),
    width,
    height,
    elementCount: elements.length,
    createdAt: now,
    updatedAt: now,
    elements: elements.map(element => ({
      ...element,
      x: round(element.x - originX),
      y: round(element.y - originY),
      groupId: undefined
    }))
  }
}

function normalizeCustomElement(raw: any): CustomElementTemplate | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.elements)) return null
  const elements = raw.elements
    .filter((element: any) => element && isElementType(element.type))
    .map((element: any) => ({
      ...clone(element),
      id: String(element.id || uid()),
      x: round(Number(element.x) || 0),
      y: round(Number(element.y) || 0),
      width: round(Math.max(1, Number(element.width) || 1)),
      height: round(Math.max(1, Number(element.height) || 1)),
      groupId: undefined
    })) as TemplateElement[]
  if (elements.length === 0) return null
  const fallback = computeBounds(elements)
  const width = round(Math.max(1, Number(raw.width) || fallback.width))
  const height = round(Math.max(1, Number(raw.height) || fallback.height))
  const now = new Date().toISOString()
  return {
    id: String(raw.id || `custom_${uid()}`),
    name: String(raw.name || '未命名组件').trim() || '未命名组件',
    width,
    height,
    elementCount: elements.length,
    createdAt: String(raw.createdAt || now),
    updatedAt: String(raw.updatedAt || now),
    elements
  }
}

export function loadCustomComponents(): CustomElementTemplate[] {
  try {
    const text = localStorage.getItem(CUSTOM_COMPONENTS_STORAGE_KEY)
    if (!text) return []
    const data = JSON.parse(text)
    if (!Array.isArray(data)) return []
    return data
      .map(normalizeCustomElement)
      .filter((item): item is CustomElementTemplate => Boolean(item))
      .slice(0, MAX_CUSTOM_COMPONENTS)
  } catch {
    return []
  }
}

export function saveCustomComponents(items: CustomElementTemplate[]): boolean {
  try {
    localStorage.setItem(
      CUSTOM_COMPONENTS_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_CUSTOM_COMPONENTS))
    )
    return true
  } catch {
    return false
  }
}
