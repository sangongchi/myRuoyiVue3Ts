import type { ReportTemplate, TableProps, TemplateElement, TemplateSettings } from './types'
import { getPaperSize, MM_TO_PX } from './constants'
import {
  getPageBodyBounds,
  getPageFooterHeight,
  getPageHeaderHeight,
  isFooterElement,
  isHeaderElement
} from './pageLayout'
import { round, uid } from './factory'
import { interpolateBoundText } from './binding'
import { isElementVisibleInGroup } from './group'
import { measureTableRowHeightMm, measureTextLines } from './measure'
import { ensurePageCount, shiftElementsBelow } from './pageFlow'
import { resolveColumnWidths } from './table'

interface PaginateOptions {
  pageWidth: number
  pageHeight: number
  settings: TemplateSettings
  cover: boolean
  backCover: boolean
}

export interface PaginateResult {
  template: ReportTemplate
  addedPages: number
  messages: string[]
}

function getBodyRange(pageIndex: number, options: PaginateOptions) {
  const bounds = getPageBodyBounds(options.settings, pageIndex, options.pageHeight, options.pageWidth)
  return {
    top: bounds.bodyTop,
    bottom: bounds.bodyBottom
  }
}

function getElementText(element: TemplateElement, data: Record<string, any>): string {
  const runtimeText = element.props.__runtimeText
  if (runtimeText !== undefined) return runtimeText
  if (element.type === 'placeholder') {
    const key = element.key || element.binding.key
    if (!key) return ''
    return interpolateBoundText(`{{${key}}}`, data, element.binding, element)
  }
  if (element.type === 'text') {
    const text = (element.props as any).text || ''
    if (!text && (element.key || element.binding.key)) {
      return interpolateBoundText(`{{${element.key || element.binding.key}}}`, data, element.binding, element)
    }
    return interpolateBoundText(text, data, element.binding, element)
  }
  return ''
}

function measureElementTextLines(element: TemplateElement, text: string): string[] {
  const maxWidth = Math.max(1, element.width * MM_TO_PX - (Number(element.style.padding) || 0) * 2)
  return measureTextLines(text, maxWidth, element)
}

function createTextFragment(source: TemplateElement, text: string, y: number, height: number): TemplateElement {
  const fragment = JSON.parse(JSON.stringify(source)) as TemplateElement
  fragment.id = uid()
  fragment.groupId = undefined
  fragment.props = { ...source.props, __runtimeText: text }
  fragment.y = round(y)
  fragment.height = round(height)
  return fragment
}

function detachFromGroup(element: TemplateElement, messages: string[]) {
  if (!element.groupId) return
  element.groupId = undefined
  messages.push(`元素「${element.name}」随分页离开组合范围，已拆分为独立元素`)
}

function paginateTextElement(
  element: TemplateElement,
  options: PaginateOptions,
  elements: TemplateElement[],
  ensurePage: (targetPageIndex: number) => void,
  messages: string[],
  data: Record<string, any>
): number {
  const lineHeightMm = (Math.max(1, Number(element.style.fontSize) || 14) * (Number(element.style.lineHeight) || 1.5)) / MM_TO_PX
  const lines = measureElementTextLines(element, getElementText(element, data))
  let lastBottom = element.y + element.height
  if (lines.length === 0) return lastBottom

  let remaining = lines
  let current = element
  let pageIndex = Math.floor(current.y / options.pageHeight)
  let guard = 0

  while (remaining.length > 0 && guard < 200) {
    guard += 1
    const body = getBodyRange(pageIndex, options)
    if (current.y < body.top) current.y = body.top
    const available = body.bottom - current.y
    const maxLines = Math.max(0, Math.floor(available / lineHeightMm))

    if (maxLines <= 0) {
      pageIndex += 1
      ensurePage(pageIndex)
      detachFromGroup(current, messages)
      current.y = getBodyRange(pageIndex, options).top
      continue
    }

    const head = remaining.slice(0, maxLines)
    const tail = remaining.slice(maxLines)
    current.props = { ...current.props, __runtimeText: head.join('\n') }
    current.height = round(Math.max(1, head.length * lineHeightMm))
    lastBottom = Math.max(lastBottom, current.y + current.height)

    if (tail.length === 0) return lastBottom

    pageIndex += 1
    ensurePage(pageIndex)
    const nextBody = getBodyRange(pageIndex, options)
    const fragmentHeight = Math.min(tail.length * lineHeightMm, nextBody.bottom - nextBody.top)
    const fragment = createTextFragment(current, tail.join('\n'), nextBody.top, fragmentHeight)
    elements.push(fragment)
    current = fragment
    remaining = tail
    lastBottom = Math.max(lastBottom, current.y + current.height)
  }

  if (guard >= 200) messages.push('长文本自动分页达到最大拆分次数，请检查内容或手动调整')
  return lastBottom
}

function paginateTableElement(
  element: TemplateElement,
  options: PaginateOptions,
  elements: TemplateElement[],
  ensurePage: (targetPageIndex: number) => void,
  messages: string[],
  data: Record<string, any>
): number {
  const props = element.props as TableProps
  const rows = [...(props.rows || [])]
  let lastBottom = element.y + element.height
  if (rows.length === 0) return lastBottom

  const headers = props.headers || []
  const columnCount = Math.max(1, headers.length, ...rows.map(row => (row || []).length))
  const widths = resolveColumnWidths(props, columnCount, element.width)
  const headerHeightMm =
    props.showHeader !== false
      ? measureTableRowHeightMm(headers, widths, props, data, 'header', 0, element)
      : 0
  const rowHeights = rows.map((row, rowIndex) =>
    measureTableRowHeightMm(row, widths, props, data, 'body', rowIndex, element)
  )

  let offset = 0
  let current = element
  let pageIndex = Math.floor(current.y / options.pageHeight)
  let guard = 0

  while (offset < rows.length && guard < 200) {
    guard += 1
    const body = getBodyRange(pageIndex, options)
    if (current.y < body.top) current.y = body.top
    const available = body.bottom - current.y
    let used = headerHeightMm
    let take = 0

    while (
      offset + take < rows.length &&
      used + rowHeights[offset + take] <= available + 0.01
    ) {
      used += rowHeights[offset + take]
      take += 1
    }

    if (take === 0) {
      if (available > headerHeightMm + 0.1) {
        take = 1
        used = Math.min(available, headerHeightMm + rowHeights[offset])
        messages.push(`表格「${element.name}」存在单行高度超过当前页正文，已按页高截断`)
      } else {
        pageIndex += 1
        ensurePage(pageIndex)
        detachFromGroup(current, messages)
        current.y = getBodyRange(pageIndex, options).top
        continue
      }
    }

    const head = rows.slice(offset, offset + take)
    current.props = {
      ...props,
      __runtimeTable: {
        headers,
        rows: head,
        rowOffset: offset,
        totalRows: rows.length
      }
    }
    current.height = round(Math.max(1, used))
    lastBottom = Math.max(lastBottom, current.y + current.height)

    if (offset + take >= rows.length) return lastBottom

    offset += take
    pageIndex += 1
    ensurePage(pageIndex)
    const nextBody = getBodyRange(pageIndex, options)
    const fragment = JSON.parse(JSON.stringify(current)) as TemplateElement
    fragment.id = uid()
    fragment.groupId = undefined
    fragment.y = nextBody.top
    fragment.height = round(headerHeightMm + rowHeights[offset])
    fragment.props = {
      ...props,
      __runtimeTable: {
        headers,
        rows: rows.slice(offset),
        rowOffset: offset,
        totalRows: rows.length
      }
    }
    elements.push(fragment)
    current = fragment
    lastBottom = Math.max(lastBottom, current.y + current.height)
  }

  if (guard >= 200) messages.push('长表格自动分页达到最大拆分次数，请检查行数或手动调整')
  return lastBottom
}

function moveElementToNextPage(
  element: TemplateElement,
  options: PaginateOptions,
  ensurePage: (targetPageIndex: number) => void,
  messages: string[]
) {
  let pageIndex = Math.floor(element.y / options.pageHeight)
  const firstBody = getBodyRange(pageIndex, options)
  const bodyHeight = firstBody.bottom - firstBody.top
  if (element.height > bodyHeight) {
    messages.push(`元素「${element.name}」高度超过正文区域，无法自动流转`)
    return
  }

  let guard = 0
  while (guard < 200) {
    guard += 1
    const body = getBodyRange(pageIndex, options)
    if (element.y < body.top) element.y = body.top
    if (element.y + element.height <= body.bottom) return
    pageIndex += 1
    ensurePage(pageIndex)
    if (element.groupId) {
      element.groupId = undefined
      messages.push(`元素「${element.name}」随分页离开组合范围，已拆分为独立元素`)
    }
    element.y = getBodyRange(pageIndex, options).top
  }
}

/**
 * 自动分页：正文元素超出当前页正文区域时拆分到下一页。
 * 文本/占位符按行拆分，表格按行拆分，其他元素整体流转。
 */
export function paginateTemplate(source: ReportTemplate, data: Record<string, any> = {}): PaginateResult {
  const template = JSON.parse(JSON.stringify(source)) as ReportTemplate
  const settings = template.settings
  const paper = getPaperSize(settings.paper, settings.orientation)
  const options: PaginateOptions = {
    pageWidth: paper.width,
    pageHeight: paper.height,
    settings,
    cover: settings.cover,
    backCover: settings.backCover
  }
  const elements = template.elements
  const messages: string[] = []
  const originalPageCount = settings.pageCount
  let addedPages = 0

  const originalBackPageIndex = settings.pageCount - 1
  const originalBackPageStart = originalBackPageIndex * options.pageHeight
  const backCoverIds = new Set(
    settings.backCover
      ? elements
          .filter(element => element.y >= originalBackPageStart)
          .map(element => element.id)
      : []
  )
  const backCoverOffsets = new Map(
    elements
      .filter(element => backCoverIds.has(element.id))
      .map(element => [element.id, element.y - originalBackPageStart])
  )
  const originalBackOverride = settings.backCover
    ? settings.pageOverrides?.[String(originalBackPageIndex)]
    : undefined

  const bodyStartPage = settings.cover ? 1 : 0
  const bodyEndPage = settings.backCover ? settings.pageCount - 2 : settings.pageCount - 1
  if (bodyStartPage > bodyEndPage) {
    return { template, addedPages, messages }
  }

  const firstHeaderHeight = getPageHeaderHeight(settings, 0)
  const firstFooterHeight = getPageFooterHeight(settings, 0)
  const headerElements = elements.filter(element => isHeaderElement(element, firstHeaderHeight, options.pageHeight))
  const footerElements = elements.filter(element => isFooterElement(element, firstFooterHeight, options.pageHeight))
  const bodyElements = elements.filter(
    element =>
      !headerElements.includes(element) &&
      !footerElements.includes(element) &&
      !element.hidden &&
      isElementVisibleInGroup(element, template.groups)
  )
  const paginateElements = bodyElements
    .filter(element => {
      const pageIndex = Math.floor(element.y / options.pageHeight)
      return pageIndex >= bodyStartPage && pageIndex <= bodyEndPage
    })
    .sort((a, b) => a.y - b.y)

  const ensurePage = (targetPageIndex: number) => {
    addedPages += ensurePageCount(template, targetPageIndex, options.pageHeight)
  }

  paginateElements.forEach(element => {
    const previousIds = new Set(elements.map(item => item.id))
    const originalBottom = element.y + element.height
    let lastBottom = originalBottom

    if (element.type === 'text' || element.type === 'placeholder') {
      lastBottom = paginateTextElement(element, options, elements, ensurePage, messages, data)
    } else if (element.type === 'table') {
      lastBottom = paginateTableElement(element, options, elements, ensurePage, messages, data)
    } else {
      moveElementToNextPage(element, options, ensurePage, messages)
      lastBottom = element.y + element.height
    }

    const delta = lastBottom - originalBottom
    if (delta <= 0.01) return
    const fragmentIds = new Set(
      elements.filter(item => !previousIds.has(item.id)).map(item => item.id)
    )
    fragmentIds.add(element.id)
    shiftElementsBelow(
      template,
      originalBottom,
      delta,
      fragmentIds,
      options.pageHeight,
      item =>
        !headerElements.includes(item) &&
        !footerElements.includes(item) &&
        !item.hidden &&
        isElementVisibleInGroup(item, template.groups)
    )
  })

  if (settings.backCover && backCoverIds.size > 0) {
    const contentBottom = elements
      .filter(element => !backCoverIds.has(element.id))
      .reduce((bottom, element) => Math.max(bottom, element.y + element.height), 0)
    const backPageIndex = Math.max(
      originalBackPageIndex,
      Math.ceil(Math.max(0, contentBottom - 0.01) / options.pageHeight)
    )
    elements.forEach(element => {
      if (!backCoverIds.has(element.id)) return
      element.y = round((backCoverOffsets.get(element.id) ?? 0) + backPageIndex * options.pageHeight)
    })
    const backGroupIds = new Set(
      elements
        .filter(element => backCoverIds.has(element.id) && element.groupId)
        .map(element => String(element.groupId))
    )
    backGroupIds.forEach(groupId => {
      const frame = template.groups[groupId]
      if (!frame) return
      const members = elements.filter(element => element.groupId === groupId)
      if (members.length === 0) return
      const top = Math.min(...members.map(element => element.y))
      const bottom = Math.max(...members.map(element => element.y + element.height))
      frame.y = round(top)
      frame.height = round(Math.max(1, bottom - top))
    })
    settings.pageCount = backPageIndex + 1
    if (originalBackOverride) {
      settings.pageOverrides[String(backPageIndex)] = originalBackOverride
      if (String(originalBackPageIndex) !== String(backPageIndex)) {
        delete settings.pageOverrides[String(originalBackPageIndex)]
      }
    }
  }

  addedPages = Math.max(addedPages, settings.pageCount - originalPageCount)
  return { template, addedPages, messages }
}
