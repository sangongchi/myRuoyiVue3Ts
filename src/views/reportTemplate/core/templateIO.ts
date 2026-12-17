import type {
  DraftPayload,
  ElementType,
  FieldDefinition,
  FieldDictionary,
  FieldType,
  GroupFrame,
  PageHeaderFooterOverride,
  ReportTemplate,
  TemplateElement,
  ValidationIssue
} from './types'
import { createDefaultSettings, createDefaultStyle, ELEMENT_PRESETS, EMPTY_DICTIONARY, getPaperSize, STORAGE_KEY, TEMPLATE_VERSION } from './constants'
import { createBinding, createElement, round, uid } from './factory'
import { isFooterElement, isHeaderElement, renderTemplateHtml } from './serializer'
import { getPageBodyBounds, getPageFooterHeight, getPageHeaderHeight } from './pageLayout'
import { normalizeCustomVariables, resolveCustomVariables } from './variables'
import type { CompileReportOptions } from './compileReport'

const FIELD_TYPE_SET = new Set<FieldType>([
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
const KEY_RE = /^[A-Za-z0-9_.]+$/

function normalizeFieldType(value: unknown): FieldType {
  const type = String(value ?? '').trim()
  return FIELD_TYPE_SET.has(type as FieldType) ? (type as FieldType) : 'text'
}

function buildFieldNode(
  item: any,
  parentKey = '',
  parentLabel = '',
  parentType: FieldType = 'object'
): FieldDefinition | null {
  if (!item || typeof item !== 'object') return null
  const key = String(item.key ?? item.value ?? item.field ?? item.name ?? '').trim()
  if (!key || !KEY_RE.test(key)) return null
  const label = String(item.label ?? item.title ?? item.name ?? key).trim()
  const type = normalizeFieldType(item.type)
  const fullKey = !parentKey ? key : parentType === 'list' ? `${parentKey}[*].${key}` : `${parentKey}.${key}`
  const pathLabel = parentLabel ? `${parentLabel} / ${label}` : label
  const children = Array.isArray(item.children)
    ? (item.children
        .map((child: any) => buildFieldNode(child, fullKey, pathLabel, type))
        .filter(Boolean) as FieldDefinition[])
    : []

  return {
    key: fullKey,
    label: label || key,
    type,
    pathLabel: pathLabel || key,
    children
  }
}

function normalizeNormalizedTree(nodes: any[], parentLabel = ''): FieldDefinition[] {
  return nodes.flatMap(node => {
    if (!node || typeof node !== 'object') return []
    const key = String(node.key ?? '').trim()
    if (!key) return []
    const label = String(node.label ?? node.title ?? key).trim() || key
    const type = normalizeFieldType(node.type)
    const pathLabel = parentLabel ? `${parentLabel} / ${label}` : label
    const children = Array.isArray(node.children) ? normalizeNormalizedTree(node.children, pathLabel) : []
    return [{ key, label, type, pathLabel, children }]
  })
}

function flattenFieldTree(nodes: FieldDefinition[]): FieldDefinition[] {
  return nodes.flatMap(node => [node, ...flattenFieldTree(node.children || [])])
}

function inferPrimitiveType(key: string, value: any): FieldType {
  if (typeof value === 'boolean') return 'boolean'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'string') {
    if (value.includes('\n')) return 'multiline'
    if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(value) || /(^|_)(date|time|at)$/i.test(key)) return 'date'
    if (/(img|image|photo|pic|avatar|logo)/i.test(key) && (!value || /^(https?:|data:image)/.test(value))) {
      return 'image'
    }
    return 'text'
  }
  return 'text'
}

function inferFieldNode(
  key: string,
  value: any,
  parentKey = '',
  parentLabel = '',
  parentType: FieldType = 'object'
): FieldDefinition | null {
  if (!key || !KEY_RE.test(key)) return null

  const fullKey = !parentKey ? key : parentType === 'list' ? `${parentKey}[*].${key}` : `${parentKey}.${key}`
  const pathLabel = parentLabel ? `${parentLabel} / ${key}` : key

  if (Array.isArray(value)) {
    const objectItems = value.filter(
      item => item && typeof item === 'object' && !Array.isArray(item)
    ) as Record<string, any>[]
    const children: FieldDefinition[] = []
    if (objectItems.length > 0) {
      const childKeys = new Set<string>()
      objectItems.forEach(item => Object.keys(item).forEach(childKey => childKeys.add(childKey)))
      childKeys.forEach(childKey => {
        const childValue = objectItems.find(item => item[childKey] !== undefined && item[childKey] !== null)?.[childKey]
        const child = inferFieldNode(childKey, childValue, fullKey, pathLabel, 'list')
        if (child) children.push(child)
      })
    }
    const type: FieldType = objectItems.length > 0 ? 'list' : /(img|image|photo|pic)/i.test(key) ? 'imageList' : 'text'
    return { key: fullKey, label: key, type, pathLabel, children }
  }

  if (value && typeof value === 'object') {
    const children: FieldDefinition[] = []
    Object.entries(value).forEach(([childKey, childValue]) => {
      const child = inferFieldNode(childKey, childValue, fullKey, pathLabel, 'object')
      if (child) children.push(child)
    })
    return { key: fullKey, label: key, type: 'object', pathLabel, children }
  }

  return { key: fullKey, label: key, type: inferPrimitiveType(key, value), pathLabel }
}

function inferFieldsFromSampleData(sampleData: Record<string, any>): FieldDefinition[] {
  return Object.entries(sampleData)
    .map(([key, value]) => inferFieldNode(key, value))
    .filter(Boolean) as FieldDefinition[]
}

function mergeFieldTrees(explicit: FieldDefinition[], inferred: FieldDefinition[]): FieldDefinition[] {
  const map = new Map<string, FieldDefinition>()
  inferred.forEach(node => map.set(node.key, node))
  explicit.forEach(node => {
    const inferredNode = map.get(node.key)
    if (
      inferredNode &&
      (node.type === 'list' || node.type === 'object') &&
      (!node.children || node.children.length === 0) &&
      inferredNode.children &&
      inferredNode.children.length > 0
    ) {
      node.children = inferredNode.children
    }
    map.set(node.key, node)
  })
  return [...map.values()]
}

/** 兼容 { tree/fields, sampleData }、字段数组、kmpath keywordList，以及仅包含 sampleData 的简化格式 */
export function normalizeDictionary(raw: any): FieldDictionary {
  if (!raw) return { ...EMPTY_DICTIONARY, sampleData: {} }

  const hasTree = Array.isArray(raw?.tree) && raw.tree.length > 0
  const hasFieldSource =
    hasTree || Array.isArray(raw) || Array.isArray(raw?.fields) || Array.isArray(raw?.list)
  const source = hasTree
    ? []
    : Array.isArray(raw)
      ? raw
      : Array.isArray(raw.fields)
        ? raw.fields
        : Array.isArray(raw.list)
          ? raw.list
          : []

  const sampleData =
    raw?.sampleData && typeof raw.sampleData === 'object' && !Array.isArray(raw.sampleData)
      ? { ...raw.sampleData }
      : !hasFieldSource && typeof raw === 'object' && !Array.isArray(raw)
        ? { ...raw }
        : {}

  const explicitTree = hasTree
    ? normalizeNormalizedTree(raw.tree)
    : (source.map((item: any) => buildFieldNode(item)).filter(Boolean) as FieldDefinition[])
  const inferredTree = inferFieldsFromSampleData(sampleData)
  const tree = mergeFieldTrees(explicitTree, inferredTree)
  const fields = flattenFieldTree(tree)
  const seen = new Set<string>()
  const uniqueFields = fields.filter((field: FieldDefinition) => {
    if (seen.has(field.key)) return false
    seen.add(field.key)
    return true
  })

  return { fields: uniqueFields, tree, sampleData }
}

function normalizeElement(raw: any): TemplateElement | null {
  if (!raw || typeof raw !== 'object') return null
  const type = String(raw.type ?? '') as ElementType
  if (!ELEMENT_PRESETS.some(item => item.type === type)) return null
  const preset = createElement(type, Number(raw.x) || 0, Number(raw.y) || 0)
  return {
    ...preset,
    id: String(raw.id || uid()),
    name: String(raw.name || preset.name),
    key: String(raw.key || ''),
    x: round(Number(raw.x) || 0),
    y: round(Number(raw.y) || 0),
    width: Math.max(1, Number(raw.width) || preset.width),
    height: Math.max(1, Number(raw.height) || preset.height),
    z: Number(raw.z) || 1,
    rotate: Number(raw.rotate) || 0,
    hidden: Boolean(raw.hidden),
    locked: Boolean(raw.locked),
    groupId: raw.groupId ? String(raw.groupId) : undefined,
    style: { ...createDefaultStyle(), ...(raw.style || {}) },
    binding: { ...createBinding(), ...(raw.binding || {}) },
    props: { ...preset.props, ...(raw.props || {}) }
  }
}

function normalizePageOverrides(raw: any, pageCount: number): Record<string, PageHeaderFooterOverride> {
  const result: Record<string, PageHeaderFooterOverride> = {}
  if (!raw || typeof raw !== 'object') return result
  Object.entries(raw).forEach(([key, value]) => {
    const page = Number(key)
    if (!Number.isInteger(page) || page < 0 || page >= pageCount) return
    if (!value || typeof value !== 'object') return
    const item: PageHeaderFooterOverride = {}
    const source = value as any
    if (source.headerHeight !== undefined) item.headerHeight = Math.max(0, Number(source.headerHeight) || 0)
    if (source.footerHeight !== undefined) item.footerHeight = Math.max(0, Number(source.footerHeight) || 0)
    if (Object.keys(item).length > 0) result[String(page)] = item
  })
  return result
}

/** 导入或读取草稿时补齐缺失字段，避免旧版本数据导致页面崩溃 */
export function normalizeTemplate(raw: any): ReportTemplate {
  const settings = { ...createDefaultSettings(), ...(raw?.settings || {}) }
  settings.pageCount = Math.max(1, Math.min(50, Number(settings.pageCount) || 1))
  settings.headerHeight = Math.max(0, Number(settings.headerHeight) || 0)
  settings.footerHeight = Math.max(0, Number(settings.footerHeight) || 0)
  settings.margin = { top: 10, right: 10, bottom: 10, left: 10, ...(settings.margin || {}) }
  settings.backgroundColor = String(settings.backgroundColor || '#ffffff')
  settings.defaultFontFamily = String(settings.defaultFontFamily || 'SimSun, 宋体, serif')
  settings.defaultFontSize = Math.max(1, Number(settings.defaultFontSize) || 14)
  settings.pageOverrides = normalizePageOverrides(raw?.settings?.pageOverrides, settings.pageCount)
  const rows = Array.isArray(raw?.elements) ? raw.elements.map(normalizeElement).filter(Boolean) : []
  const seenIds = new Set<string>()
  const pageHeight = getPaperSize(settings.paper, settings.orientation).height
  let seenPageNumber = false
  const elements = (rows as TemplateElement[])
    .map(element => {
      if (seenIds.has(element.id)) element.id = uid()
      seenIds.add(element.id)
      return element
    })
    .filter(element => {
      if (element.type !== 'pageNumber') return true
      if (seenPageNumber) return false
      seenPageNumber = true
      const band = Math.max(getPageFooterHeight(settings, 0), element.height)
      const minY = pageHeight - band
      const maxY = Math.max(minY, pageHeight - element.height)
      element.y = round(Math.max(minY, Math.min(maxY, element.y)))
      return true
    })
  return {
    version: Number(raw?.version) || TEMPLATE_VERSION,
    settings,
    elements,
    groups: normalizeGroups(raw?.groups, elements, settings),
    variables: normalizeCustomVariables(raw?.variables)
  }
}

function normalizeGroups(
  raw: unknown,
  elements: TemplateElement[],
  settings: ReportTemplate['settings']
): Record<string, GroupFrame> {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {}
  const result: Record<string, GroupFrame> = {}
  const pageHeight = getPaperSize(settings.paper, settings.orientation).height
  const pageWidth = getPaperSize(settings.paper, settings.orientation).width
  const groupIds = new Set(
    elements.map(element => element.groupId).filter((groupId): groupId is string => Boolean(groupId))
  )
  groupIds.forEach(groupId => {
    const members = elements.filter(element => element.groupId === groupId)
    if (members.length === 0) return
    const minX = Math.min(...members.map(element => element.x))
    const minY = Math.min(...members.map(element => element.y))
    const maxX = Math.max(...members.map(element => element.x + element.width))
    const maxY = Math.max(...members.map(element => element.y + element.height))
    const stored = source[groupId] || {}
    const storedX = Number(stored.x)
    const storedY = Number(stored.y)
    const storedWidth = Number(stored.width)
    const storedHeight = Number(stored.height)
    const frameX = Number.isFinite(storedX) ? storedX : minX
    const frameY = Number.isFinite(storedY) ? storedY : minY
    const frameRight = Number.isFinite(storedWidth) ? frameX + Math.max(1, storedWidth) : maxX
    const frameBottom = Number.isFinite(storedHeight) ? frameY + Math.max(1, storedHeight) : maxY
    const unionX = Math.min(frameX, minX)
    const unionY = Math.min(frameY, minY)
    const unionWidth = Math.max(1, Math.max(frameRight, maxX) - unionX)
    const unionHeight = Math.max(1, Math.max(frameBottom, maxY) - unionY)
    const pageIndex = Math.max(
      0,
      Math.min(settings.pageCount - 1, Math.floor(unionY / pageHeight))
    )
    const bounds = getPageBodyBounds(settings, pageIndex, pageHeight, pageWidth)
    const width = Math.min(unionWidth, bounds.contentWidth)
    const height = Math.min(unionHeight, bounds.bodyBottom - bounds.bodyTop)
    result[groupId] = {
      x: round(Math.max(bounds.marginLeft, Math.min(bounds.marginLeft + bounds.contentWidth - width, unionX))),
      y: round(Math.max(bounds.bodyTop, Math.min(bounds.bodyBottom - height, unionY))),
      width: round(Math.max(1, width)),
      height: round(Math.max(1, height))
    }
  })
  return result
}

export function saveDraft(template: ReportTemplate, dictionary: FieldDictionary): boolean {
  try {
    const payload: DraftPayload = {
      kind: 'report-template-designer',
      version: TEMPLATE_VERSION,
      savedAt: new Date().toISOString(),
      template,
      dictionary
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

export function loadDraft(): { template: ReportTemplate; dictionary: FieldDictionary; savedAt: string } | null {
  try {
    const text = localStorage.getItem(STORAGE_KEY)
    if (!text) return null
    const payload = JSON.parse(text) as DraftPayload
    if (!payload?.template) return null
    return {
      template: normalizeTemplate(payload.template),
      dictionary: normalizeDictionary(payload.dictionary),
      savedAt: payload.savedAt || ''
    }
  } catch {
    return null
  }
}

export function clearDraft(): void {
  localStorage.removeItem(STORAGE_KEY)
}

export function downloadFile(content: string, filename: string, mime = 'application/json'): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function todayStamp(): string {
  const date = new Date()
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value))
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`
}

export function exportTemplateJson(template: ReportTemplate, dictionary: FieldDictionary): void {
  const payload: DraftPayload = {
    kind: 'report-template-designer',
    version: TEMPLATE_VERSION,
    savedAt: new Date().toISOString(),
    template,
    dictionary
  }
  downloadFile(JSON.stringify(payload, null, 2), `${template.settings.name || '报告模板'}_${todayStamp()}.json`)
}

export function exportTemplateHtml(
  template: ReportTemplate,
  dictionary: FieldDictionary,
  options: CompileReportOptions = {}
): void {
  const { html } = renderTemplateHtml(template, dictionary.sampleData, options)
  downloadFile(html, `${template.settings.name || '报告模板'}_${todayStamp()}.html`, 'text/html')
}

export async function readJsonFile(file: File): Promise<any> {
  const text = await file.text()
  return JSON.parse(text)
}

export function parseTemplateFile(raw: any): { template: ReportTemplate; dictionary: FieldDictionary } {
  const templateSource = raw?.template ?? raw
  return {
    template: normalizeTemplate(templateSource),
    dictionary: normalizeDictionary(raw?.dictionary ?? raw?.fields ?? [])
  }
}

export function validateTemplate(template: ReportTemplate, dictionary: FieldDictionary): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const settings = template.settings
  const fieldKeys = new Set([
    ...dictionary.fields.map(field => field.key),
    ...(template.variables || []).map(variable => variable.key)
  ])
  const idSet = new Set<string>()

  if (!settings.name.trim()) issues.push({ level: 'warning', message: '模板名称为空' })
  if (settings.pageCount < 1) issues.push({ level: 'error', message: '页数至少为 1' })
  resolveCustomVariables(template.variables, dictionary.sampleData).errors.forEach(error => {
    issues.push({
      level: 'warning',
      message: `自定义变量「${error.key}」计算失败：${error.message}`
    })
  })
  const paper = getPaperSize(settings.paper, settings.orientation)
  const firstHeaderHeight = getPageHeaderHeight(settings, 0)
  const firstFooterHeight = getPageFooterHeight(settings, 0)
  const marginLeft = Math.max(0, Number(settings.margin.left) || 0)
  const marginRight = Math.max(0, Number(settings.margin.right) || 0)
  if (firstHeaderHeight + firstFooterHeight >= paper.height) {
    issues.push({ level: 'error', message: '页眉与页脚高度之和超过纸张高度' })
  }

  template.elements.forEach(el => {
    if (idSet.has(el.id)) issues.push({ level: 'error', message: `元素「${el.name}」存在重复 id`, elementId: el.id })
    idSet.add(el.id)

    const boundKeys = [el.key, el.binding.key].filter(Boolean)
    boundKeys.forEach(key => {
      if (!fieldKeys.has(key)) {
        issues.push({ level: 'warning', message: `元素「${el.name}」绑定了字典中不存在的字段「${key}」`, elementId: el.id })
      }
    })

    if (['placeholder', 'checkbox', 'image', 'dynamicTable'].includes(el.type) && !el.key && !el.binding.key) {
      issues.push({ level: 'warning', message: `元素「${el.name}」尚未绑定字段`, elementId: el.id })
    }

    if (el.type === 'table') {
      const rows = (el.props as any).rows || []
      const headers = (el.props as any).headers || []
      if (rows.some((row: any[]) => row.length !== headers.length)) {
        issues.push({ level: 'warning', message: `表格「${el.name}」存在列数与表头不一致的行`, elementId: el.id })
      }
    }

    // 元素不能超出左右页边距；正文元素不能超出每页正文上下边距
    if (!el.hidden) {
      if (el.x < marginLeft - 0.01) {
        issues.push({ level: 'error', message: `元素「${el.name}」超出左边距`, elementId: el.id })
      }
      if (el.x + el.width > paper.width - marginRight + 0.01) {
        issues.push({ level: 'error', message: `元素「${el.name}」超出右边距`, elementId: el.id })
      }

      const isHeader = isHeaderElement(el, firstHeaderHeight, paper.height)
      const isFooter = isFooterElement(el, firstFooterHeight, paper.height)
      if (!isHeader && !isFooter) {
        const startPage = Math.max(0, Math.floor(el.y / paper.height))
        const endPage = Math.max(startPage, Math.floor((el.y + el.height - 0.01) / paper.height))
        for (let page = startPage; page <= endPage; page += 1) {
          const bounds = getPageBodyBounds(settings, page, paper.height, paper.width)
          if (bounds.bodyBottom <= bounds.bodyTop) continue
          if (el.y < bounds.bodyTop - 0.01 && el.y + el.height > bounds.bodyTop + 0.01) {
            issues.push({
              level: 'error',
              message: `元素「${el.name}」超出第 ${page + 1} 页正文上边距`,
              elementId: el.id
            })
          }
          if (el.y < bounds.bodyBottom - 0.01 && el.y + el.height > bounds.bodyBottom + 0.01) {
            issues.push({
              level: 'error',
              message: `元素「${el.name}」超出第 ${page + 1} 页正文下边距`,
              elementId: el.id
            })
          }
        }
      }
    }
  })

  return issues
}
