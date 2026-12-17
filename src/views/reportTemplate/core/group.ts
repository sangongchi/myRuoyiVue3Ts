import type { GroupFrame, TemplateElement } from './types'

const EPSILON = 0.01

export function isElementFullyInsideGroupFrame(
  element: TemplateElement,
  frame: GroupFrame | null | undefined
): boolean {
  if (!frame || element.width <= 0 || element.height <= 0) return true
  return (
    element.x >= frame.x - EPSILON &&
    element.y >= frame.y - EPSILON &&
    element.x + element.width <= frame.x + frame.width + EPSILON &&
    element.y + element.height <= frame.y + frame.height + EPSILON
  )
}

/** 组合内元素只整体显示或整体隐藏，不做半截裁剪 */
export function isElementVisibleInGroup(
  element: TemplateElement,
  groups: Record<string, GroupFrame> | null | undefined
): boolean {
  if (!element.groupId || !groups) return true
  return isElementFullyInsideGroupFrame(element, groups[element.groupId])
}
