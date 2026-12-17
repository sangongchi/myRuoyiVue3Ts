<template>
  <div class="canvas-area">
    <div class="canvas-toolbar">
      <span style="font-weight: 500">画布</span>
      <span class="page-summary">{{ pageSummary }}</span>
      <button class="toolbar-btn" @click="store.pageSettingsVisible = true">页面设置</button>
      <div class="zoom-ctrl">
        <button @click="store.zoomOut()">-</button>
        <span class="zoom-val">{{ Math.round(store.zoom * 100) }}%</span>
        <button @click="store.zoomIn()">+</button>
        <button class="zoom-reset" @click="store.zoomReset()">重置</button>
      </div>
      <span style="font-size: 12px; margin-left: 8px">组件: {{ store.components.length }}</span>
    </div>

    <div class="canvas-scroll" @dragover.prevent @drop="onDrop">
      <div class="pages-stack" :style="{ transform: 'scale(' + store.zoom + ')', width: metrics.widthPx + 'px' }">
        <div
          v-for="(page, pageIndex) in pageLayout"
          :key="'page-' + pageIndex"
          class="canvas-page"
          :class="{ 'is-overflow': page.overflow, 'is-blank': page.blank }"
          :style="pageStyle(page)"
        >
          <div class="page-badge">第 {{ pageIndex + 1 }} 页 / {{ pageLayout.length }}</div>
          <div class="page-body" :style="pageBodyStyle" :data-page-index="pageIndex">
            <template v-for="row in page.rows" :key="row.id">
              <div
                v-if="row.marker === 'pagebreak'"
                class="page-marker"
                :class="{ sel: store.selectedId === row.items[0]?.comp.id }"
                @click.stop="row.items[0] && store.selectComp(row.items[0].comp.id)"
              >
                <span class="marker-line"></span>
                <span class="marker-label">分页符</span>
                <div class="marker-actions">
                  <button @click.stop="row.items[0] && store.moveUp(row.items[0].index)" :disabled="row.items[0]?.index === 0" title="上移">▲</button>
                  <button @click.stop="row.items[0] && store.moveDown(row.items[0].index)" title="下移">▼</button>
                  <button class="del" @click.stop="row.items[0] && store.deleteComp(row.items[0].comp.id)" title="删除">✕</button>
                </div>
              </div>

              <div
                v-else-if="row.marker === 'blank'"
                class="blank-marker"
                :class="{ sel: store.selectedId === row.items[0]?.comp.id }"
                @click.stop="row.items[0] && store.selectComp(row.items[0].comp.id)"
              >
                <div class="blank-title">空白页</div>
                <div class="blank-hint">导出时保留此空白页</div>
                <div class="marker-actions">
                  <button @click.stop="row.items[0] && store.moveUp(row.items[0].index)" :disabled="row.items[0]?.index === 0" title="上移">▲</button>
                  <button @click.stop="row.items[0] && store.moveDown(row.items[0].index)" title="下移">▼</button>
                  <button @click.stop="row.items[0] && store.duplicateComp(row.items[0].comp.id)" title="复制">⎘</button>
                  <button class="del" @click.stop="row.items[0] && store.deleteComp(row.items[0].comp.id)" title="删除">✕</button>
                </div>
              </div>

              <div v-else class="report-row" :data-row-id="row.id">
                <div
                  v-for="item in row.items"
                  :key="item.comp.id"
                  class="row-item"
                  :class="{ selected: store.selectedId === item.comp.id, 'is-fixed': !!componentFixedHeight(item.comp) }"
                  :style="rowItemStyle(item.comp)"
                  :data-comp-id="item.comp.id"
                >
                  <ReportBlock
                    :comp="item.comp"
                    :index="item.index"
                    :selected="store.selectedId === item.comp.id"
                    :data-context="store.dataContext"
                    @select="store.selectComp"
                    @delete="store.deleteComp"
                    @duplicate="store.duplicateComp"
                    @move-up="store.moveUp(item.index)"
                    @move-down="store.moveDown(item.index)"
                  />
                  <div class="resize-handle handle-e" title="拖动调整宽度" @pointerdown.stop.prevent="startResize($event, item.comp, 'e')"></div>
                  <div class="resize-handle handle-s" title="拖动调整高度" @pointerdown.stop.prevent="startResize($event, item.comp, 's')"></div>
                  <div class="resize-handle handle-se" title="调整宽高" @pointerdown.stop.prevent="startResize($event, item.comp, 'se')"></div>
                </div>
              </div>
            </template>

            <div v-if="page.rows.length === 0" class="page-empty">此页暂无内容</div>
          </div>
        </div>
      </div>

      <div ref="measureRef" class="measure-host" :style="{ width: metrics.contentWidthPx + 'px' }">
        <div v-for="row in measureRows" :key="'measure-' + row.id" class="measure-row" :data-measure-row="row.id">
          <div v-for="item in row.items" :key="item.comp.id" class="row-item" :style="rowItemStyle(item.comp)">
            <ReportBlock :comp="item.comp" :index="item.index" measure :data-context="store.dataContext" />
          </div>
        </div>
      </div>
    </div>

    <PageSettingsDialog />
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Sortable from 'sortablejs'
import * as echarts from 'echarts'
import type { CompType, PageRow, ReportComponent, ReportPage } from './types'
import { useReportBuilderStore } from './store'
import { buildPageRows, componentFixedHeight, componentWidth, getPageMetrics, renderTemplate } from './utils'
import ReportBlock from './ReportBlock.vue'
import PageSettingsDialog from './PageSettingsDialog.vue'

const store = useReportBuilderStore()
const measureRef = ref<HTMLElement | null>(null)
const measuredRowHeights = ref<Record<string, number>>({})

const metrics = computed(() => getPageMetrics(store.pageSettings))
const layoutRows = computed(() => buildPageRows(store.components))
const measureRows = computed(() => layoutRows.value.filter((row) => !row.marker))

function estimateHeight(comp: ReportComponent): number {
  const s = comp.style as any
  const p = comp.props as any
  switch (comp.type) {
    case 'heading':
      return 62
    case 'subheading':
      return 46
    case 'text':
      return 96
    case 'table':
      return 220
    case 'chart':
      return Number(s.chartHeight || 280) + 24
    case 'image':
      return 200
    case 'divider':
      return 25
    case 'spacer':
      return Number(p.height || 40)
    default:
      return 0
  }
}

function estimateRowHeight(row: PageRow): number {
  return Math.max(1, ...row.items.map((item) => componentFixedHeight(item.comp) ?? estimateHeight(item.comp)))
}

const pageLayout = computed<ReportPage[]>(() => {
  const contentHeight = metrics.value.contentHeightPx
  const pages: ReportPage[] = []
  let current: PageRow[] = []
  let used = 0

  const flush = () => {
    if (current.length > 0) {
      pages.push({ rows: current, blank: false, overflow: false })
      current = []
      used = 0
    }
  }

  for (const row of layoutRows.value) {
    if (row.marker === 'pagebreak') {
      const hasContent = current.some((item) => !item.marker)
      current.push(row)
      if (hasContent) flush()
      continue
    }
    if (row.marker === 'blank') {
      flush()
      pages.push({ rows: [row], blank: true, overflow: false })
      continue
    }

    const measured = measuredRowHeights.value[row.id]
    const height = measured && measured > 0 ? measured : estimateRowHeight(row)
    if (current.length > 0 && used + height > contentHeight - 6) flush()

    const overflow = height > contentHeight + 1 && current.length === 0
    current.push(row)
    used += height
    if (overflow) {
      pages.push({ rows: current, blank: false, overflow: true })
      current = []
      used = 0
    }
  }

  flush()
  while (pages.length > 1) {
    const lastPage = pages[pages.length - 1]
    if (lastPage.rows.length > 0 && lastPage.rows.every((row) => row.marker === 'pagebreak')) {
      const markerRows = lastPage.rows
      pages.pop()
      pages[pages.length - 1].rows.push(...markerRows)
    } else {
      break
    }
  }
  if (pages.length === 0) {
    pages.push({ rows: [], blank: false, overflow: false })
  }
  return pages
})

const pageSummary = computed(() => {
  const orientation = metrics.value.widthMm > metrics.value.heightMm ? '横向' : '纵向'
  return `${pageLayout.value.length} 页 · ${metrics.value.widthMm} × ${metrics.value.heightMm} mm · ${orientation}`
})

const pageBodyStyle = computed(() => ({
  paddingTop: metrics.value.marginTopPx + 'px',
  paddingRight: metrics.value.marginRightPx + 'px',
  paddingBottom: metrics.value.marginBottomPx + 'px',
  paddingLeft: metrics.value.marginLeftPx + 'px',
}))

function pageStyle(page: ReportPage): Record<string, string> {
  return {
    width: metrics.value.widthPx + 'px',
    minHeight: metrics.value.heightPx + 'px',
    height: page.overflow ? 'auto' : metrics.value.heightPx + 'px',
  }
}

function rowItemStyle(comp: ReportComponent): Record<string, string> {
  const style: Record<string, string> = {
    width: componentWidth(comp) + '%',
    flex: '0 0 auto',
  }
  const fixedHeight = componentFixedHeight(comp)
  if (fixedHeight) style.height = fixedHeight + 'px'
  return style
}

let measureTimer: ReturnType<typeof setTimeout> | null = null

async function measureComponents() {
  await nextTick()
  const host = measureRef.value
  if (!host) return

  const images = Array.from(host.querySelectorAll('img'))
  await Promise.race([
    Promise.all(
      images.map((image) => {
        if (image.complete) return Promise.resolve()
        return new Promise<void>((resolve) => {
          image.addEventListener('load', () => resolve(), { once: true })
          image.addEventListener('error', () => resolve(), { once: true })
        })
      })
    ),
    new Promise<void>((resolve) => setTimeout(resolve, 2000)),
  ])

  const heights: Record<string, number> = {}
  host.querySelectorAll<HTMLElement>('[data-measure-row]').forEach((element) => {
    const id = element.dataset.measureRow
    if (!id) return
    const style = window.getComputedStyle(element)
    const marginTop = parseFloat(style.marginTop) || 0
    const marginBottom = parseFloat(style.marginBottom) || 0
    heights[id] = Math.max(1, element.getBoundingClientRect().height + marginTop + marginBottom)
  })
  measuredRowHeights.value = heights
}

function scheduleMeasure() {
  if (measureTimer) clearTimeout(measureTimer)
  measureTimer = setTimeout(() => {
    measureTimer = null
    void measureComponents()
  }, 80)
}

watch(() => store.components, scheduleMeasure, { deep: true })
watch(store.pageSettings, scheduleMeasure, { deep: true })

// ── 拖拽调整尺寸 ──
function startResize(event: PointerEvent, comp: ReportComponent, direction: 'e' | 's' | 'se') {
  store.selectComp(comp.id)
  const element = (event.currentTarget as HTMLElement).closest('.row-item') as HTMLElement | null
  if (!element) return

  const startX = event.clientX
  const startY = event.clientY
  const startWidth = componentWidth(comp)
  const zoom = store.zoom || 1
  const startHeight = element.getBoundingClientRect().height / zoom
  const contentWidth = Math.max(1, metrics.value.contentWidthPx)

  const onMove = (moveEvent: PointerEvent) => {
    const deltaX = (moveEvent.clientX - startX) / zoom
    const deltaY = (moveEvent.clientY - startY) / zoom
    if (direction === 'e' || direction === 'se') {
      const nextWidth = Math.min(100, Math.max(10, startWidth + (deltaX / contentWidth) * 100))
      ;(comp.style as any).layoutWidth = Math.round(nextWidth)
    }
    if (direction === 's' || direction === 'se') {
      const nextHeight = Math.max(20, Math.round(startHeight + deltaY))
      ;(comp.style as any).layoutHeightMode = 'fixed'
      ;(comp.style as any).layoutHeight = nextHeight
    }
  }

  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    document.body.style.userSelect = ''
    store.saveHistory()
  }

  document.body.style.userSelect = 'none'
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
}

// ── 图表实例管理 ──
const chartInsts: Record<string, echarts.ECharts> = {}
let chartRenderTimer: ReturnType<typeof setTimeout> | null = null
let chartTask: Promise<void> = Promise.resolve()
let chartsDestroyed = false

function chartSignature(comp: ReportComponent): string {
  const props = comp.props as any
  const dataSource = props.dataSource
    ? {
        type: props.dataSource.type,
        apiUrl: props.dataSource.apiUrl,
        apiMethod: props.dataSource.apiMethod,
        apiParams: props.dataSource.apiParams,
        apiDataPath: props.dataSource.apiDataPath,
        refreshInterval: props.dataSource.refreshInterval,
      }
    : null
  return JSON.stringify({
    chartType: props.chartType,
    title: props.title,
    cats: props._cats,
    vals: props._vals,
    dataSource,
    style: comp.style,
  })
}

function allChartSignatures(): string {
  return store.components
    .filter((comp) => comp.type === 'chart')
    .map((comp) => comp.id + ':' + chartSignature(comp))
    .join('|')
}

function cleanupCharts() {
  const alive = new Set(store.components.filter((comp) => comp.type === 'chart').map((comp) => comp.id))
  for (const id of Object.keys(chartInsts)) {
    if (!alive.has(id)) {
      if (!chartInsts[id].isDisposed()) chartInsts[id].dispose()
      delete chartInsts[id]
    }
  }
}

async function doRenderChart(comp: ReportComponent, attempt = 0): Promise<void> {
  if (chartsDestroyed) return
  await nextTick()
  if (!store.components.some((item) => item.id === comp.id)) return
  const el = document.getElementById('chart-' + comp.id)
  if (!el) {
    if (attempt >= 5) return
    await new Promise((resolve) => setTimeout(resolve, 80))
    return doRenderChart(comp, attempt + 1)
  }
  try {
    const tracked = chartInsts[comp.id]
    if (tracked && !tracked.isDisposed()) tracked.dispose()
    delete chartInsts[comp.id]

    const existing = echarts.getInstanceByDom(el)
    if (existing && !existing.isDisposed()) existing.dispose()

    const chart = echarts.init(el)
    chartInsts[comp.id] = chart

    const p = comp.props as any
    const s = comp.style as any
    const chartType = p.chartType || 'bar'
    const title = renderTemplate(p.title || '', store.dataContext)
    const cats = renderTemplate(p._cats || '', store.dataContext)
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
    const vals = renderTemplate(p._vals || '', store.dataContext)
      .split(',')
      .map((item) => parseFloat(item.trim()))
      .filter((num) => !isNaN(num))

    const colors = ['#4f6ef7', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4']
    const showLegend = s.showLegend !== false
    const legendPos = s.legendPosition || 'top'

    const opt: any = {
      title: { text: title, left: 'center', textStyle: { fontSize: 13, fontWeight: 600 } },
      tooltip: { trigger: 'axis' },
      color: colors,
      grid: { left: '8%', right: '8%', bottom: '12%', top: showLegend ? '20%' : '14%' },
    }

    if (showLegend) {
      opt.legend = {}
      if (legendPos === 'bottom') opt.legend.bottom = 0
      else if (legendPos === 'left') {
        opt.legend.left = 0
        opt.legend.orient = 'vertical'
      } else if (legendPos === 'right') {
        opt.legend.right = 0
        opt.legend.orient = 'vertical'
      } else {
        opt.legend.top = 0
      }
    }

    if (chartType === 'pie') {
      opt.tooltip = { trigger: 'item' }
      opt.series = [
        {
          type: 'pie',
          radius: '50%',
          center: ['50%', '55%'],
          data: cats.map((category: string, index: number) => ({ name: category, value: vals[index] || 0 })),
          label: { formatter: '{b}: {d}%' },
        },
      ]
    } else {
      opt.xAxis = { type: 'category', data: cats, axisLabel: { fontSize: 11 } }
      opt.yAxis = { type: 'value', axisLabel: { fontSize: 11 } }
      opt.series = [
        {
          type: chartType,
          data: vals,
          smooth: chartType === 'line',
          barWidth: chartType === 'bar' ? '40%' : undefined,
          areaStyle: chartType === 'line' ? { opacity: 0.12 } : undefined,
          itemStyle: chartType === 'bar' ? { borderRadius: [4, 4, 0, 0] } : {},
        },
      ]
    }
    chart.setOption(opt, true)
  } catch (error) {
    console.error('Chart render error:', error)
  }
}

function renderChart(comp: ReportComponent, attempt = 0): Promise<void> {
  const task = () => doRenderChart(comp, attempt)
  chartTask = chartTask.then(task, task)
  return chartTask
}

async function renderAllCharts(): Promise<void> {
  cleanupCharts()
  for (const comp of store.components) {
    if (comp.type === 'chart') await renderChart(comp)
  }
}

function scheduleChartRender() {
  if (chartRenderTimer) clearTimeout(chartRenderTimer)
  chartRenderTimer = setTimeout(() => {
    chartRenderTimer = null
    void renderAllCharts()
  }, 180)
}

watch(allChartSignatures, scheduleChartRender)
watch(() => store.dataContext, scheduleChartRender, { deep: true })
watch(pageLayout, () => {
  nextTick(() => {
    initSortables()
    scheduleChartRender()
  })
})

// ── 排序 ──
let sortables: Sortable[] = []

function initSortables() {
  sortables.forEach((instance) => instance.destroy())
  sortables = []
  document.querySelectorAll<HTMLElement>('.page-body .report-row').forEach((element) => {
    sortables.push(
      new Sortable(element, {
        group: { name: 'report-pages', pull: true, put: true },
        animation: 180,
        draggable: '.row-item',
        handle: '.report-comp',
        filter: '.comp-actions, .resize-handle',
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        dragClass: 'sortable-drag',
        onEnd: (evt: any) => {
          const dragId = (evt.item as HTMLElement).dataset.compId
          if (!dragId) return
          let cursor = (evt.item as HTMLElement).nextElementSibling as HTMLElement | null
          while (cursor && !cursor.classList.contains('row-item')) {
            cursor = cursor.nextElementSibling as HTMLElement | null
          }
          let beforeId = cursor?.dataset.compId || null
          const targetPageIndex = Number((evt.to as HTMLElement).closest('.page-body')?.getAttribute('data-page-index') || 0)
          if (!beforeId) {
            const currentPageRows = pageLayout.value[targetPageIndex]?.rows || []
            const currentRowId = (evt.to as HTMLElement).dataset.rowId
            const currentRowIndex = currentPageRows.findIndex((row) => row.id === currentRowId)
            for (let rowIndex = currentRowIndex + 1; rowIndex < currentPageRows.length; rowIndex += 1) {
              const first = currentPageRows[rowIndex].items[0]
              if (first) {
                beforeId = first.comp.id
                break
              }
            }
          }
          if (!beforeId) {
            for (let nextPage = targetPageIndex + 1; nextPage < pageLayout.value.length; nextPage += 1) {
              const nextRow = pageLayout.value[nextPage].rows[0]
              const first = nextRow?.items[0]
              if (first) {
                beforeId = first.comp.id
                break
              }
            }
          }
          store.moveComponentBefore(dragId, beforeId)
        },
      })
    )
  })
}

function onDrop(evt: DragEvent) {
  evt.preventDefault()
  store.setDragging(false)
  const type = evt.dataTransfer?.getData('text/plain') as CompType
  if (!type) return
  store.addComp(type)
  nextTick(() => {
    initSortables()
    if (type === 'chart') {
      const last = store.components[store.components.length - 1]
      if (last) void renderChart(last)
    }
  })
}

function getChartImages(): Record<string, string> {
  const images: Record<string, string> = {}
  for (const comp of store.components) {
    if (comp.type === 'chart' && chartInsts[comp.id] && !chartInsts[comp.id].isDisposed()) {
      try {
        images[comp.id] = chartInsts[comp.id].getDataURL({ pixelRatio: 2, backgroundColor: '#fff' })
      } catch (error) {
        console.error(error)
      }
    }
  }
  return images
}

function getPages(): ReportPage[] {
  return pageLayout.value
}

defineExpose({ getChartImages, renderAllCharts, getPages, measureComponents })

onMounted(async () => {
  if (store.components.length === 0) store.initDemoData()
  await nextTick()
  initSortables()
  await measureComponents()
  await renderAllCharts()
})

onBeforeUnmount(() => {
  chartsDestroyed = true
  sortables.forEach((instance) => instance.destroy())
  sortables = []
  if (chartRenderTimer) {
    clearTimeout(chartRenderTimer)
    chartRenderTimer = null
  }
  if (measureTimer) {
    clearTimeout(measureTimer)
    measureTimer = null
  }
  Object.values(chartInsts).forEach((chart) => {
    if (!chart.isDisposed()) chart.dispose()
  })
  Object.keys(chartInsts).forEach((id) => delete chartInsts[id])
})
</script>

<style scoped>
.canvas-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: var(--bg-ter);
  overflow: hidden;
}
.canvas-toolbar {
  height: 42px;
  background: var(--bg-pri);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  padding: 0 16px;
  gap: 12px;
  font-size: 13px;
  color: var(--txt-sec);
  flex-shrink: 0;
}
.page-summary {
  font-size: 11px;
  color: var(--txt-ter);
}
.toolbar-btn {
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  background: var(--bg-pri);
  color: var(--txt-sec);
  font-size: 12px;
  cursor: pointer;
}
.toolbar-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.zoom-ctrl {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}
.zoom-ctrl button {
  width: 28px;
  height: 28px;
  border: 1px solid var(--border);
  background: var(--bg-pri);
  border-radius: var(--r-sm);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--txt-sec);
  font-size: 14px;
}
.zoom-ctrl button:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.zoom-reset {
  width: auto !important;
  padding: 0 6px !important;
  font-size: 11px !important;
}
.zoom-val {
  font-weight: 500;
  min-width: 38px;
  text-align: center;
  font-size: 12px;
}

.canvas-scroll {
  flex: 1;
  overflow: auto;
  padding: 28px 24px;
}
.pages-stack {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 26px;
  transform-origin: top center;
  margin: 0 auto;
}
.canvas-page {
  position: relative;
  background: var(--bg-pri);
  border-radius: 8px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.12);
  overflow: hidden;
  flex-shrink: 0;
}
.canvas-page.is-overflow {
  overflow: visible;
}
.canvas-page.is-blank {
  background: var(--bg-pri);
}
.page-badge {
  position: absolute;
  top: -20px;
  right: 0;
  font-size: 11px;
  color: var(--txt-ter);
  user-select: none;
}
.page-body {
  height: 100%;
  box-sizing: border-box;
  overflow: hidden;
}
.canvas-page.is-overflow .page-body {
  height: auto;
  overflow: visible;
}
.page-empty {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--txt-ter);
  font-size: 13px;
}

.report-row {
  display: flex;
  align-items: flex-start;
  width: 100%;
}
.row-item {
  position: relative;
  min-width: 0;
  flex: 0 0 auto;
}
.row-item.is-fixed {
  overflow: visible;
}
.row-item.is-fixed :deep(.report-comp) {
  height: 100%;
  overflow: hidden;
}
.row-item.is-fixed :deep(.comp-actions) {
  top: 0;
}
.resize-handle {
  position: absolute;
  z-index: 12;
  opacity: 0;
  transition: opacity 0.15s, background 0.15s;
  background: var(--accent);
  border: 1px solid var(--bg-pri);
  border-radius: 3px;
}
.row-item:hover .resize-handle,
.row-item.selected .resize-handle {
  opacity: 1;
}
.resize-handle:hover {
  background: var(--accent-hover, #3358e8);
}
.handle-e {
  top: 50%;
  right: 0;
  width: 7px;
  height: 28px;
  transform: translateY(-50%);
  cursor: ew-resize;
}
.handle-s {
  left: 50%;
  bottom: 0;
  width: 28px;
  height: 7px;
  transform: translateX(-50%);
  cursor: ns-resize;
}
.handle-se {
  right: 0;
  bottom: 0;
  width: 11px;
  height: 11px;
  cursor: nwse-resize;
}

.page-marker {
  position: absolute;
  left: 24px;
  right: 24px;
  bottom: 8px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  border: 1px dashed transparent;
  border-radius: var(--r-sm);
  background: var(--bg-pri);
  cursor: pointer;
  z-index: 4;
}
.page-marker.sel {
  border-color: var(--accent);
  background: var(--accent-lt);
}
.marker-line {
  flex: 1;
  height: 0;
  border-top: 1px dashed var(--accent);
}
.marker-label {
  font-size: 11px;
  color: var(--accent);
  white-space: nowrap;
}
.marker-actions {
  display: none;
  gap: 2px;
}
.page-marker:hover .marker-actions,
.page-marker.sel .marker-actions,
.blank-marker:hover .marker-actions,
.blank-marker.sel .marker-actions {
  display: flex;
}
.marker-actions button {
  width: 22px;
  height: 22px;
  border: none;
  background: transparent;
  border-radius: 4px;
  cursor: pointer;
  color: var(--txt-sec);
  font-size: 11px;
}
.marker-actions button:hover {
  background: var(--bg-ter);
  color: var(--txt-pri);
}
.marker-actions .del:hover {
  background: rgba(239, 68, 68, 0.1);
  color: var(--err);
}

.blank-marker {
  height: 100%;
  min-height: 320px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px dashed transparent;
  cursor: pointer;
  color: var(--txt-ter);
}
.blank-marker.sel {
  border-color: var(--accent);
  background: var(--accent-lt);
}
.blank-title {
  font-size: 14px;
  color: var(--txt-sec);
}
.blank-hint {
  font-size: 11px;
}

.measure-host {
  position: fixed;
  left: -10000px;
  top: 0;
  visibility: hidden;
  pointer-events: none;
  z-index: -1;
}
.measure-row {
  display: flex;
  align-items: flex-start;
  width: 100%;
}

:global(.sortable-ghost) {
  opacity: 0.35;
  border: 2px dashed var(--accent) !important;
  border-radius: var(--r-sm);
}
:global(.sortable-chosen) {
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.12);
}

@media print {
  .canvas-toolbar,
  .page-badge,
  .resize-handle {
    display: none !important;
  }
  .canvas-area {
    background: #fff;
  }
  .canvas-scroll {
    padding: 0;
  }
  .pages-stack {
    gap: 0;
  }
  .canvas-page {
    box-shadow: none;
    border-radius: 0;
  }
}
</style>
