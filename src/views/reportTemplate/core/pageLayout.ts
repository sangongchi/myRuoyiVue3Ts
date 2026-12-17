import type { PageHeaderFooterOverride, TemplateElement, TemplateSettings } from './types'

/** 读取某页的头尾高度覆盖配置 */
export function getPageOverride(settings: TemplateSettings, pageIndex: number): PageHeaderFooterOverride | undefined {
  return settings.pageOverrides?.[String(pageIndex)]
}

/** 某页实际生效的页眉高度：单页自定义优先，否则使用全局默认 */
export function getPageHeaderHeight(settings: TemplateSettings, pageIndex: number): number {
  const override = getPageOverride(settings, pageIndex)
  const value = override?.headerHeight ?? settings.headerHeight
  return Math.max(0, Number(value) || 0)
}

/** 某页实际生效的页脚高度：单页自定义优先，否则使用全局默认 */
export function getPageFooterHeight(settings: TemplateSettings, pageIndex: number): number {
  const override = getPageOverride(settings, pageIndex)
  const value = override?.footerHeight ?? settings.footerHeight
  return Math.max(0, Number(value) || 0)
}

export interface PageBodyBounds {
  pageStart: number
  pageEnd: number
  headerBottom: number
  footerTop: number
  bodyTop: number
  bodyBottom: number
  marginLeft: number
  marginRight: number
  contentWidth: number
}

/** 某页正文可用区域（已综合页边距与页眉页脚高度） */
export function getPageBodyBounds(
  settings: TemplateSettings,
  pageIndex: number,
  pageHeight: number,
  pageWidth: number
): PageBodyBounds {
  const pageStart = pageIndex * pageHeight
  const pageEnd = pageStart + pageHeight
  const headerHeight = getPageHeaderHeight(settings, pageIndex)
  const footerHeight = getPageFooterHeight(settings, pageIndex)
  const margin = settings.margin
  const marginTop = Math.max(0, Number(margin.top) || 0)
  const marginBottom = Math.max(0, Number(margin.bottom) || 0)
  const marginLeft = Math.max(0, Number(margin.left) || 0)
  const marginRight = Math.max(0, Number(margin.right) || 0)

  return {
    pageStart,
    pageEnd,
    headerBottom: pageStart + headerHeight,
    footerTop: pageEnd - footerHeight,
    bodyTop: pageStart + Math.max(headerHeight, marginTop),
    bodyBottom: pageEnd - Math.max(footerHeight, marginBottom),
    marginLeft,
    marginRight,
    contentWidth: Math.max(0, pageWidth - marginLeft - marginRight)
  }
}

/** 第一页顶部页眉区域内的元素作为每页重复的页眉模板 */
export function isHeaderElement(el: TemplateElement, headerHeight: number, pageHeight: number): boolean {
  return el.y >= 0 && el.y < pageHeight && el.y + el.height <= headerHeight + 0.5
}

/** 第一页底部页脚区域内的元素作为每页重复的页脚模板；页码至少占据自身高度 */
export function isFooterElement(el: TemplateElement, footerHeight: number, pageHeight: number): boolean {
  const band = el.type === 'pageNumber' ? Math.max(footerHeight, el.height) : footerHeight
  return el.y >= 0 && el.y < pageHeight && el.y >= pageHeight - band - 0.5
}
