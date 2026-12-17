import type { ReportTemplate, TemplateElement } from './types'
import { round } from './factory'

function shiftBackCover(template: ReportTemplate, pageHeight: number) {
  const settings = template.settings
  if (!settings.backCover) return
  const lastPageStart = (settings.pageCount - 1) * pageHeight
  template.elements.forEach(element => {
    if (element.y >= lastPageStart) element.y = round(element.y + pageHeight)
  })
  Object.values(template.groups).forEach(frame => {
    if (frame.y >= lastPageStart) frame.y = round(frame.y + pageHeight)
  })
  const override = settings.pageOverrides?.[String(settings.pageCount - 1)]
  if (override) {
    settings.pageOverrides[String(settings.pageCount)] = override
    delete settings.pageOverrides[String(settings.pageCount - 1)]
  }
}

/** 增加页面；存在封尾时把原封尾整体后移，保证新增页位于封尾之前 */
export function ensurePageCount(
  template: ReportTemplate,
  targetPageIndex: number,
  pageHeight: number
): number {
  let added = 0
  const required = Math.max(
    0,
    Math.floor(targetPageIndex) + 1 + (template.settings.backCover ? 1 : 0)
  )
  while (template.settings.pageCount < required) {
    shiftBackCover(template, pageHeight)
    template.settings.pageCount += 1
    added += 1
  }
  return added
}

/** 把指定元素之后的正文内容整体下移，缺省跳过封尾页面 */
export function shiftElementsBelow(
  template: ReportTemplate,
  originalBottom: number,
  delta: number,
  excludeIds: Set<string>,
  pageHeight: number,
  shouldShift?: (element: TemplateElement) => boolean
) {
  if (!delta) return
  const shiftedGroups = new Set<string>()
  const backCoverStart = (template.settings.pageCount - 1) * pageHeight
  template.elements.forEach(element => {
    if (excludeIds.has(element.id) || element.y < originalBottom - 0.01) return
    if (template.settings.backCover && element.y >= backCoverStart) return
    if (shouldShift && !shouldShift(element)) return
    if (element.groupId) {
      if (shiftedGroups.has(element.groupId)) return
      shiftedGroups.add(element.groupId)
      const frame = template.groups[element.groupId]
      if (frame) frame.y = round(frame.y + delta)
      template.elements
        .filter(item => item.groupId === element.groupId)
        .forEach(item => {
          item.y = round(item.y + delta)
        })
    } else {
      element.y = round(element.y + delta)
    }
  })
}
