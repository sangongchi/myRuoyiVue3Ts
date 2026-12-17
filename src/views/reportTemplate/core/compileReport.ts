import type { ReportTemplate, TemplateElement, ValidationIssue } from './types'
import { getPaperSize } from './constants'
import { resolveCustomVariables } from './variables'
import { layoutDynamicTables } from './flowLayout'
import { paginateTemplate } from './paginate'
import { isElementVisibleInGroup } from './group'

export interface CompileReportOptions {
  autoPaginate?: boolean
  /** 仅设计器预览使用：未绑定数据时显示编辑器样例行 */
  fallbackToSample?: boolean
}

export interface CompiledReport {
  template: ReportTemplate
  data: Record<string, any>
  elements: TemplateElement[]
  diagnostics: ValidationIssue[]
  pageCount: number
  pageWidth: number
  pageHeight: number
  addedPages: number
}

/** 预览、PDF 与 Word 共用的一次性编译入口：变量只解析一次、布局只计算一次 */
export function compileReport(
  source: ReportTemplate,
  rawData: Record<string, any> = {},
  options: CompileReportOptions = {}
): CompiledReport {
  const diagnostics: ValidationIssue[] = []
  const seen = new Set<string>()
  const warn = (message: string, elementId?: string) => {
    const key = `${elementId ?? ''}|${message}`
    if (seen.has(key)) return
    seen.add(key)
    diagnostics.push({ level: 'warning', message, elementId })
  }

  const variableResult = resolveCustomVariables(source.variables, rawData)
  variableResult.errors.forEach(error => warn(`自定义变量「${error.key}」计算失败：${error.message}`))
  const data = variableResult.data

  let layout = layoutDynamicTables(source, data, {
    fallbackToSample: options.fallbackToSample === true
  })
  layout.diagnostics.forEach(issue => warn(issue.message, issue.elementId))
  let template = layout.template
  let addedPages = 0

  if (options.autoPaginate) {
    const pagination = paginateTemplate(template, data)
    template = pagination.template
    addedPages = pagination.addedPages
    pagination.messages.forEach(message => warn(message))
  }

  const paper = getPaperSize(template.settings.paper, template.settings.orientation)
  const pageCount = Math.max(1, Number(template.settings.pageCount) || 1)
  const elements = (template.elements || []).filter(element =>
    isElementVisibleInGroup(element, template.groups)
  )

  return {
    template,
    data,
    elements,
    diagnostics,
    pageCount,
    pageWidth: paper.width,
    pageHeight: paper.height,
    addedPages
  }
}
