import { defineStore } from 'pinia'
import { ref, watch, nextTick } from 'vue'
import type { ReportComponent, CompType, ToastItem, DataSourceConfig, DataContext, PageSettings } from './types'
import { makeComp, PALETTE, defaultPageSettings } from './utils'
import { fetchApiData, normalizeTableData, normalizeChartData, createDefaultDataSource } from './api'

export const useReportBuilderStore = defineStore('reportBuilder', () => {
  const components = ref<ReportComponent[]>([])
  const selectedId = ref<string | null>(null)
  const zoom = ref(1)
  const isDragging = ref(false)
  const previewVisible = ref(false)
  const previewHtml = ref('')
  const toasts = ref<ToastItem[]>([])
  const dataContext = ref<DataContext>({})
  const dataBindingVisible = ref(false)
  const pageSettings = ref<PageSettings>(defaultPageSettings())
  const pageSettingsVisible = ref(false)

  const tmpTableHeaders = ref('')
  const tmpTableRows = ref('')
  const tmpChartCats = ref('')
  const tmpChartVals = ref('')

  const selectedComp = ref<ReportComponent | null>(null)

  watch(selectedId, (id) => {
    if (!id) {
      selectedComp.value = null
      return
    }
    const comp = components.value.find((item) => item.id === id) || null
    selectedComp.value = comp
    if (comp && comp.type === 'table') {
      const props = comp.props as any
      tmpTableHeaders.value = (props.headers || []).join(',')
      tmpTableRows.value = (props.rows || []).map((row: string[]) => row.join(',')).join(';\n')
    }
    if (comp && comp.type === 'chart') {
      const props = comp.props as any
      tmpChartCats.value = props._cats || ''
      tmpChartVals.value = props._vals || ''
    }
  })

  const history = ref<string[]>([])
  const historyIdx = ref(-1)
  let restoring = false
  let historyTimer: ReturnType<typeof setTimeout> | null = null

  function serialize() {
    const snapshot = components.value.map((comp) => {
      const copy = JSON.parse(JSON.stringify(comp))
      if (copy.props?.dataSource) {
        delete copy.props.dataSource.loading
        delete copy.props.dataSource.error
        delete copy.props.dataSource.lastFetchAt
        if (copy.props.dataSource.type === 'api') {
          if (copy.type === 'table') {
            copy.props.headers = []
            copy.props.rows = []
          } else if (copy.type === 'chart') {
            copy.props._cats = ''
            copy.props._vals = ''
          }
        }
      }
      return copy
    })
    return JSON.stringify(snapshot)
  }

  function commitHistory() {
    if (restoring) return
    const state = serialize()
    if (historyIdx.value >= 0 && history.value[historyIdx.value] === state) return
    history.value = history.value.slice(0, historyIdx.value + 1)
    history.value.push(state)
    if (history.value.length > 60) history.value.shift()
    historyIdx.value = history.value.length - 1
  }

  function saveHistory() {
    if (historyTimer) {
      clearTimeout(historyTimer)
      historyTimer = null
    }
    commitHistory()
  }

  function scheduleHistory() {
    if (restoring) return
    if (historyTimer) clearTimeout(historyTimer)
    historyTimer = setTimeout(() => {
      historyTimer = null
      commitHistory()
    }, 350)
  }

  function restoreAt(index: number) {
    if (index < 0 || index >= history.value.length) return
    restoring = true
    historyIdx.value = index
    components.value = JSON.parse(history.value[index])
    selectedId.value = null
    nextTick(() => {
      restoring = false
    })
  }

  function undo() {
    if (historyIdx.value <= 0) return
    restoreAt(historyIdx.value - 1)
  }

  function redo() {
    if (historyIdx.value >= history.value.length - 1) return
    restoreAt(historyIdx.value + 1)
  }

  function toast(msg: string, type: ToastItem['type'] = 'i') {
    const id = Date.now() + Math.random()
    toasts.value.push({ id, message: msg, type })
    setTimeout(() => {
      toasts.value = toasts.value.filter((item) => item.id !== id)
    }, 3000)
  }

  function setDataContext(context: DataContext) {
    dataContext.value = context && typeof context === 'object' ? context : {}
    toast('数据绑定已更新', 's')
  }

  function setPageSettings(settings: PageSettings) {
    pageSettings.value = { ...settings }
    toast('页面设置已更新', 's')
  }

  function addComp(type: CompType) {
    const item = PALETTE.find((palette) => palette.type === type)
    if (!item) return
    const comp = makeComp(type)
    components.value.push(comp)
    selectedId.value = comp.id
    saveHistory()
    toast('已添加: ' + item.label, 's')
  }

  function selectComp(id: string) {
    selectedId.value = id
  }

  function deleteComp(id: string) {
    const index = components.value.findIndex((comp) => comp.id === id)
    if (index < 0) return
    components.value.splice(index, 1)
    if (selectedId.value === id) selectedId.value = null
    saveHistory()
  }

  function duplicateComp(id: string) {
    const source = components.value.find((comp) => comp.id === id)
    if (!source) return
    const clone: ReportComponent = JSON.parse(JSON.stringify(source))
    clone.id = 'c' + Date.now() + '_' + Math.random().toString(36).substring(2, 8)
    const index = components.value.findIndex((comp) => comp.id === id)
    components.value.splice(index + 1, 0, clone)
    selectedId.value = clone.id
    saveHistory()
    toast('已复制组件', 's')
  }

  function moveUp(index: number) {
    if (index <= 0) return
    const list = [...components.value]
    ;[list[index - 1], list[index]] = [list[index], list[index - 1]]
    components.value = list
    saveHistory()
  }

  function moveDown(index: number) {
    if (index >= components.value.length - 1) return
    const list = [...components.value]
    ;[list[index + 1], list[index]] = [list[index], list[index + 1]]
    components.value = list
    saveHistory()
  }

  function reorderComponents(oldIndex: number, newIndex: number) {
    const list = [...components.value]
    const item = list.splice(oldIndex, 1)[0]
    list.splice(newIndex, 0, item)
    components.value = list
    saveHistory()
  }

  function moveComponentBefore(dragId: string, beforeId: string | null) {
    if (dragId === beforeId) return
    const list = [...components.value]
    const from = list.findIndex((comp) => comp.id === dragId)
    if (from < 0) return
    const [item] = list.splice(from, 1)
    let to = beforeId ? list.findIndex((comp) => comp.id === beforeId) : list.length
    if (to < 0) to = list.length
    list.splice(to, 0, item)
    components.value = list
    saveHistory()
  }

  function clearAll() {
    if (components.value.length === 0) return
    components.value = []
    selectedId.value = null
    saveHistory()
    toast('画布已清空', 'i')
  }

  function zoomIn() {
    zoom.value = Math.min(2, zoom.value + 0.1)
  }

  function zoomOut() {
    zoom.value = Math.max(0.3, zoom.value - 0.1)
  }

  function zoomReset() {
    zoom.value = 1
  }

  function setDragging(value: boolean) {
    isDragging.value = value
  }

  function onTableHeadersInput(value: string) {
    tmpTableHeaders.value = value
    if (selectedComp.value) {
      ;(selectedComp.value.props as any).headers = value.split(',').map((item) => item.trim()).filter((item) => item.length > 0)
    }
  }

  function onTableRowsInput(value: string) {
    tmpTableRows.value = value
    if (selectedComp.value) {
      const columns = ((selectedComp.value.props as any).headers || []).length
      ;(selectedComp.value.props as any).rows = value
        .split(';')
        .map((line) => {
          if (!line.trim()) return []
          const cells = line.split(',').map((item) => item.trim())
          return columns > 0 ? cells.slice(0, columns) : cells
        })
        .filter((row) => row.length > 0)
    }
  }

  function onChartCatsInput(value: string) {
    tmpChartCats.value = value
    if (selectedComp.value) {
      ;(selectedComp.value.props as any)._cats = value
    }
  }

  function onChartValsInput(value: string) {
    tmpChartVals.value = value
    if (selectedComp.value) {
      ;(selectedComp.value.props as any)._vals = value
    }
  }

  async function fetchTableData(compId: string) {
    const comp = components.value.find((item) => item.id === compId)
    if (!comp || comp.type !== 'table') return

    const props = comp.props as any
    if (!props.dataSource) props.dataSource = createDefaultDataSource('api')
    const ds: DataSourceConfig = props.dataSource
    if (!ds.apiUrl) {
      toast('请先配置接口地址', 'e')
      return
    }

    ds.loading = true
    ds.error = ''
    try {
      const raw = await fetchApiData(ds)
      const { headers, rows } = normalizeTableData(raw)
      props.headers = headers
      props.rows = rows
      if (selectedId.value === compId) {
        tmpTableHeaders.value = headers.join(',')
        tmpTableRows.value = rows.map((row: string[]) => row.join(',')).join(';\n')
      }
      ds.lastFetchAt = Date.now()
      saveHistory()
      toast('表格数据已加载', 's')
    } catch (error: any) {
      ds.error = error?.message || '加载失败'
      toast('数据加载失败: ' + (error?.message || '未知错误'), 'e')
    } finally {
      ds.loading = false
    }
  }

  async function fetchChartData(compId: string) {
    const comp = components.value.find((item) => item.id === compId)
    if (!comp || comp.type !== 'chart') return

    const props = comp.props as any
    if (!props.dataSource) props.dataSource = createDefaultDataSource('api')
    const ds: DataSourceConfig = props.dataSource
    if (!ds.apiUrl) {
      toast('请先配置接口地址', 'e')
      return
    }

    ds.loading = true
    ds.error = ''
    try {
      const raw = await fetchApiData(ds)
      const { categories, values } = normalizeChartData(raw)
      props._cats = categories.join(',')
      props._vals = values.join(',')
      if (selectedId.value === compId) {
        tmpChartCats.value = props._cats
        tmpChartVals.value = props._vals
      }
      ds.lastFetchAt = Date.now()
      saveHistory()
      toast('图表数据已加载', 's')
    } catch (error: any) {
      ds.error = error?.message || '加载失败'
      toast('数据加载失败: ' + (error?.message || '未知错误'), 'e')
    } finally {
      ds.loading = false
    }
  }

  const refreshTimers = new Map<string, ReturnType<typeof setInterval>>()
  const refreshSignatures = new Map<string, string>()
  let autoRefreshRunning = false
  let refreshTimer: ReturnType<typeof setTimeout> | null = null

  function refreshSignature(comp: ReportComponent): string {
    const ds = (comp.props as any).dataSource || {}
    return [ds.apiUrl || '', ds.apiMethod || 'GET', JSON.stringify(ds.apiParams || {}), ds.apiDataPath || '', ds.refreshInterval || 0].join('|')
  }

  function syncAutoRefresh() {
    if (!autoRefreshRunning) return
    const alive = new Set<string>()

    for (const comp of components.value) {
      if (comp.type !== 'table' && comp.type !== 'chart') continue
      const ds = (comp.props as any).dataSource as DataSourceConfig | undefined
      if (!ds || ds.type !== 'api' || !ds.apiUrl || !ds.refreshInterval || ds.refreshInterval <= 0) continue

      alive.add(comp.id)
      const signature = refreshSignature(comp)
      if (refreshSignatures.get(comp.id) === signature && refreshTimers.has(comp.id)) continue

      const oldTimer = refreshTimers.get(comp.id)
      if (oldTimer) clearInterval(oldTimer)

      const timer = setInterval(() => {
        const target = components.value.find((item) => item.id === comp.id)
        if (!target) return
        const targetDs = (target.props as any).dataSource
        if (!targetDs || targetDs.loading) return
        if (target.type === 'table') {
          fetchTableData(comp.id)
        } else if (target.type === 'chart') {
          fetchChartData(comp.id)
        }
      }, ds.refreshInterval * 1000)

      refreshTimers.set(comp.id, timer)
      refreshSignatures.set(comp.id, signature)
    }

    for (const [id, timer] of refreshTimers) {
      if (!alive.has(id)) {
        clearInterval(timer)
        refreshTimers.delete(id)
        refreshSignatures.delete(id)
      }
    }
  }

  function startAutoRefresh() {
    autoRefreshRunning = true
    syncAutoRefresh()
  }

  function stopAutoRefresh() {
    autoRefreshRunning = false
    if (refreshTimer) {
      clearTimeout(refreshTimer)
      refreshTimer = null
    }
    for (const timer of refreshTimers.values()) clearInterval(timer)
    refreshTimers.clear()
    refreshSignatures.clear()
  }

  function initDemoData() {
    if (components.value.length > 0) return
    const heading = makeComp('heading')
    ;(heading.props as any).text = '2026年度项目分析报告'
    components.value.push(heading)
    const overview = makeComp('subheading')
    ;(overview.props as any).text = '一、项目概述'
    components.value.push(overview)
    const intro = makeComp('text')
    ;(intro.props as any).text = '本报告对2026年度公司各项目进行了全面分析，涵盖项目进度、资源分配、财务状况及风险评估等核心维度。数据截至2026年6月，所有指标均经过财务部门审核确认。'
    components.value.push(intro)
    components.value.push(makeComp('divider'))
    const dataHeading = makeComp('subheading')
    ;(dataHeading.props as any).text = '二、核心数据'
    components.value.push(dataHeading)
    components.value.push(makeComp('table'))
    const trendHeading = makeComp('subheading')
    ;(trendHeading.props as any).text = '三、趋势分析'
    components.value.push(trendHeading)
    components.value.push(makeComp('chart'))
    components.value.push(makeComp('divider'))
    const conclusion = makeComp('text')
    ;(conclusion.props as any).text = '综合以上分析，建议下一阶段重点关注项目B的交付风险，并适当增加研发资源投入。具体执行方案将在下次管理层会议中讨论确定。'
    components.value.push(conclusion)
    const spacer = makeComp('spacer')
    ;(spacer.props as any).height = 20
    components.value.push(spacer)
    const footer = makeComp('text')
    ;(footer.props as any).text = '报告生成时间：2026年6月12日  |  编制部门：战略分析部'
    ;(footer.style as any).fontSize = 12
    ;(footer.style as any).color = '#8e94a8'
    ;(footer.style as any).align = 'center'
    components.value.push(footer)

    selectedId.value = null
    saveHistory()
  }

  watch(
    components,
    () => {
      scheduleHistory()
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        refreshTimer = null
        syncAutoRefresh()
      }, 300)
    },
    { deep: true }
  )

  return {
    components,
    selectedId,
    selectedComp,
    zoom,
    isDragging,
    previewVisible,
    previewHtml,
    toasts,
    dataContext,
    dataBindingVisible,
    pageSettings,
    pageSettingsVisible,
    tmpTableHeaders,
    tmpTableRows,
    tmpChartCats,
    tmpChartVals,
    history,
    historyIdx,
    saveHistory,
    undo,
    redo,
    toast,
    setDataContext,
    setPageSettings,
    addComp,
    selectComp,
    deleteComp,
    duplicateComp,
    moveUp,
    moveDown,
    reorderComponents,
    moveComponentBefore,
    clearAll,
    zoomIn,
    zoomOut,
    zoomReset,
    setDragging,
    onTableHeadersInput,
    onTableRowsInput,
    onChartCatsInput,
    onChartValsInput,
    fetchTableData,
    fetchChartData,
    startAutoRefresh,
    stopAutoRefresh,
    initDemoData,
  }
})
