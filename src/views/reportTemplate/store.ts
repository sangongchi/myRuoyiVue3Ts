import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { ElMessage } from 'element-plus'
import type {
  CustomElementTemplate,
  CustomVariable,
  ElementType,
  FieldDefinition,
  FieldDictionary,
  GroupFrame,
  GroupResizeOrigin,
  PageHeaderFooterOverride,
  ReportTemplate,
  TemplateElement,
  ValidationIssue
} from './core/types'
import { getPaperSize } from './core/constants'
import { getPageBodyBounds, getPageFooterHeight } from './core/pageLayout'
import { cloneElement, createDefaultTemplate, createElement, createExampleTemplate, round, uid } from './core/factory'
import {
  createCustomElementTemplate,
  loadCustomComponents,
  saveCustomComponents
} from './core/customComponents'
import { normalizeCustomVariables, resolveCustomVariables } from './core/variables'
import { compileReport } from './core/compileReport'
import {
  clearDraft,
  exportTemplateHtml,
  exportTemplateJson,
  loadDraft,
  normalizeDictionary,
  normalizeTemplate,
  saveDraft,
  validateTemplate
} from './core/templateIO'
import { isFooterElement, isHeaderElement, renderTemplateHtml } from './core/serializer'

const HISTORY_LIMIT = 80
const MIN_ZOOM = 0.3
const MAX_ZOOM = 3

export const useReportTemplateStore = defineStore('reportTemplateDesigner', () => {
  const template = ref<ReportTemplate>(createDefaultTemplate())
  const dictionary = ref<FieldDictionary>({ fields: [], sampleData: {} })
  const customComponents = ref<CustomElementTemplate[]>(loadCustomComponents())
  const selectedId = ref<string | null>(null)
  const selectedIds = ref<string[]>([])
  const activeGroupId = ref<string | null>(null)
  const panelView = ref<'overview' | 'page'>('overview')
  const settingsPageIndex = ref(0)
  const zoom = ref(1)
  const zoomBase = ref(1)
  const effectiveZoom = computed(() => zoom.value * zoomBase.value)
  const showGrid = ref(false)
  const showElementOutlines = ref(false)
  const showDynamicLayout = ref(false)
  const dirty = ref(false)
  const lastSavedAt = ref('')
  const initialized = ref(false)
  const previewVisible = ref(false)
  const previewHtml = ref('')
  const previewDiagnostics = ref<ValidationIssue[]>([])
  const previewPageCount = ref(0)
  const exportingWord = ref(false)
  const autoPaginateEnabled = ref(false)

  const history = ref<string[]>([])
  const historyIndex = ref(-1)
  let autoSaveTimer: number | undefined
  let autoSaveEnabled = false

  const selectedElement = computed<TemplateElement | null>(
    () => template.value.elements.find(el => el.id === selectedId.value) ?? null
  )
  const selectedElements = computed(() =>
    template.value.elements.filter(el => selectedIds.value.includes(el.id))
  )
  const pageSpec = computed(() => getPaperSize(template.value.settings.paper, template.value.settings.orientation))
  const canvasHeight = computed(() => pageSpec.value.height * template.value.settings.pageCount)
  const issues = computed(() => validateTemplate(template.value, dictionary.value))
  const customVariableFields = computed<FieldDefinition[]>(() =>
    (template.value.variables || []).map(variable => ({
      key: variable.key,
      label: variable.label || variable.key,
      type: variable.type,
      pathLabel: variable.label || variable.key
    }))
  )
  const availableFields = computed(() => [...dictionary.value.fields, ...customVariableFields.value])
  const availableFieldTree = computed(() => [
    ...(dictionary.value.tree && dictionary.value.tree.length > 0
      ? dictionary.value.tree
      : dictionary.value.fields),
    ...customVariableFields.value
  ])
  const resolvedSampleData = computed(
    () => resolveCustomVariables(template.value.variables, dictionary.value.sampleData).data
  )
  const layoutPreviewTemplate = computed(() => {
    if (!showDynamicLayout.value) return template.value
    return compileReport(template.value, resolvedSampleData.value, {
      autoPaginate: autoPaginateEnabled.value,
      fallbackToSample: true
    }).template
  })
  const fieldMap = computed(() => new Map(availableFields.value.map(field => [field.key, field])))

  function snapshot(): string {
    return JSON.stringify({
      settings: template.value.settings,
      elements: template.value.elements,
      groups: template.value.groups,
      variables: template.value.variables
    })
  }

  function applySnapshot(text: string) {
    const data = JSON.parse(text) as {
      settings: ReportTemplate['settings']
      elements: TemplateElement[]
      groups?: ReportTemplate['groups']
      variables?: ReportTemplate['variables']
    }
    template.value.settings = data.settings
    template.value.elements = data.elements
    template.value.groups = data.groups || {}
    template.value.variables = normalizeCustomVariables(data.variables)
    ensureSelectionValid()
  }

  function commitHistory() {
    const text = snapshot()
    if (history.value[historyIndex.value] === text) return
    history.value = history.value.slice(0, historyIndex.value + 1)
    history.value.push(text)
    if (history.value.length > HISTORY_LIMIT) history.value.shift()
    historyIndex.value = history.value.length - 1
  }

  function resetHistory() {
    history.value = [snapshot()]
    historyIndex.value = 0
  }

  function undo() {
    if (historyIndex.value <= 0) return
    historyIndex.value -= 1
    applySnapshot(history.value[historyIndex.value])
  }

  function redo() {
    if (historyIndex.value >= history.value.length - 1) return
    historyIndex.value += 1
    applySnapshot(history.value[historyIndex.value])
  }

  function init() {
    if (initialized.value) return
    initialized.value = true
    const draft = loadDraft()
    if (draft) {
      template.value = draft.template
      dictionary.value = draft.dictionary
      lastSavedAt.value = draft.savedAt
    } else {
      template.value = createDefaultTemplate()
      dictionary.value = { fields: [], sampleData: {} }
    }
    resetHistory()
    dirty.value = false
    window.setTimeout(() => {
      autoSaveEnabled = true
    }, 0)
  }

  function resetRuntimeLayout() {
    autoPaginateEnabled.value = false
    showDynamicLayout.value = false
  }

  function resetTemplate() {
    template.value = createDefaultTemplate()
    resetRuntimeLayout()
    clearSelection()
    resetHistory()
    dirty.value = true
  }

  function loadExample() {
    template.value = createExampleTemplate(dictionary.value)
    resetRuntimeLayout()
    clearSelection()
    resetHistory()
    dirty.value = true
    ElMessage.success('已载入示例模板')
  }

  function clearSelection() {
    selectedId.value = null
    selectedIds.value = []
    activeGroupId.value = null
  }

  function groupMembers(groupId: string) {
    return template.value.elements.filter(element => element.groupId === groupId)
  }

  function computeGroupFrame(members: TemplateElement[]): GroupFrame {
    const minX = Math.min(...members.map(element => element.x))
    const minY = Math.min(...members.map(element => element.y))
    const maxX = Math.max(...members.map(element => element.x + element.width))
    const maxY = Math.max(...members.map(element => element.y + element.height))
    return {
      x: round(minX),
      y: round(minY),
      width: round(Math.max(1, maxX - minX)),
      height: round(Math.max(1, maxY - minY))
    }
  }

  function ensureGroupFrame(groupId: string): GroupFrame | null {
    const members = groupMembers(groupId)
    if (members.length === 0) {
      delete template.value.groups[groupId]
      return null
    }
    const frame = template.value.groups[groupId]
    if (frame) {
      const clamped = clampGroupFrameToPage(frame)
      if (
        clamped.x !== frame.x ||
        clamped.y !== frame.y ||
        clamped.width !== frame.width ||
        clamped.height !== frame.height
      ) {
        template.value.groups[groupId] = clamped
        return clamped
      }
      return frame
    }
    const next = computeGroupFrame(members)
    template.value.groups[groupId] = next
    return next
  }

  function pruneGroupFrames() {
    const activeGroups = new Set(
      template.value.elements
        .map(element => element.groupId)
        .filter((groupId): groupId is string => Boolean(groupId))
    )
    Object.keys(template.value.groups).forEach(groupId => {
      if (!activeGroups.has(groupId)) delete template.value.groups[groupId]
    })
  }

  /** 组合框允许的最大区域：页面正文宽高 */
  function clampGroupFrameToPage(frame: GroupFrame): GroupFrame {
    const pageHeight = pageSpec.value.height
    const pageWidth = pageSpec.value.width
    const pageIndex = Math.max(
      0,
      Math.min(template.value.settings.pageCount - 1, Math.floor(frame.y / pageHeight))
    )
    const bounds = getPageBodyBounds(template.value.settings, pageIndex, pageHeight, pageWidth)
    const maxWidth = Math.max(1, bounds.contentWidth)
    const maxHeight = Math.max(1, bounds.bodyBottom - bounds.bodyTop)
    const width = Math.max(1, Math.min(frame.width, maxWidth))
    const height = Math.max(1, Math.min(frame.height, maxHeight))
    return {
      x: round(
        Math.max(bounds.marginLeft, Math.min(bounds.marginLeft + maxWidth - width, frame.x))
      ),
      y: round(
        Math.max(bounds.bodyTop, Math.min(bounds.bodyBottom - height, frame.y))
      ),
      width: round(width),
      height: round(height)
    }
  }

  /** 组合框拖拽缩放时按原快照和拖拽方向约束，顶部/左侧触边后固定对边，避免继续向反方向扩张 */
  function clampGroupResizeFrame(
    base: GroupFrame,
    target: GroupFrame,
    handle: string
  ): GroupFrame {
    if (!handle) return clampGroupFrameToPage(target)
    const pageHeight = pageSpec.value.height
    const pageWidth = pageSpec.value.width
    const pageIndex = Math.max(
      0,
      Math.min(template.value.settings.pageCount - 1, Math.floor(base.y / pageHeight))
    )
    const bounds = getPageBodyBounds(template.value.settings, pageIndex, pageHeight, pageWidth)
    const minX = bounds.marginLeft
    const maxX = bounds.marginLeft + bounds.contentWidth
    const minY = bounds.bodyTop
    const maxY = bounds.bodyBottom
    const minSize = 5
    let { x, y, width, height } = target

    if (handle.includes('w')) {
      const right = base.x + base.width
      x = Math.max(minX, Math.min(right - minSize, x))
      width = right - x
    } else if (handle.includes('e')) {
      x = base.x
      width = Math.min(width, maxX - x)
    } else {
      x = base.x
      width = base.width
    }

    if (handle.includes('n')) {
      const bottom = base.y + base.height
      y = Math.max(minY, Math.min(bottom - minSize, y))
      height = bottom - y
    } else if (handle.includes('s')) {
      y = base.y
      height = Math.min(height, maxY - y)
    } else {
      y = base.y
      height = base.height
    }

    width = Math.max(minSize, Math.min(width, maxX - minX))
    height = Math.max(minSize, Math.min(height, maxY - minY))
    x = Math.max(minX, Math.min(maxX - width, x))
    y = Math.max(minY, Math.min(maxY - height, y))
    return {
      x: round(x),
      y: round(y),
      width: round(width),
      height: round(height)
    }
  }

  /** 组内元素移动/缩放时不能越出组合框 */
  function clampToGroupFrame(
    element: TemplateElement,
    x: number,
    y: number,
    width: number,
    height: number
  ) {
    if (!element.groupId) return { x, y, width, height }
    const frame = ensureGroupFrame(element.groupId)
    if (!frame) return { x, y, width, height }
    const nextWidth = Math.min(width, frame.width)
    const nextHeight = Math.min(height, frame.height)
    return {
      x: Math.max(frame.x, Math.min(frame.x + frame.width - nextWidth, x)),
      y: Math.max(frame.y, Math.min(frame.y + frame.height - nextHeight, y)),
      width: nextWidth,
      height: nextHeight
    }
  }

  /** 清理已删除元素，并保证主选中项仍在集合中 */
  function ensureSelectionValid() {
    const ids = new Set(template.value.elements.map(element => element.id))
    selectedIds.value = selectedIds.value.filter(id => ids.has(id))
    if (!selectedId.value || !selectedIds.value.includes(selectedId.value)) {
      selectedId.value = selectedIds.value[selectedIds.value.length - 1] ?? null
    }
    if (
      activeGroupId.value &&
      !template.value.elements.some(element => element.groupId === activeGroupId.value)
    ) {
      activeGroupId.value = null
    }
  }

  function selectElement(id: string | null, additive = false) {
    if (!id) {
      clearSelection()
      return
    }
    activeGroupId.value = null
    if (additive) {
      if (selectedIds.value.includes(id)) {
        selectedIds.value = selectedIds.value.filter(selected => selected !== id)
        selectedId.value = selectedIds.value[selectedIds.value.length - 1] ?? null
      } else {
        selectedIds.value = [...selectedIds.value, id]
        selectedId.value = id
      }
      return
    }
    selectedIds.value = [id]
    selectedId.value = id
  }

  function setPrimarySelected(id: string) {
    if (selectedIds.value.includes(id)) {
      selectedId.value = id
    } else {
      selectElement(id)
    }
  }

  function selectElements(ids: string[]) {
    const existing = new Set(template.value.elements.map(element => element.id))
    selectedIds.value = Array.from(new Set(ids.filter(id => existing.has(id))))
    selectedId.value = selectedIds.value[selectedIds.value.length - 1] ?? null
    activeGroupId.value = null
  }

  function selectGroup(groupId: string) {
    const ids = template.value.elements.filter(element => element.groupId === groupId).map(element => element.id)
    if (ids.length === 0) return
    selectElements(ids)
    activeGroupId.value = groupId
  }

  function groupSelected() {
    if (selectedIds.value.length < 2) {
      ElMessage.warning('请先框选或选择至少两个元素')
      return
    }
    const groupId = `group_${uid()}`
    const ids = new Set(selectedIds.value)
    template.value.elements.forEach(element => {
      if (ids.has(element.id)) element.groupId = groupId
    })
    template.value.groups[groupId] = computeGroupFrame(groupMembers(groupId))
    activeGroupId.value = groupId
    commitHistory()
    ElMessage.success(`已将 ${ids.size} 个元素组合`)
  }

  function ungroupSelected() {
    const groupIds = new Set(
      selectedElements.value.map(element => element.groupId).filter((id): id is string => Boolean(id))
    )
    if (groupIds.size === 0) {
      ElMessage.info('当前选中元素不在任何组合中')
      return
    }
    template.value.elements.forEach(element => {
      if (element.groupId && groupIds.has(element.groupId)) delete element.groupId
    })
    groupIds.forEach(groupId => {
      delete template.value.groups[groupId]
    })
    activeGroupId.value = null
    commitHistory()
    ElMessage.success('已取消组合')
  }

  /** 删除整个组合及其内部元素 */
  function removeGroup(groupId?: string | null) {
    const id = groupId || activeGroupId.value
    if (!id) return
    const members = groupMembers(id)
    if (members.length === 0) {
      delete template.value.groups[id]
      if (activeGroupId.value === id) activeGroupId.value = null
      return
    }
    const ids = new Set(members.map(element => element.id))
    template.value.elements = template.value.elements.filter(element => !ids.has(element.id))
    delete template.value.groups[id]
    selectedId.value = null
    selectedIds.value = []
    activeGroupId.value = null
    commitHistory()
    ElMessage.success(`已删除组合及 ${ids.size} 个元素`)
  }

  /** 将当前单元素/组合保存为可复用自定义组件 */
  function saveSelectionAsCustomComponent(name: string) {
    const trimmed = String(name || '').trim()
    if (!trimmed) {
      ElMessage.warning('请输入组件名称')
      return null
    }
    const ids = new Set(selectedIds.value)
    const elements = activeGroupId.value
      ? groupMembers(activeGroupId.value)
      : template.value.elements.filter(element => ids.has(element.id))
    if (elements.length === 0) {
      ElMessage.warning('请先选择元素或组合')
      return null
    }
    const frame = activeGroupId.value
      ? template.value.groups[activeGroupId.value] || computeGroupFrame(elements)
      : elements.length > 1
        ? computeGroupFrame(elements)
        : null
    let component: CustomElementTemplate
    try {
      component = createCustomElementTemplate(trimmed, elements, frame)
    } catch (error: any) {
      ElMessage.error(`保存自定义组件失败：${error.message}`)
      return null
    }
    const next = [component, ...customComponents.value].slice(0, 60)
    if (!saveCustomComponents(next)) {
      ElMessage.error('自定义组件保存失败，请检查浏览器存储权限')
      return null
    }
    customComponents.value = next
    ElMessage.success(`已保存自定义组件“${component.name}”`)
    return component
  }

  /** 插入自定义组件；组合快照会重新生成 groupId 并保留内部相对位置 */
  function addCustomComponent(id: string, x?: number, y?: number) {
    const component = customComponents.value.find(item => item.id === id)
    if (!component) return []
    let pageNumberUsed = template.value.elements.some(element => element.type === 'pageNumber')
    let skippedPageNumbers = 0
    const available = component.elements.filter(element => {
      if (element.type !== 'pageNumber') return true
      if (pageNumberUsed) {
        skippedPageNumbers += 1
        return false
      }
      pageNumberUsed = true
      return true
    })
    if (available.length === 0) {
      ElMessage.warning('当前模板已有页码，且组件中没有其他可插入元素')
      return []
    }

    const pageHeight = pageSpec.value.height
    const pageWidth = pageSpec.value.width
    const targetY = y ?? Math.max(0, round(template.value.settings.headerHeight + 10))
    const pageIndex = Math.max(
      0,
      Math.min(template.value.settings.pageCount - 1, Math.floor(targetY / pageHeight))
    )
    const bounds = getPageBodyBounds(
      template.value.settings,
      pageIndex,
      pageHeight,
      pageWidth
    )
    const componentWidth = Math.min(component.width, bounds.contentWidth)
    const componentHeight = Math.min(component.height, bounds.bodyBottom - bounds.bodyTop)
    const left = Math.max(
      bounds.marginLeft,
      Math.min(bounds.marginLeft + bounds.contentWidth - componentWidth, x ?? (pageWidth - componentWidth) / 2)
    )
    const top = Math.max(
      bounds.bodyTop,
      Math.min(bounds.bodyBottom - componentHeight, targetY)
    )
    const isGroup = available.length > 1
    const groupId = isGroup ? `group_${uid()}` : undefined
    const frame = isGroup
      ? clampGroupFrameToPage({
          x: round(left),
          y: round(top),
          width: componentWidth,
          height: componentHeight
        })
      : null
    const originX = frame?.x ?? round(left)
    const originY = frame?.y ?? round(top)
    const baseZ = Math.max(0, ...template.value.elements.map(element => element.z))
    const sorted = [...available].sort((a, b) => (a.z || 0) - (b.z || 0))
    const created: TemplateElement[] = []

    sorted.forEach((source, index) => {
      const element = JSON.parse(JSON.stringify(source)) as TemplateElement
      element.id = uid()
      element.x = round(originX + source.x)
      element.y = round(originY + source.y)
      element.z = baseZ + index + 1
      if (groupId) {
        element.groupId = groupId
      } else {
        delete element.groupId
      }
      if (!groupId) {
        const constrained = clampToZones(element.x, element.y, element.width, element.height)
        element.x = round(constrained.x)
        element.y = round(constrained.y)
        element.width = round(constrained.width)
        element.height = round(constrained.height)
        if (element.type === 'pageNumber') {
          element.y = clampPageNumberY(element.y, element.height)
        }
      }
      template.value.elements.push(element)
      created.push(element)
    })

    if (groupId && frame) {
      template.value.groups[groupId] = frame
      activeGroupId.value = groupId
    } else {
      activeGroupId.value = null
    }
    selectedIds.value = created.map(element => element.id)
    selectedId.value = selectedIds.value[selectedIds.value.length - 1] ?? null
    commitHistory()
    ElMessage.success(
      skippedPageNumbers > 0
        ? `已插入“${component.name}”，已跳过组内重复页码`
        : `已插入自定义组件“${component.name}”`
    )
    return created
  }

  function removeCustomComponent(id: string) {
    const next = customComponents.value.filter(item => item.id !== id)
    if (next.length === customComponents.value.length) return
    if (!saveCustomComponents(next)) {
      ElMessage.error('删除失败，请检查浏览器存储权限')
      return
    }
    customComponents.value = next
    ElMessage.success('已删除自定义组件')
  }

  type GroupLayoutAction =
    | 'alignLeft'
    | 'alignCenterX'
    | 'alignRight'
    | 'alignTop'
    | 'alignCenterY'
    | 'alignBottom'

  function layoutGroup(action: GroupLayoutAction) {
    const groupId = activeGroupId.value
    const members = (groupId ? groupMembers(groupId) : selectedElements.value).filter(
      element => !element.locked
    )
    if (members.length < 2) {
      ElMessage.warning('至少需要两个可移动元素')
      return
    }

    const frame = groupId
      ? ensureGroupFrame(groupId) || computeGroupFrame(members)
      : computeGroupFrame(members)
    const gap = 2
    const targets: Array<{ element: TemplateElement; x: number; y: number }> = []
    const horizontalAlign =
      action === 'alignLeft' || action === 'alignCenterX' || action === 'alignRight'

    if (horizontalAlign) {
      const sorted = [...members].sort((a, b) => a.y - b.y || a.x - b.x)
      const columns: TemplateElement[][] = []
      let current: TemplateElement[] = []
      let usedHeight = 0
      sorted.forEach(element => {
        const nextHeight = usedHeight + (current.length > 0 ? gap : 0) + element.height
        if (current.length > 0 && nextHeight > frame.height) {
          columns.push(current)
          current = []
          usedHeight = 0
        }
        current.push(element)
        usedHeight += (current.length > 1 ? gap : 0) + element.height
      })
      if (current.length > 0) columns.push(current)

      const columnWidths = columns.map(column =>
        Math.max(...column.map(element => element.width))
      )
      const totalWidth =
        columnWidths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, columns.length - 1)
      let columnX =
        action === 'alignLeft'
          ? frame.x
          : action === 'alignCenterX'
            ? frame.x + (frame.width - totalWidth) / 2
            : frame.x + frame.width - totalWidth

      columns.forEach((column, columnIndex) => {
        const columnWidth = columnWidths[columnIndex]
        let y = frame.y
        column.forEach(element => {
          let x = columnX
          if (action === 'alignCenterX') x = columnX + (columnWidth - element.width) / 2
          if (action === 'alignRight') x = columnX + columnWidth - element.width
          targets.push({ element, x, y })
          y += element.height + gap
        })
        columnX += columnWidth + gap
      })
    } else {
      const sorted = [...members].sort((a, b) => a.x - b.x || a.y - b.y)
      const rows: TemplateElement[][] = []
      let current: TemplateElement[] = []
      let usedWidth = 0
      sorted.forEach(element => {
        const nextWidth = usedWidth + (current.length > 0 ? gap : 0) + element.width
        if (current.length > 0 && nextWidth > frame.width) {
          rows.push(current)
          current = []
          usedWidth = 0
        }
        current.push(element)
        usedWidth += (current.length > 1 ? gap : 0) + element.width
      })
      if (current.length > 0) rows.push(current)

      const rowHeights = rows.map(row => Math.max(...row.map(element => element.height)))
      const totalHeight =
        rowHeights.reduce((sum, height) => sum + height, 0) + gap * Math.max(0, rows.length - 1)
      let rowY =
        action === 'alignTop'
          ? frame.y
          : action === 'alignCenterY'
            ? frame.y + (frame.height - totalHeight) / 2
            : frame.y + frame.height - totalHeight

      rows.forEach((row, rowIndex) => {
        let x = frame.x
        row.forEach(element => {
          targets.push({ element, x, y: rowY })
          x += element.width + gap
        })
        rowY += rowHeights[rowIndex] + gap
      })
    }

    if (groupId) {
      let left = frame.x
      let top = frame.y
      let right = frame.x + frame.width
      let bottom = frame.y + frame.height
      targets.forEach(({ element, x, y }) => {
        left = Math.min(left, x)
        top = Math.min(top, y)
        right = Math.max(right, x + element.width)
        bottom = Math.max(bottom, y + element.height)
      })
      template.value.groups[groupId] = clampGroupFrameToPage({
        x: round(left),
        y: round(top),
        width: round(Math.max(1, right - left)),
        height: round(Math.max(1, bottom - top))
      })
    }

    targets.forEach(({ element, x, y }) => moveElement(element.id, x, y, true))
    commitHistory()
  }

  function layoutGroupGrid(columns: number, gap = 2) {
    const groupId = activeGroupId.value
    const members = (groupId ? groupMembers(groupId) : selectedElements.value).filter(
      element => !element.locked
    )
    if (members.length < 2) {
      ElMessage.warning('至少需要两个可移动元素')
      return
    }
    const frame = groupId
      ? ensureGroupFrame(groupId) || computeGroupFrame(members)
      : computeGroupFrame(members)
    const cols = Math.max(1, Math.min(members.length, Math.round(Number(columns) || 1)))
    const gapMm = Math.max(0, Number(gap) || 0)
    const sorted = [...members].sort((a, b) => a.y - b.y || a.x - b.x)
    const rowCount = Math.ceil(sorted.length / cols)
    const columnWidths = Array.from({ length: cols }, () => 0)
    const rowHeights = Array.from({ length: rowCount }, () => 0)

    sorted.forEach((element, index) => {
      const col = index % cols
      const row = Math.floor(index / cols)
      columnWidths[col] = Math.max(columnWidths[col], element.width)
      rowHeights[row] = Math.max(rowHeights[row], element.height)
    })

    const totalWidth = columnWidths.reduce((sum, width) => sum + width, 0) + gapMm * (cols - 1)
    const totalHeight = rowHeights.reduce((sum, height) => sum + height, 0) + gapMm * (rowCount - 1)
    const frameX = frame.x
    const frameY = frame.y
    if (groupId) {
      template.value.groups[groupId] = clampGroupFrameToPage({
        x: frameX,
        y: frameY,
        width: Math.max(frame.width, totalWidth),
        height: Math.max(frame.height, totalHeight)
      })
    }

    const colOffsets = columnWidths.map((_, index) =>
      columnWidths.slice(0, index).reduce((sum, width) => sum + width, 0) + gapMm * index
    )
    const rowOffsets = rowHeights.map((_, index) =>
      rowHeights.slice(0, index).reduce((sum, height) => sum + height, 0) + gapMm * index
    )

    sorted.forEach((element, index) => {
      const col = index % cols
      const row = Math.floor(index / cols)
      moveElement(element.id, frameX + colOffsets[col], frameY + rowOffsets[row], true)
    })
    commitHistory()
  }

  function resizeGroup(width: number, height: number) {
    const groupId = activeGroupId.value
    const members = (groupId ? groupMembers(groupId) : selectedElements.value).filter(
      element => !element.locked
    )
    if (members.length === 0) return
    const frame = groupId
      ? ensureGroupFrame(groupId) || computeGroupFrame(members)
      : computeGroupFrame(members)
    const oldWidth = Math.max(1, frame.width)
    const oldHeight = Math.max(1, frame.height)
    const nextWidth = Math.max(1, Number(width) || oldWidth)
    const nextHeight = Math.max(1, Number(height) || oldHeight)
    const sx = nextWidth / oldWidth
    const sy = nextHeight / oldHeight

    if (groupId) {
      const targetFrame = clampGroupFrameToPage({
        x: frame.x,
        y: frame.y,
        width: nextWidth,
        height: nextHeight
      })
      template.value.groups[groupId] = targetFrame
      members.forEach(element => {
        resizeElement(
          element.id,
          targetFrame.x + (element.x - frame.x) * (targetFrame.width / oldWidth),
          targetFrame.y + (element.y - frame.y) * (targetFrame.height / oldHeight),
          Math.max(1, element.width * (targetFrame.width / oldWidth)),
          Math.max(1, element.height * (targetFrame.height / oldHeight))
        )
      })
    } else {
      members.forEach(element => {
        resizeElement(
          element.id,
          frame.x + (element.x - frame.x) * sx,
          frame.y + (element.y - frame.y) * sy,
          Math.max(1, element.width * sx),
          Math.max(1, element.height * sy)
        )
      })
    }
    commitHistory()
  }

  /** 拖动组合框边缘只调整外围框，内部元素几何完全不变 */
  function resizeGroupFrame(
    groupId: string,
    x: number,
    y: number,
    width: number,
    height: number,
    origin?: GroupResizeOrigin,
    handle = ''
  ) {
    const frame = ensureGroupFrame(groupId)
    if (!frame || groupMembers(groupId).length === 0) return
    const baseFrame = origin?.frame || frame
    template.value.groups[groupId] = clampGroupResizeFrame(
      baseFrame,
      {
        x: round(x),
        y: round(y),
        width: Math.max(5, width),
        height: Math.max(5, height)
      },
      handle
    )
  }

  function setPanelView(view: 'overview' | 'page', pageIndex = 0) {
    const count = template.value.settings.pageCount
    panelView.value = view
    settingsPageIndex.value = Math.max(0, Math.min(count - 1, Math.round(pageIndex) || 0))
    clearSelection()
  }

  function openGlobalSettings() {
    setPanelView('overview')
  }

  function openPageSettings(pageIndex: number) {
    setPanelView('page', pageIndex)
  }

  function showOverview() {
    setPanelView('overview')
  }

  function addElement(type: ElementType, x?: number, y?: number) {
    if (type === 'pageNumber') {
      const existing = template.value.elements.find(element => element.type === 'pageNumber')
      if (existing) {
        selectedId.value = existing.id
        selectedIds.value = [existing.id]
        ElMessage.warning('页码元素每页只能有一个，已选中现有页码')
        return existing
      }
    }
    const preset = createElement(type)
    const top =
      type === 'pageNumber'
        ? clampPageNumberY(pageSpec.value.height - getPageFooterHeight(template.value.settings, 0) + 2, preset.height)
        : y ?? Math.max(0, round(template.value.settings.headerHeight + 10))
    const pageIndex = Math.max(
      0,
      Math.min(template.value.settings.pageCount - 1, Math.floor(top / pageSpec.value.height))
    )
    const bounds = getPageBodyBounds(
      template.value.settings,
      pageIndex,
      pageSpec.value.height,
      pageSpec.value.width
    )
    const fullWidthLayout = ['divider', 'spacer', 'pageBreak'].includes(type)
    const left = fullWidthLayout
      ? bounds.marginLeft
      : x ?? Math.max(0, round((pageSpec.value.width - preset.width) / 2))
    const el = createElement(type, left, top)
    if (fullWidthLayout) {
      el.width = Math.max(1, bounds.contentWidth)
    }
    el.style.fontFamily = template.value.settings.defaultFontFamily || el.style.fontFamily
    el.style.fontSize = Math.max(1, Number(template.value.settings.defaultFontSize) || el.style.fontSize)
    const constrained = clampToZones(el.x, el.y, el.width, el.height)
    el.x = round(constrained.x)
    el.y = type === 'pageNumber' ? clampPageNumberY(constrained.y, el.height) : round(constrained.y)
    el.width = round(constrained.width)
    template.value.elements.push(el)
    selectedId.value = el.id
    selectedIds.value = [el.id]
    commitHistory()
    return el
  }

  /** 在落点插入分页：当前页落点之后的元素整体后移一页 */
  function insertPageBreak(y?: number) {
    const settings = template.value.settings
    if (settings.pageCount >= 50) {
      ElMessage.warning('页数已达上限 50 页')
      return false
    }
    if (y === undefined || !Number.isFinite(Number(y))) {
      ElMessage.warning('请将分页符拖拽到需要分页的位置')
      return false
    }

    const pageHeight = pageSpec.value.height
    const pageIndex = Math.max(0, Math.min(settings.pageCount - 1, Math.floor(Number(y) / pageHeight)))
    const pageStart = pageIndex * pageHeight
    const pageEnd = pageStart + pageHeight
    const breakY = Math.max(pageStart, Math.min(pageEnd, Number(y)))

    let moved = 0
    template.value.elements.forEach(element => {
      const elementPage = Math.floor(element.y / pageHeight)
      if (elementPage > pageIndex || (elementPage === pageIndex && element.y >= breakY)) {
        element.y = round(element.y + pageHeight)
        moved += 1
      }
    })

    const nextOverrides: Record<string, PageHeaderFooterOverride> = {}
    Object.entries(settings.pageOverrides || {}).forEach(([key, value]) => {
      const index = Number(key)
      if (!Number.isInteger(index)) return
      nextOverrides[String(index > pageIndex ? index + 1 : index)] = value
    })
    settings.pageOverrides = nextOverrides
    settings.pageCount += 1
    if (settingsPageIndex.value > pageIndex) settingsPageIndex.value += 1
    clearSelection()
    commitHistory()
    ElMessage.success(`已插入分页符，${moved} 个元素移至第 ${pageIndex + 2} 页`)
    return true
  }

  function addFieldElement(key: string, x?: number, y?: number) {
    const field = fieldMap.value.get(key)
    const el = addElement('placeholder', x, y)
    el.key = key
    el.binding.key = key
    el.name = field?.label || key
    commitHistory()
    return el
  }

  function removeElement(id: string) {
    const index = template.value.elements.findIndex(el => el.id === id)
    if (index < 0) return
    template.value.elements.splice(index, 1)
    pruneGroupFrames()
    selectedIds.value = selectedIds.value.filter(selected => selected !== id)
    ensureSelectionValid()
    commitHistory()
  }

  function duplicateElement(id: string) {
    const source = template.value.elements.find(el => el.id === id)
    if (!source) return
    if (source.type === 'pageNumber') {
      selectedId.value = source.id
      selectedIds.value = [source.id]
      ElMessage.warning('页码元素每页只能有一个，不能复制')
      return
    }
    const clone = cloneElement(source)
    template.value.elements.push(clone)
    selectedId.value = clone.id
    selectedIds.value = [clone.id]
    commitHistory()
    ElMessage.success('已复制元素')
  }

  function updateElement(id: string, patch: Partial<TemplateElement>) {
    const el = template.value.elements.find(item => item.id === id)
    if (!el) return
    Object.assign(el, patch)
  }

  /** 约束元素不跨越所在页的页眉/正文、正文/页脚边界 */
  function clampToZones(x: number, y: number, width: number, height: number) {
    const settings = template.value.settings
    const pageHeight = pageSpec.value.height
    const pageWidth = pageSpec.value.width
    const centerY = y + height / 2
    const pageIndex = Math.max(0, Math.floor(centerY / pageHeight))
    const bounds = getPageBodyBounds(settings, pageIndex, pageHeight, pageWidth)
    const minX = bounds.marginLeft
    const maxX = pageWidth - bounds.marginRight
    const contentWidth = Math.max(0, maxX - minX)

    if (contentWidth > 0) {
      width = Math.min(width, contentWidth)
      x = Math.max(minX, Math.min(maxX - width, x))
    }

    const headerHeight = bounds.headerBottom - bounds.pageStart
    const footerHeight = bounds.pageEnd - bounds.footerTop
    const bodyHeight = bounds.bodyBottom - bounds.bodyTop

    if (centerY < bounds.headerBottom) {
      if (height <= headerHeight) {
        y = Math.min(Math.max(bounds.pageStart, y), bounds.headerBottom - height)
      } else {
        y = bounds.bodyTop
      }
    } else if (centerY > bounds.footerTop) {
      if (height <= footerHeight) {
        y = Math.max(bounds.footerTop, Math.min(bounds.pageEnd - height, y))
      } else {
        y = Math.max(bounds.bodyTop, bounds.footerTop - height)
      }
    } else if (height <= bodyHeight) {
      y = Math.max(bounds.bodyTop, Math.min(bounds.bodyBottom - height, y))
    } else {
      y = Math.max(bounds.bodyTop, y)
    }

    return { x, y: round(y), width, height }
  }

  /** 页码始终使用第一页页脚，保证多页画布与打印时都能联动重复。 */
  function clampPageNumberY(y: number, height: number) {
    const pageHeight = pageSpec.value.height
    const footerHeight = getPageFooterHeight(template.value.settings, 0)
    const band = Math.max(footerHeight, height)
    const footerTop = pageHeight - band
    const maxY = Math.max(footerTop, pageHeight - height)
    return round(Math.max(footerTop, Math.min(maxY, y)))
  }

  function clampPageNumberElements() {
    template.value.elements.forEach(element => {
      if (element.type === 'pageNumber') element.y = clampPageNumberY(element.y, element.height)
    })
  }

  function moveGroup(groupId: string, x: number, y: number) {
    const frame = ensureGroupFrame(groupId)
    if (!frame) return
    const targetFrame = clampGroupFrameToPage({ ...frame, x: round(x), y: round(y) })
    const dx = targetFrame.x - frame.x
    const dy = targetFrame.y - frame.y
    template.value.groups[groupId] = targetFrame
    groupMembers(groupId).forEach(element => {
      moveElement(element.id, element.x + dx, element.y + dy)
    })
  }

  function moveElement(id: string, x: number, y: number, ignoreGroupFrame = false) {
    const el = template.value.elements.find(item => item.id === id)
    if (!el) return
    const zone = clampToZones(x, y, el.width, el.height)
    const constrained = ignoreGroupFrame
      ? zone
      : clampToGroupFrame(el, zone.x, zone.y, el.width, el.height)
    el.x = round(constrained.x)
    el.y =
      el.type === 'pageNumber'
        ? clampPageNumberY(constrained.y, el.height)
        : round(Math.max(-el.height + 3, Math.min(canvasHeight.value - 3, constrained.y)))
  }

  function resizeElement(id: string, x: number, y: number, width: number, height: number) {
    const el = template.value.elements.find(item => item.id === id)
    if (!el) return
    const zone = clampToZones(x, y, width, height)
    const constrained = clampToGroupFrame(el, zone.x, zone.y, zone.width, zone.height)
    el.x = round(constrained.x)
    el.y = el.type === 'pageNumber' ? clampPageNumberY(constrained.y, constrained.height) : round(constrained.y)
    el.width = round(Math.max(3, constrained.width))
    el.height = round(Math.max(1, constrained.height))
  }

  /** 属性面板修改几何后，再执行一次边界约束 */
  function applyZoneConstraint(id: string) {
    const el = template.value.elements.find(item => item.id === id)
    if (!el) return
    const zone = clampToZones(el.x, el.y, el.width, el.height)
    const constrained = clampToGroupFrame(el, zone.x, zone.y, zone.width, zone.height)
    el.x = round(constrained.x)
    el.y = el.type === 'pageNumber' ? clampPageNumberY(constrained.y, constrained.height) : round(constrained.y)
    el.width = round(constrained.width)
    el.height = round(Math.max(1, constrained.height))
  }

  function nudgeSelected(dx: number, dy: number) {
    if (selectedElements.value.length === 0) return
    selectedElements.value.forEach(el => {
      if (el.locked) return
      moveElement(el.id, el.x + dx, el.y + dy)
    })
    commitHistory()
  }

  function updateSettings(patch: Partial<ReportTemplate['settings']>, commit = true) {
    Object.assign(template.value.settings, patch)
    if (template.value.settings.pageCount < 1) template.value.settings.pageCount = 1
    if ('paper' in patch || 'orientation' in patch || 'footerHeight' in patch) clampPageNumberElements()
    if (commit) commitHistory()
  }

  function updateMargin(patch: Partial<ReportTemplate['settings']['margin']>) {
    Object.assign(template.value.settings.margin, patch)
    commitHistory()
  }

  function setDefaultTextStyle(
    field: 'defaultFontFamily' | 'defaultFontSize',
    value: string | number,
    applyToAll = true
  ) {
    if (field === 'defaultFontFamily') {
      const fontFamily = String(value || '').trim() || 'SimSun, 宋体, serif'
      template.value.settings.defaultFontFamily = fontFamily
      if (applyToAll) {
        template.value.elements.forEach(element => {
          element.style.fontFamily = fontFamily
        })
      }
    } else {
      const fontSize = Math.max(1, Math.min(200, Number(value) || 14))
      template.value.settings.defaultFontSize = fontSize
      if (applyToAll) {
        template.value.elements.forEach(element => {
          element.style.fontSize = fontSize
        })
      }
    }
    commitHistory()
  }

  function updatePageOverride(pageIndex: number, patch: Partial<PageHeaderFooterOverride>, commit = true) {
    const key = String(pageIndex)
    const current = template.value.settings.pageOverrides[key] || {}
    template.value.settings.pageOverrides[key] = { ...current, ...patch }
    if (pageIndex === 0 && 'footerHeight' in patch) clampPageNumberElements()
    if (commit) commitHistory()
  }

  function clearPageHeaderFooterOverride(pageIndex: number, field: keyof PageHeaderFooterOverride) {
    const key = String(pageIndex)
    const current = template.value.settings.pageOverrides[key]
    if (!current) return
    const next = { ...current }
    delete next[field]
    if (Object.keys(next).length === 0) {
      delete template.value.settings.pageOverrides[key]
    } else {
      template.value.settings.pageOverrides[key] = next
    }
    if (pageIndex === 0 && field === 'footerHeight') clampPageNumberElements()
    commitHistory()
  }

  /** linked=true 恢复跟随全局；linked=false 把当前全局值固化为该页自定义值 */
  function setPageHeaderFooterLinked(pageIndex: number, field: keyof PageHeaderFooterOverride, linked: boolean) {
    if (linked) {
      clearPageHeaderFooterOverride(pageIndex, field)
      return
    }
    const globalValue =
      field === 'headerHeight' ? template.value.settings.headerHeight : template.value.settings.footerHeight
    updatePageOverride(pageIndex, { [field]: globalValue })
  }

  function prunePageOverrides(count: number) {
    const source = template.value.settings.pageOverrides || {}
    const next: Record<string, PageHeaderFooterOverride> = {}
    Object.entries(source).forEach(([key, value]) => {
      const page = Number(key)
      if (Number.isInteger(page) && page >= 0 && page < count) next[key] = value
    })
    template.value.settings.pageOverrides = next
  }

  function shiftPageOverridesForInsert(index: number) {
    const source = template.value.settings.pageOverrides || {}
    const next: Record<string, PageHeaderFooterOverride> = {}
    Object.entries(source).forEach(([key, value]) => {
      const page = Number(key)
      if (!Number.isInteger(page)) return
      next[String(page >= index ? page + 1 : page)] = value
    })
    template.value.settings.pageOverrides = next
  }

  function shiftPageOverridesForRemove(index: number) {
    const source = template.value.settings.pageOverrides || {}
    const next: Record<string, PageHeaderFooterOverride> = {}
    Object.entries(source).forEach(([key, value]) => {
      const page = Number(key)
      if (!Number.isInteger(page) || page === index) return
      next[String(page > index ? page - 1 : page)] = value
    })
    template.value.settings.pageOverrides = next
  }

  function addPage() {
    template.value.settings.pageCount += 1
    commitHistory()
  }

  function removePage() {
    if (template.value.settings.pageCount <= 1) return
    const pageIndex = template.value.settings.pageCount - 1
    const pageHeight = pageSpec.value.height
    const before = template.value.elements.length
    template.value.elements = template.value.elements.filter(el => el.y < pageIndex * pageHeight)
    template.value.settings.pageCount -= 1
    pruneGroupFrames()
    prunePageOverrides(template.value.settings.pageCount)
    if (before !== template.value.elements.length) {
      ElMessage.warning('已删除最后一页及其中的元素')
    }
    commitHistory()
  }

  /** 在指定页之前插入一页，原页及之后的元素整体下移 */
  function insertPageBefore(index: number) {
    const settings = template.value.settings
    const pageHeight = pageSpec.value.height
    const pageCount = settings.pageCount
    let insertAt = Math.max(0, Math.min(pageCount, Math.round(index) || 0))

    // 有封尾页时，始终插在封尾页之前，保证封尾页留在最后
    if (settings.backCover && insertAt >= pageCount - 1) {
      insertAt = pageCount - 1
    }

    if (insertAt === 0) {
      // 在第一页前插入时，页眉/页脚模板保留在第一页，仅正文元素下移
      const headerHeight = Math.max(0, Number(settings.headerHeight) || 0)
      const footerHeight = Math.max(0, Number(settings.footerHeight) || 0)
      template.value.elements.forEach(element => {
        if (
          !isHeaderElement(element, headerHeight, pageHeight) &&
          !isFooterElement(element, footerHeight, pageHeight)
        ) {
          element.y = round(element.y + pageHeight)
        }
      })
    } else {
      template.value.elements.forEach(element => {
        if (element.y >= insertAt * pageHeight) {
          element.y = round(element.y + pageHeight)
        }
      })
    }

    shiftPageOverridesForInsert(insertAt)
    settings.pageCount += 1
    commitHistory()
  }

  /** 在指定页之后插入一页 */
  function insertPageAfter(index: number) {
    insertPageBefore(index + 1)
  }

  /** 删除指定页及其中的元素，后续页元素整体上移 */
  function removePageAt(index: number) {
    const settings = template.value.settings
    if (settings.pageCount <= 1) return
    const pageHeight = pageSpec.value.height
    const target = Math.max(0, Math.min(settings.pageCount - 1, Math.round(index) || 0))
    const pageStart = target * pageHeight
    const pageEnd = pageStart + pageHeight
    const headerHeight = Math.max(0, Number(settings.headerHeight) || 0)
    const footerHeight = Math.max(0, Number(settings.footerHeight) || 0)
    const keepTemplateIds = new Set<string>()

    if (target === 0) {
      template.value.elements.forEach(element => {
        if (
          isHeaderElement(element, headerHeight, pageHeight) ||
          isFooterElement(element, footerHeight, pageHeight)
        ) {
          keepTemplateIds.add(element.id)
        }
      })
    }

    template.value.elements = template.value.elements.filter(element => {
      if (keepTemplateIds.has(element.id)) return true
      if (element.y >= pageStart && element.y < pageEnd) return false
      if (element.y >= pageEnd) element.y = round(element.y - pageHeight)
      return true
    })

    shiftPageOverridesForRemove(target)
    settings.pageCount -= 1
    pruneGroupFrames()
    ensureSelectionValid()
    commitHistory()
  }

  function clearElements() {
    template.value.elements = []
    template.value.groups = {}
    clearSelection()
    commitHistory()
  }

  /** 自动分页仅作用于运行时快照，不修改模板结构和元素绑定 */
  function autoPaginate() {
    if (template.value.elements.length === 0) {
      ElMessage.warning('画布为空，暂无可分页的内容')
      return
    }
    autoPaginateEnabled.value = !autoPaginateEnabled.value
    showDynamicLayout.value = autoPaginateEnabled.value
    if (!autoPaginateEnabled.value) {
      ElMessage.info('已关闭运行时自动分页，模板内容未发生变化')
      return
    }
    const compiled = compileReport(template.value, resolvedSampleData.value, {
      autoPaginate: true,
      fallbackToSample: true
    })
    const warnings = compiled.diagnostics.filter(issue => issue.level === 'warning')
    if (compiled.addedPages > 0) {
      ElMessage.success(`已启用运行时自动分页，共 ${compiled.pageCount} 页，新增 ${compiled.addedPages} 页`)
    } else {
      ElMessage.info(`已启用运行时自动分页，共 ${compiled.pageCount} 页`)
    }
    warnings.slice(0, 2).forEach(issue => ElMessage.warning(issue.message))
  }

  function setDictionary(next: FieldDictionary) {
    dictionary.value = normalizeDictionary(next)
    dirty.value = true
    saveNow(true)
    ElMessage.success(`已载入 ${dictionary.value.fields.length} 个字段`)
  }

  function setSampleData(next: Record<string, any>) {
    dictionary.value.sampleData = { ...next }
    dirty.value = true
  }

  function saveCustomVariables(next: CustomVariable[]) {
    const rawKeys = next.map(variable => String(variable.key || '').trim()).filter(Boolean)
    const duplicate = rawKeys.find((key, index) => rawKeys.findIndex(item => item.toLowerCase() === key.toLowerCase()) !== index)
    if (duplicate) {
      ElMessage.error(`变量名「${duplicate}」重复，请修改后再保存`)
      return false
    }
    const normalized = normalizeCustomVariables(next)
    const fieldKeys = new Set(dictionary.value.fields.map(field => field.key.toLowerCase()))
    const conflict = normalized.find(variable => fieldKeys.has(variable.key.toLowerCase()))
    if (conflict) {
      ElMessage.error(`变量名「${conflict.key}」与字段字典中的字段冲突`)
      return false
    }
    template.value.variables = normalized
    commitHistory()
    ElMessage.success(`已保存 ${normalized.length} 个全局变量`)
    return true
  }

  function buildPreview() {
    const result = renderTemplateHtml(template.value, dictionary.value.sampleData, {
      autoPaginate: autoPaginateEnabled.value
    })
    previewHtml.value = result.html
    previewDiagnostics.value = result.diagnostics
    previewPageCount.value = result.pageCount || template.value.settings.pageCount
    previewVisible.value = true
  }

  function saveNow(silent = false) {
    const ok = saveDraft(template.value, dictionary.value)
    if (ok) {
      lastSavedAt.value = new Date().toISOString()
      dirty.value = false
      if (!silent) ElMessage.success('模板已保存到本地')
    } else if (!silent) {
      ElMessage.error('保存失败，可能是本地存储空间不足')
    }
  }

  function scheduleAutoSave() {
    if (autoSaveTimer) window.clearTimeout(autoSaveTimer)
    autoSaveTimer = window.setTimeout(() => saveNow(true), 800)
  }

  function exportJson() {
    exportTemplateJson(template.value, dictionary.value)
  }

  function exportHtml() {
    if (template.value.elements.length === 0) {
      ElMessage.warning('画布为空，暂无可导出的内容')
      return
    }
    exportTemplateHtml(template.value, dictionary.value, {
      autoPaginate: autoPaginateEnabled.value
    })
  }

  async function exportWord() {
    if (template.value.elements.length === 0) {
      ElMessage.warning('画布为空，暂无可导出的内容')
      return
    }
    if (exportingWord.value) return
    exportingWord.value = true
    try {
      const { exportTemplateWord } = await import('./core/wordExporter')
      const result = await exportTemplateWord(template.value, dictionary.value, {
        autoPaginate: autoPaginateEnabled.value
      })
      if (result.diagnostics.length > 0) {
        const detail = result.diagnostics.slice(0, 3).join('；')
        ElMessage.warning(`Word 已导出，有 ${result.diagnostics.length} 条提示：${detail}`)
      } else {
        ElMessage.success('Word 已导出')
      }
    } catch (error: any) {
      ElMessage.error(`Word 导出失败：${error?.message || error}`)
    } finally {
      exportingWord.value = false
    }
  }

  function loadTemplate(raw: any) {
    const source = raw?.template ?? raw
    template.value = normalizeTemplate(source)
    if (raw?.dictionary) dictionary.value = normalizeDictionary(raw.dictionary)
    resetRuntimeLayout()
    clearSelection()
    resetHistory()
    dirty.value = true
    saveNow(true)
    ElMessage.success('模板已导入')
  }

  function importDictionary(raw: any) {
    setDictionary(normalizeDictionary(raw))
  }

  function zoomIn() {
    zoom.value = Math.min(MAX_ZOOM, round(zoom.value + 0.1))
  }

  function zoomOut() {
    zoom.value = Math.max(MIN_ZOOM, round(zoom.value - 0.1))
  }

  function zoomReset() {
    const base = Math.max(0.1, zoomBase.value)
    zoom.value = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, round(1 / base)))
  }

  /** 适应宽度：把当前适配比例作为 100% 基准 */
  function setFitScale(scale: number) {
    zoomBase.value = Math.max(0.1, scale)
    zoom.value = 1
  }

  /** 回到真实 100%，清除适应比例 */
  function resetZoom() {
    zoomBase.value = 1
    zoom.value = 1
  }

  function clearLocalDraft() {
    autoSaveEnabled = false
    clearDraft()
    template.value = createDefaultTemplate()
    dictionary.value = { fields: [], sampleData: {} }
    resetRuntimeLayout()
    clearSelection()
    resetHistory()
    dirty.value = false
    lastSavedAt.value = ''
    if (autoSaveTimer) {
      window.clearTimeout(autoSaveTimer)
      autoSaveTimer = undefined
    }
    window.setTimeout(() => {
      autoSaveEnabled = true
    }, 0)
    ElMessage.success('本地草稿已清除')
  }

  watch(
    [template, dictionary],
    () => {
      if (!autoSaveEnabled) return
      dirty.value = true
      scheduleAutoSave()
    },
    { deep: true }
  )

  return {
    template,
    dictionary,
    customComponents,
    selectedId,
    selectedIds,
    activeGroupId,
    panelView,
    settingsPageIndex,
    selectedElement,
    selectedElements,
    zoom,
    zoomBase,
    effectiveZoom,
    showGrid,
    showElementOutlines,
    showDynamicLayout,
    layoutPreviewTemplate,
    dirty,
    lastSavedAt,
    previewVisible,
    previewHtml,
    previewDiagnostics,
    previewPageCount,
    exportingWord,
    autoPaginateEnabled,
    history,
    historyIndex,
    pageSpec,
    canvasHeight,
    issues,
    fieldMap,
    availableFields,
    availableFieldTree,
    resolvedSampleData,
    saveCustomVariables,
    init,
    resetTemplate,
    loadExample,
    selectElement,
    selectElements,
    selectGroup,
    setPrimarySelected,
    groupSelected,
    ungroupSelected,
    removeGroup,
    layoutGroup,
    layoutGroupGrid,
    resizeGroup,
    resizeGroupFrame,
    ensureSelectionValid,
    setPanelView,
    openGlobalSettings,
    openPageSettings,
    showOverview,
    addElement,
    insertPageBreak,
    addFieldElement,
    saveSelectionAsCustomComponent,
    addCustomComponent,
    removeCustomComponent,
    removeElement,
    duplicateElement,
    updateElement,
    moveElement,
    moveGroup,
    resizeElement,
    applyZoneConstraint,
    nudgeSelected,
    updateSettings,
    normalizePageNumberPositions: clampPageNumberElements,
    updateMargin,
    setDefaultTextStyle,
    updatePageOverride,
    clearPageHeaderFooterOverride,
    setPageHeaderFooterLinked,
    prunePageOverrides,
    setFitScale,
    addPage,
    removePage,
    insertPageBefore,
    insertPageAfter,
    removePageAt,
    clearElements,
    autoPaginate,
    setDictionary,
    setSampleData,
    buildPreview,
    saveNow,
    commitHistory,
    undo,
    redo,
    exportJson,
    exportHtml,
    exportWord,
    loadTemplate,
    importDictionary,
    zoomIn,
    zoomOut,
    zoomReset,
    resetZoom,
    clearLocalDraft
  }
})
