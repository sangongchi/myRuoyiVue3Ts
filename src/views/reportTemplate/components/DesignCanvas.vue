<template>
  <div class="canvas-panel" :class="{ 'layout-preview': store.showDynamicLayout }">
    <div class="canvas-toolbar">
      <span class="toolbar-title">画布</span>
      <el-select v-model="store.template.settings.paper" size="small" class="paper-select" @change="onPaperChange">
        <el-option label="A3" value="A3" />
        <el-option label="A4" value="A4" />
        <el-option label="A5" value="A5" />
      </el-select>
      <el-radio-group v-model="store.template.settings.orientation" size="small" @change="onPaperChange">
        <el-radio-button value="portrait">纵向</el-radio-button>
        <el-radio-button value="landscape">横向</el-radio-button>
      </el-radio-group>
      <el-divider direction="vertical" />
      <el-input-number
        v-model="store.template.settings.pageCount"
        :min="1"
        :max="50"
        size="small"
        class="page-count-input"
        @change="onPageCountChange"
      />
      <div class="spacer"></div>

      <el-button size="small" :icon="Setting" @click="store.openGlobalSettings()">页面设置</el-button>
      <el-popover v-model:visible="validationPopoverVisible" placement="bottom-end" :width="260" trigger="click">
        <template #reference>
          <span class="validation-trigger">
            <el-badge
              :value="store.issues.length"
              :hidden="store.issues.length === 0"
              type="warning"
              class="toolbar-badge"
            >
              <el-button size="small" :icon="Warning">校验</el-button>
            </el-badge>
          </span>
        </template>
        <div class="validation-summary-list">
          <div v-if="validationSummary.length === 0" class="validation-summary-empty">未发现问题</div>
          <div
            v-for="item in validationSummary"
            :key="item.pageIndex"
            class="validation-summary-item"
            @click="jumpToPage(item.pageIndex)"
          >
            <span class="summary-page">第 {{ item.pageIndex + 1 }} 页</span>
            <span class="summary-count">
              <span v-if="item.errors" class="summary-error">{{ item.errors }} 个错误</span>
              <span v-if="item.warnings" class="summary-warning">{{ item.warnings }} 个警告</span>
            </span>
          </div>
        </div>
      </el-popover>
      <el-button size="small" @click="globalVariableDialogVisible = true">变量配置</el-button>
      <el-checkbox class="!mr-0" v-model="store.showDynamicLayout" size="small">流式</el-checkbox>
      <el-checkbox class="!mr-0" v-model="store.showGrid" size="small">网格</el-checkbox>
      <el-checkbox v-model="store.showElementOutlines" size="small" title="显示元素外框，便于拖拽对齐">
        元素框线
      </el-checkbox>
      <el-button
        v-if="store.selectedIds.length > 1 && !store.activeGroupId"
        size="small"
        type="primary"
        plain
        @click="store.groupSelected()"
      >
        组合
      </el-button>
      <el-button-group>
        <el-button size="small" @click="onZoomOut">-</el-button>
        <el-button size="small" title="点击切换到实际大小 100%" @click="onZoomActual">
          {{ Math.round(store.effectiveZoom * 100) }}%
        </el-button>
        <el-button size="small" @click="onZoomIn">+</el-button>
      </el-button-group>
      <el-button size="small" :icon="FullScreen" title="适应页宽（最小 80%）" @click="onFit">适应</el-button>
    </div>

    <div
      ref="scrollRef"
      class="canvas-scroll"
      @dragover.prevent="onDragOver"
      @drop="onDrop"
      @pointerdown="onBlankPointerDown"
    >
      <div class="scale-box" :style="scaleBoxStyle">
        <div ref="pagesRef" class="canvas-pages" :style="pagesStyle">
          <div
            v-for="pageIndex in pageList"
            :key="'page-' + pageIndex"
            class="page-shell"
            :data-page-index="pageIndex"
            :style="{ width: pageWidth + 'mm', paddingTop: PAGE_CAPTION_MM + 'mm' }"
          >
            <button
              type="button"
              class="page-caption"
              :style="{ height: PAGE_CAPTION_MM + 'mm' }"
              :title="`打开第 ${pageIndex + 1} 页页面设置`"
              @click.stop="store.openPageSettings(pageIndex)"
            >
              <el-icon class="page-caption-icon"><Setting /></el-icon>
              <span>第 {{ pageIndex + 1 }} 页</span>
              <span v-if="displayTemplate.settings.cover && pageIndex === 0" class="page-caption-tag">封面</span>
              <span
                v-if="displayTemplate.settings.backCover && pageIndex === displayTemplate.settings.pageCount - 1"
                class="page-caption-tag"
              >
                封尾
              </span>
            </button>
            <div
              :ref="el => setPageRef(el, pageIndex)"
              class="canvas-page"
              :class="{ 'show-grid': store.showGrid, 'show-element-outlines': store.showElementOutlines }"
              :style="pageStyle"
            >
              <!-- 每页页眉/页脚区域 -->
              <div class="zone header-zone" :style="{ top: 0, height: pageHeaderHeight(pageIndex) + 'mm' }"></div>
              <div
                class="zone footer-zone"
                :style="{
                  top: pageHeight - pageFooterHeight(pageIndex) + 'mm',
                  height: pageFooterHeight(pageIndex) + 'mm'
                }"
              ></div>
              <div
                class="margin-guide"
                :style="{
                  left: marginLeft + 'mm',
                  right: marginRight + 'mm',
                  top: marginTop + 'mm',
                  bottom: marginBottom + 'mm'
                }"
              ></div>

              <!-- 页眉/页脚线：第一页可拖动调整 -->
              <div
                class="zone-line header-line"
                :class="{ 'is-static': pageIndex !== 0 }"
                :style="{ top: pageHeaderHeight(pageIndex) + 'mm' }"
                @pointerdown.stop.prevent="onZoneLineDown(pageIndex, 'header', $event)"
              >
                <span v-if="pageIndex === 0">页眉 {{ pageHeaderHeight(pageIndex) }}mm</span>
              </div>
              <div
                class="zone-line footer-line"
                :class="{ 'is-static': pageIndex !== 0 }"
                :style="{ top: pageHeight - pageFooterHeight(pageIndex) + 'mm' }"
                @pointerdown.stop.prevent="onZoneLineDown(pageIndex, 'footer', $event)"
              >
                <span v-if="pageIndex === 0">页脚 {{ pageFooterHeight(pageIndex) }}mm</span>
              </div>

              <!-- 当前页元素 -->
              <div
                v-for="groupBox in groupBoxesForPage(pageIndex)"
                :key="'group-' + groupBox.groupId"
                class="group-box"
                :class="{
                  active: store.activeGroupId === groupBox.groupId,
                  visible: isGroupVisible(groupBox.groupId)
                }"
                :style="{
                  left: groupBox.x + 'mm',
                  top: groupBox.y + 'mm',
                  width: groupBox.width + 'mm',
                  height: groupBox.height + 'mm'
                }"
                @pointerdown.stop="onGroupPointerDown(groupBox.groupId, pageIndex, $event)"
              >
                <template v-if="store.activeGroupId === groupBox.groupId">
                  <span
                    v-for="handle in HANDLES"
                    :key="'group-handle-' + handle"
                    class="handle"
                    :class="'handle-' + handle"
                    @pointerdown.stop.prevent="startGroupResize(handle, groupBox.groupId, $event)"
                  ></span>
                </template>
              </div>

              <ElementBox
                v-for="el in elementsOfPage(pageIndex)"
                :key="el.id"
                :element="el"
                :sample-data="store.resolvedSampleData"
                :total-pages="displayTemplate.settings.pageCount"
                :current-page="pageIndex + 1"
                :offset-y="elementOffsetY(el, pageIndex)"
                :clip-style="groupClipStyle(el)"
                :class="{ 'is-selected': el.id === store.selectedId, 'is-locked': el.locked, 'is-hidden': el.hidden }"
                @pointerdown.stop="onElementPointerDown(el, pageIndex, $event)"
              />

              <!-- 选中框与缩放手柄 -->
              <div
                v-for="item in selectionElementsOnPage(pageIndex)"
                :key="'selection-' + item.id"
                class="selection"
                :style="selectionStyleFor(item, pageIndex)"
              >
                <template v-if="item.id === store.selectedId">
                  <span
                    v-for="handle in HANDLES"
                    :key="handle"
                    class="handle"
                    :class="'handle-' + handle"
                    @pointerdown.stop.prevent="startResize(handle, $event)"
                  ></span>
                </template>
              </div>

              <!-- 对齐辅助线 -->
              <template v-if="selectedPageIndex === pageIndex">
                <div
                  v-for="(x, index) in guides.v"
                  :key="'guide-v-' + index"
                  class="guide guide-v"
                  :style="{ left: x + 'mm' }"
                ></div>
                <div
                  v-for="(y, index) in guides.h"
                  :key="'guide-h-' + index"
                  class="guide guide-h"
                  :style="{ top: guideTop(y, pageIndex) + 'mm' }"
                ></div>
              </template>
            </div>

            <div class="page-actions" :style="{ top: PAGE_CAPTION_MM + 8 + 'mm' }">
              <el-tooltip :content="`第 ${pageIndex + 1} 页校验`" placement="right">
                <el-badge
                  :value="pageIssues(pageIndex).length"
                  :hidden="pageIssues(pageIndex).length === 0"
                  type="warning"
                  class="page-badge"
                >
                  <el-button
                    circle
                    size="small"
                    :type="pageIssues(pageIndex).length > 0 ? 'warning' : 'default'"
                    plain
                    :icon="Warning"
                    @click.stop="openValidation(pageIndex)"
                  />
                </el-badge>
              </el-tooltip>
              <el-tooltip content="页面设置" placement="right">
                <el-button circle size="small" :icon="Setting" @click.stop="store.openPageSettings(pageIndex)" />
              </el-tooltip>
              <el-tooltip content="在前面插入一页" placement="right">
                <el-button circle size="small" :icon="ArrowUp" @click.stop="store.insertPageBefore(pageIndex)" />
              </el-tooltip>
              <el-tooltip content="在后面插入一页" placement="right">
                <el-button circle size="small" :icon="ArrowDown" @click.stop="store.insertPageAfter(pageIndex)" />
              </el-tooltip>
              <el-tooltip content="删除本页" placement="right">
                <el-button
                  circle
                  size="small"
                  type="danger"
                  plain
                  :icon="Delete"
                  :disabled="store.template.settings.pageCount <= 1"
                  @click.stop="store.removePageAt(pageIndex)"
                />
              </el-tooltip>
            </div>
          </div>
          <div v-if="marquee" class="marquee" :style="marqueeStyle"></div>
        </div>
      </div>
    </div>

    <ValidationDialog
      v-model="validationVisible"
      :title="validationTitle"
      :issues="validationIssues"
      @select="handleValidationSelect"
    />
    <VariableConfigDialog v-model="globalVariableDialogVisible" />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowDown, ArrowUp, Delete, FullScreen, Setting, Warning } from '@element-plus/icons-vue'
import type { GroupResizeOrigin, TemplateElement, ValidationIssue } from '../core/types'
import { ELEMENT_PRESETS } from '../core/constants'
import { isElementFullyInsideGroupFrame } from '../core/group'
import { round } from '../core/factory'
import { getPageFooterHeight, getPageHeaderHeight, getPageOverride } from '../core/pageLayout'
import { useReportTemplateStore } from '../store'
import ElementBox from './ElementBox.vue'
import ValidationDialog from './ValidationDialog.vue'
import VariableConfigDialog from './VariableConfigDialog.vue'

const store = useReportTemplateStore()

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const SNAP_THRESHOLD = 1.5
const PAGE_GAP_MM = 12
const PAGE_CAPTION_MM = 7

const scrollRef = ref<HTMLElement | null>(null)
const pagesRef = ref<HTMLElement | null>(null)
const pageRefs = ref<HTMLElement[]>([])
const guides = ref<{ v: number[]; h: number[] }>({ v: [], h: [] })
const selectedPageAnchor = ref(0)
const marquee = ref<{ startX: number; startY: number; currentX: number; currentY: number } | null>(null)

const pageSpec = computed(() => store.pageSpec)
const pageWidth = computed(() => pageSpec.value.width)
const pageHeight = computed(() => pageSpec.value.height)
const displayTemplate = computed(() => store.layoutPreviewTemplate)
const effectiveZoom = computed(() => store.effectiveZoom)
const validationPopoverVisible = ref(false)
const marginTop = computed(() => Math.max(0, Number(store.template.settings.margin.top) || 0))
const marginRight = computed(() => Math.max(0, Number(store.template.settings.margin.right) || 0))
const marginBottom = computed(() => Math.max(0, Number(store.template.settings.margin.bottom) || 0))
const marginLeft = computed(() => Math.max(0, Number(store.template.settings.margin.left) || 0))
const pageList = computed(() => Array.from({ length: displayTemplate.value.settings.pageCount }, (_, index) => index))
const totalHeight = computed(
  () =>
    (pageHeight.value + PAGE_CAPTION_MM) * displayTemplate.value.settings.pageCount +
    PAGE_GAP_MM * Math.max(0, displayTemplate.value.settings.pageCount - 1)
)

function pageHeaderHeight(pageIndex: number): number {
  return getPageHeaderHeight(displayTemplate.value.settings, pageIndex)
}

function pageFooterHeight(pageIndex: number): number {
  return getPageFooterHeight(displayTemplate.value.settings, pageIndex)
}

const validationVisible = ref(false)
const validationTitle = ref('模板校验')
const globalVariableDialogVisible = ref(false)
const validationIssues = ref<ValidationIssue[]>([])

function pageIssues(pageIndex: number): ValidationIssue[] {
  return store.issues.filter(issue => {
    if (!issue.elementId) return pageIndex === 0
    const element = store.template.elements.find(el => el.id === issue.elementId)
    if (!element) return pageIndex === 0
    return Math.floor(element.y / pageHeight.value) === pageIndex
  })
}

const validationSummary = computed(() =>
  pageList.value
    .map(pageIndex => {
      const issues = pageIssues(pageIndex)
      return {
        pageIndex,
        errors: issues.filter(issue => issue.level === 'error').length,
        warnings: issues.filter(issue => issue.level === 'warning').length
      }
    })
    .filter(item => item.errors > 0 || item.warnings > 0)
)

function scrollToPage(pageIndex: number) {
  nextTick(() => {
    const shell = document.querySelector<HTMLElement>(`.page-shell[data-page-index="${pageIndex}"]`)
    shell?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
}

function jumpToPage(pageIndex: number) {
  validationPopoverVisible.value = false
  scrollToPage(pageIndex)
}

function openValidation(pageIndex: number) {
  if (pageIndex < 0) {
    validationTitle.value = '模板校验'
    validationIssues.value = store.issues
  } else {
    validationTitle.value = `第 ${pageIndex + 1} 页校验`
    validationIssues.value = pageIssues(pageIndex)
  }
  validationVisible.value = true
}

function handleValidationSelect(issue: ValidationIssue) {
  if (!issue.elementId) return
  const element = store.template.elements.find(el => el.id === issue.elementId)
  if (!element) return
  store.selectElement(element.id)
  scrollToPage(pageIndexOf(element))
}

const scaleBoxStyle = computed(() => ({
  width: `calc(${round(pageWidth.value * effectiveZoom.value)}mm + 56px)`,
  height: `${round(totalHeight.value * effectiveZoom.value)}mm`
}))

const pagesStyle = computed(() => ({
  width: `${pageWidth.value}mm`,
  transform: `scale(${effectiveZoom.value})`,
  transformOrigin: 'top left'
}))

const pageStyle = computed(() => ({
  width: `${pageWidth.value}mm`,
  height: `${pageHeight.value}mm`,
  backgroundColor: displayTemplate.value.settings.backgroundColor || '#ffffff'
}))

const selectedPageIndex = computed(() => {
  const el = store.selectedElement
  if (!el) return 0
  if (el.type === 'pageNumber') {
    return Math.max(0, Math.min(store.template.settings.pageCount - 1, selectedPageAnchor.value))
  }
  return pageIndexOf(el)
})

const marqueeStyle = computed(() => {
  const box = marquee.value
  if (!box) return {}
  const from = visualPageY(Math.min(box.startY, box.currentY))
  const to = visualPageY(Math.max(box.startY, box.currentY))
  return {
    left: `${Math.min(box.startX, box.currentX)}mm`,
    top: `${from}mm`,
    width: `${Math.abs(box.currentX - box.startX)}mm`,
    height: `${Math.max(0, to - from)}mm`
  }
})

/** 设计坐标按页面 caption 带换算到画布可视坐标 */
function visualPageY(y: number): number {
  const index = Math.max(
    0,
    Math.min(store.template.settings.pageCount - 1, Math.floor(y / pageHeight.value))
  )
  return y + (index + 1) * PAGE_CAPTION_MM
}

function marqueeElementIds(box: { startX: number; startY: number; currentX: number; currentY: number }): string[] {
  const left = Math.min(box.startX, box.currentX)
  const right = Math.max(box.startX, box.currentX)
  const top = Math.min(box.startY, box.currentY)
  const bottom = Math.max(box.startY, box.currentY)
  return store.template.elements
    .filter(
      element =>
        !element.hidden &&
        element.x < right &&
        element.x + element.width > left &&
        element.y < bottom &&
        element.y + element.height > top
    )
    .map(element => element.id)
}

function selectionElementsOnPage(pageIndex: number): TemplateElement[] {
  if (store.activeGroupId) return []
  return store.selectedElements.filter(element => {
    if (element.type === 'pageNumber') {
      return element.id === store.selectedId && selectedPageIndex.value === pageIndex
    }
    return pageIndexOf(element) === pageIndex
  })
}

function groupClipStyle(element: TemplateElement): Record<string, string> {
  if (!element.groupId) return {}
  const frame = displayTemplate.value.groups[element.groupId]
  if (!frame || element.width <= 0 || element.height <= 0) return {}
  return isElementFullyInsideGroupFrame(element, frame) ? {} : { visibility: 'hidden' }
}

function selectionStyleFor(element: TemplateElement, pageIndex: number) {
  return {
    left: `${element.x}mm`,
    top: `${element.type === 'pageNumber' ? element.y : element.y - pageIndex * pageHeight.value}mm`,
    width: `${element.width}mm`,
    height: `${element.height}mm`
  }
}

function pageIndexOf(element: TemplateElement): number {
  return Math.max(0, Math.min(displayTemplate.value.settings.pageCount - 1, Math.floor(element.y / pageHeight.value)))
}

function elementsOfPage(pageIndex: number): TemplateElement[] {
  const elements = displayTemplate.value.elements.filter(
    element => element.type !== 'pageNumber' && pageIndexOf(element) === pageIndex
  )
  elements.push(...displayTemplate.value.elements.filter(element => element.type === 'pageNumber'))
  return elements
}

function elementOffsetY(element: TemplateElement, pageIndex: number): number {
  return element.type === 'pageNumber' ? 0 : pageIndex * pageHeight.value
}

interface GroupBox {
  groupId: string
  x: number
  y: number
  width: number
  height: number
}

function isGroupVisible(groupId: string): boolean {
  if (store.showElementOutlines || store.activeGroupId === groupId) return true
  return store.selectedIds.some(
    id => store.template.elements.find(element => element.id === id)?.groupId === groupId
  )
}

function groupBoxesForPage(pageIndex: number): GroupBox[] {
  const pageStart = pageIndex * pageHeight.value
  const pageEnd = pageStart + pageHeight.value
  return Object.entries(displayTemplate.value.groups).flatMap(([groupId, frame]) => {
    const top = Math.max(frame.y, pageStart)
    const bottom = Math.min(frame.y + frame.height, pageEnd)
    if (bottom <= top) return []
    return [
      {
        groupId,
        x: frame.x,
        y: top - pageStart,
        width: frame.width,
        height: bottom - top
      }
    ]
  })
}

function guideTop(y: number, pageIndex: number): number {
  return store.selectedElement?.type === 'pageNumber' ? y : y - pageIndex * pageHeight.value
}

function setPageRef(el: any, index: number) {
  if (el) pageRefs.value[index] = el as HTMLElement
}

watch(
  () => store.template.settings.pageCount,
  (count, previous) => {
    pageRefs.value = pageRefs.value.slice(0, count)
    if (autoFit.value) nextTick(fitToWidth)
    if (previous !== undefined && count < previous) {
      const page = pageHeight.value
      store.prunePageOverrides(count)
      const before = store.template.elements.length
      store.template.elements = store.template.elements.filter(element => element.y < count * page)
      if (before !== store.template.elements.length) {
        ElMessage.warning('已删除超出页数的元素')
      }
      store.ensureSelectionValid()
    }
  }
)

const MM_TO_PX = 96 / 25.4
const CANVAS_PADDING = 48
const SCROLLBAR_SPACE = 18
const PAGE_ACTION_SPACE = 56
const MIN_FIT_SCALE = 0.8
const autoFit = ref(false)
let resizeObserver: ResizeObserver | null = null

function fitToWidth() {
  const el = scrollRef.value
  if (!el) return
  const available = el.clientWidth - CANVAS_PADDING - SCROLLBAR_SPACE - PAGE_ACTION_SPACE
  const pageWidthPx = pageWidth.value * MM_TO_PX
  if (available <= 0 || pageWidthPx <= 0) return
  const fitScale = Math.max(MIN_FIT_SCALE, Math.min(3, available / pageWidthPx))
  store.setFitScale(fitScale)
}

function onFit() {
  autoFit.value = true
  nextTick(fitToWidth)
}

function onZoomIn() {
  autoFit.value = false
  store.zoomIn()
}

function onZoomOut() {
  autoFit.value = false
  store.zoomOut()
}

function onZoomActual() {
  autoFit.value = false
  store.zoomReset()
}

function getPxPerMm(): number {
  const first = pageRefs.value.find(Boolean)
  const rect = first?.getBoundingClientRect()
  if (!rect) return 96 / 25.4
  return rect.width / pageWidth.value
}

function getPoint(event: PointerEvent | DragEvent) {
  const pxPerMm = getPxPerMm()
  const refs = pageRefs.value.filter(Boolean)
  if (refs.length === 0) return { x: 0, y: 0 }

  let fallback = refs[0]
  for (let index = 0; index < refs.length; index += 1) {
    const rect = refs[index].getBoundingClientRect()
    if (event.clientY >= rect.top && event.clientY <= rect.bottom) {
      return {
        x: (event.clientX - rect.left) / pxPerMm,
        y: index * pageHeight.value + (event.clientY - rect.top) / pxPerMm
      }
    }
    if (event.clientY < rect.top) {
      return {
        x: (event.clientX - rect.left) / pxPerMm,
        y: index * pageHeight.value
      }
    }
    fallback = refs[index]
  }

  const rect = fallback.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left) / pxPerMm,
    y: (refs.length - 1) * pageHeight.value + (rect.bottom - rect.top) / pxPerMm
  }
}

function onPaperChange() {
  store.normalizePageNumberPositions()
  store.commitHistory()
  if (autoFit.value) nextTick(fitToWidth)
  ElMessage.info('纸张变更后请检查元素是否超出画布')
}

function onPageCountChange(value: number | undefined) {
  const count = Math.max(1, Math.min(50, Math.round(Number(value) || 1)))
  store.template.settings.pageCount = count
  store.commitHistory()
}

function onDragOver(event: DragEvent) {
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

function onDrop(event: DragEvent) {
  event.preventDefault()
  const raw = event.dataTransfer?.getData('text/plain') || ''
  if (!raw) return
  const [kind, value] = raw.split(':')
  const point = getPoint(event)
  const width = pageWidth.value
  const height = store.canvasHeight

  if (kind === 'field' && value) {
    const x = Math.max(0, Math.min(width - 40, point.x - 20))
    const y = Math.max(0, Math.min(height - 8, point.y - 4))
    store.addFieldElement(value, round(x), round(y))
    return
  }

  if (kind === 'custom' && value) {
    const component = store.customComponents.find(item => item.id === value)
    if (!component) return
    const x = Math.max(0, Math.min(width - component.width, point.x - component.width / 2))
    const y = Math.max(0, Math.min(height - component.height, point.y - component.height / 2))
    store.addCustomComponent(component.id, round(x), round(y))
    return
  }

  if (kind === 'element' && value) {
    const preset = ELEMENT_PRESETS.find(item => item.type === value)
    if (!preset) return
    if (preset.type === 'pageBreak') {
      store.insertPageBreak(round(point.y))
      return
    }
    const x = Math.max(0, Math.min(width - preset.width, point.x - preset.width / 2))
    const y = Math.max(0, Math.min(height - preset.height, point.y - preset.height / 2))
    store.addElement(preset.type, round(x), round(y))
  }
}

function onBlankPointerDown(event: PointerEvent) {
  const target = event.target as HTMLElement
  const blank =
    target.classList.contains('canvas-page') ||
    target.classList.contains('canvas-pages') ||
    target.classList.contains('scale-box')
  if (!blank) return

  if ((event.ctrlKey || event.metaKey) && event.button === 0) {
    event.preventDefault()
    const point = getPoint(event)
    marquee.value = { startX: point.x, startY: point.y, currentX: point.x, currentY: point.y }
    store.selectElement(null)
    interaction = {
      mode: 'marquee',
      startX: point.x,
      startY: point.y,
      currentX: point.x,
      currentY: point.y
    }
    bindWindowEvents()
    return
  }

  store.selectElement(null)
}

type Interaction =
  | {
      mode: 'move'
      id: string
      startX: number
      startY: number
      origX: number
      origY: number
      items: Array<{ id: string; x: number; y: number }>
      pxPerMm: number
    }
  | {
      mode: 'resize'
      id: string
      handle: string
      startX: number
      startY: number
      origX: number
      origY: number
      origW: number
      origH: number
      pxPerMm: number
    }
  | {
      mode: 'zone'
      kind: 'header' | 'footer'
      startY: number
      orig: number
      pxPerMm: number
    }
  | {
      mode: 'groupMove'
      groupId: string
      startX: number
      startY: number
      origX: number
      origY: number
      pxPerMm: number
    }
  | {
      mode: 'groupResize'
      groupId: string
      handle: string
      startX: number
      startY: number
      origX: number
      origY: number
      origW: number
      origH: number
      origin: GroupResizeOrigin
      pxPerMm: number
    }
  | {
      mode: 'marquee'
      startX: number
      startY: number
      currentX: number
      currentY: number
    }

let interaction: Interaction | null = null

function onElementPointerDown(el: TemplateElement, pageIndex: number, event: PointerEvent) {
  if (event.button !== 0) return
  const additive = event.ctrlKey || event.metaKey
  const wasSelected = store.selectedIds.includes(el.id)
  if (additive) {
    store.selectElement(el.id, true)
    if (!store.selectedIds.includes(el.id)) return
  } else if (el.groupId) {
    store.selectElement(el.id)
  } else if (!wasSelected) {
    store.selectElement(el.id)
  } else {
    store.setPrimarySelected(el.id)
  }
  selectedPageAnchor.value = pageIndex
  if (el.locked) return
  const items = (store.selectedIds.includes(el.id) ? store.selectedIds : [el.id])
    .map(id => store.template.elements.find(item => item.id === id))
    .filter((item): item is TemplateElement => item !== undefined && !item.locked)
    .map(item => ({ id: item.id, x: item.x, y: item.y }))
  if (items.length === 0) return
  interaction = {
    mode: 'move',
    id: el.id,
    startX: event.clientX,
    startY: event.clientY,
    origX: el.x,
    origY: el.y,
    items,
    pxPerMm: getPxPerMm()
  }
  bindWindowEvents()
}

function onGroupPointerDown(groupId: string, pageIndex: number, event: PointerEvent) {
  if (event.button !== 0) return
  store.selectGroup(groupId)
  selectedPageAnchor.value = pageIndex
  const frame = store.template.groups[groupId]
  if (!frame) return
  const movable = store.template.elements.some(
    element => element.groupId === groupId && !element.locked
  )
  if (!movable) return
  interaction = {
    mode: 'groupMove',
    groupId,
    startX: event.clientX,
    startY: event.clientY,
    origX: frame.x,
    origY: frame.y,
    pxPerMm: getPxPerMm()
  }
  bindWindowEvents()
}

function startGroupResize(handle: string, groupId: string, event: PointerEvent) {
  const frame = store.template.groups[groupId]
  if (!frame) return
  store.selectGroup(groupId)
  interaction = {
    mode: 'groupResize',
    groupId,
    handle,
    startX: event.clientX,
    startY: event.clientY,
    origX: frame.x,
    origY: frame.y,
    origW: frame.width,
    origH: frame.height,
    origin: {
      frame: { ...frame }
    },
    pxPerMm: getPxPerMm()
  }
  bindWindowEvents()
}

function startResize(handle: string, event: PointerEvent) {
  const el = store.selectedElement
  if (!el) return
  interaction = {
    mode: 'resize',
    id: el.id,
    handle,
    startX: event.clientX,
    startY: event.clientY,
    origX: el.x,
    origY: el.y,
    origW: el.width,
    origH: el.height,
    pxPerMm: getPxPerMm()
  }
  bindWindowEvents()
}

function onZoneLineDown(pageIndex: number, kind: 'header' | 'footer', event: PointerEvent) {
  if (pageIndex !== 0) return
  startZoneResize(kind, event)
}

function setPageZoneHeight(pageIndex: number, kind: 'header' | 'footer', value: number) {
  const field = kind === 'header' ? 'headerHeight' : 'footerHeight'
  const override = getPageOverride(store.template.settings, pageIndex)
  if (override && override[field] !== undefined) {
    store.updatePageOverride(pageIndex, { [field]: value }, false)
  } else {
    store.updateSettings({ [field]: value }, false)
  }
}

function startZoneResize(kind: 'header' | 'footer', event: PointerEvent) {
  interaction = {
    mode: 'zone',
    kind,
    startY: event.clientY,
    orig: kind === 'header' ? pageHeaderHeight(0) : pageFooterHeight(0),
    pxPerMm: getPxPerMm()
  }
  bindWindowEvents()
}

function bindWindowEvents() {
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerup', onWindowPointerUp)
}

function unbindWindowEvents() {
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
}

function onWindowPointerMove(event: PointerEvent) {
  if (!interaction) return

  if (interaction.mode === 'marquee') {
    const point = getPoint(event)
    interaction.currentX = point.x
    interaction.currentY = point.y
    marquee.value = {
      startX: interaction.startX,
      startY: interaction.startY,
      currentX: point.x,
      currentY: point.y
    }
    store.selectElements(marqueeElementIds(interaction))
    return
  }

  if (interaction.mode === 'groupMove') {
    const dx = (event.clientX - interaction.startX) / interaction.pxPerMm
    const dy = (event.clientY - interaction.startY) / interaction.pxPerMm
    store.moveGroup(interaction.groupId, round(interaction.origX + dx), round(interaction.origY + dy))
    return
  }

  if (interaction.mode === 'groupResize') {
    const dx = (event.clientX - interaction.startX) / interaction.pxPerMm
    const dy = (event.clientY - interaction.startY) / interaction.pxPerMm
    let x = interaction.origX
    let y = interaction.origY
    let width = interaction.origW
    let height = interaction.origH

    if (interaction.handle.includes('e')) width = interaction.origW + dx
    if (interaction.handle.includes('s')) height = interaction.origH + dy
    if (interaction.handle.includes('w')) {
      width = interaction.origW - dx
      x = interaction.origX + dx
    }
    if (interaction.handle.includes('n')) {
      height = interaction.origH - dy
      y = interaction.origY + dy
    }
    if (width < 5) {
      if (interaction.handle.includes('w')) x = interaction.origX + interaction.origW - 5
      width = 5
    }
    if (height < 5) {
      if (interaction.handle.includes('n')) y = interaction.origY + interaction.origH - 5
      height = 5
    }
    store.resizeGroupFrame(
      interaction.groupId,
      round(x),
      round(y),
      round(width),
      round(height),
      interaction.origin,
      interaction.handle
    )
    return
  }

  if (interaction.mode === 'move') {
    const dx = (event.clientX - interaction.startX) / interaction.pxPerMm
    const dy = (event.clientY - interaction.startY) / interaction.pxPerMm
    const target = store.template.elements.find(item => item.id === interaction.id)
    if (!target) return
    const snapped = snapPosition(target, round(interaction.origX + dx), round(interaction.origY + dy))
    const adjustedDx = snapped.x - interaction.origX
    const adjustedDy = snapped.y - interaction.origY
    interaction.items.forEach(item => {
      store.moveElement(item.id, round(item.x + adjustedDx), round(item.y + adjustedDy))
    })
    guides.value = snapped.guides
    return
  }

  if (interaction.mode === 'resize') {
    const dx = (event.clientX - interaction.startX) / interaction.pxPerMm
    const dy = (event.clientY - interaction.startY) / interaction.pxPerMm
    let x = interaction.origX
    let y = interaction.origY
    let width = interaction.origW
    let height = interaction.origH

    if (interaction.handle.includes('e')) width = interaction.origW + dx
    if (interaction.handle.includes('s')) height = interaction.origH + dy
    if (interaction.handle.includes('w')) {
      width = interaction.origW - dx
      x = interaction.origX + dx
    }
    if (interaction.handle.includes('n')) {
      height = interaction.origH - dy
      y = interaction.origY + dy
    }

    const target = store.template.elements.find(item => item.id === interaction.id)
    if (
      event.shiftKey &&
      target &&
      (target.type === 'image' || target.type === 'imageList') &&
      interaction.origW > 0 &&
      interaction.origH > 0
    ) {
      const ratio = interaction.origW / interaction.origH
      const horizontalHandle = interaction.handle.includes('e') || interaction.handle.includes('w')
      const verticalHandle = interaction.handle.includes('n') || interaction.handle.includes('s')
      if (horizontalHandle && verticalHandle) {
        if (Math.abs(dx) >= Math.abs(dy)) {
          height = width / ratio
        } else {
          width = height * ratio
        }
        if (interaction.handle.includes('w')) x = interaction.origX + interaction.origW - width
        if (interaction.handle.includes('n')) y = interaction.origY + interaction.origH - height
      } else if (horizontalHandle) {
        height = width / ratio
        y = interaction.origY + (interaction.origH - height) / 2
      } else if (verticalHandle) {
        width = height * ratio
        x = interaction.origX + (interaction.origW - width) / 2
      }
    }

    if (width < 3) {
      if (interaction.handle.includes('w')) x = interaction.origX + interaction.origW - 3
      width = 3
    }
    if (height < 1) {
      if (interaction.handle.includes('n')) y = interaction.origY + interaction.origH - 1
      height = 1
    }

    store.resizeElement(interaction.id, round(x), round(y), round(width), round(height))
    return
  }

  if (interaction.mode === 'zone') {
    const delta = (event.clientY - interaction.startY) / interaction.pxPerMm
    const page = pageHeight.value
    const next =
      interaction.kind === 'header'
        ? Math.max(0, Math.min(page / 2, interaction.orig + delta))
        : Math.max(0, Math.min(page / 2, interaction.orig - delta))
    setPageZoneHeight(0, interaction.kind, round(next))
  }
}

function onWindowPointerUp() {
  if (interaction) {
    if (interaction.mode !== 'marquee') store.commitHistory()
    interaction = null
  }
  marquee.value = null
  guides.value = { v: [], h: [] }
  unbindWindowEvents()
}

function snapPosition(el: TemplateElement, x: number, y: number) {
  const settings = store.template.settings
  const width = pageWidth.value
  const height = pageHeight.value
  const canvasHeight = store.canvasHeight

  const vTargets: number[] = [0, width / 2, width, settings.margin.left, width - settings.margin.right]
  const hTargets: number[] = [0, canvasHeight / 2, canvasHeight]

  for (let index = 1; index < settings.pageCount; index += 1) {
    hTargets.push(index * height)
  }
  for (let index = 0; index < settings.pageCount; index += 1) {
    const header = getPageHeaderHeight(settings, index)
    const footer = getPageFooterHeight(settings, index)
    if (header > 0) hTargets.push(index * height + header)
    if (footer > 0) hTargets.push((index + 1) * height - footer)
  }

  store.template.elements.forEach(other => {
    if (other.id === el.id || other.hidden || store.selectedIds.includes(other.id)) return
    vTargets.push(other.x, other.x + other.width / 2, other.x + other.width)
    hTargets.push(other.y, other.y + other.height / 2, other.y + other.height)
  })

  const vLines = [x, x + el.width / 2, x + el.width]
  const hLines = [y, y + el.height / 2, y + el.height]

  let bestV = { diff: Number.POSITIVE_INFINITY, guide: 0 }
  let bestH = { diff: Number.POSITIVE_INFINITY, guide: 0 }

  vLines.forEach(line => {
    vTargets.forEach(target => {
      const diff = target - line
      if (Math.abs(diff) <= SNAP_THRESHOLD && Math.abs(diff) < Math.abs(bestV.diff)) {
        bestV = { diff, guide: target }
      }
    })
  })

  hLines.forEach(line => {
    hTargets.forEach(target => {
      const diff = target - line
      if (Math.abs(diff) <= SNAP_THRESHOLD && Math.abs(diff) < Math.abs(bestH.diff)) {
        bestH = { diff, guide: target }
      }
    })
  })

  const guideV = Number.isFinite(bestV.diff) ? [bestV.guide] : []
  const guideH = Number.isFinite(bestH.diff) ? [bestH.guide] : []

  return {
    x: round(x + (Number.isFinite(bestV.diff) ? bestV.diff : 0)),
    y: round(y + (Number.isFinite(bestH.diff) ? bestH.diff : 0)),
    guides: { v: guideV, h: guideH }
  }
}

onMounted(() => {
  store.resetZoom()
  nextTick(() => {
    if (scrollRef.value && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (autoFit.value) fitToWidth()
      })
      resizeObserver.observe(scrollRef.value)
    }
  })
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  unbindWindowEvents()
})

defineOptions({ name: 'ReportTemplateDesignCanvas' })
</script>

<style scoped lang="scss">
.canvas-panel {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  background: #eef0f4;
  overflow: hidden;

  .canvas-toolbar {
    height: 44px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 14px;
    background: #fff;
    border-bottom: 1px solid #e4e7ed;
    font-size: 13px;
    color: #606266;
    white-space: nowrap;
    overflow-x: auto;

    > * {
      flex-shrink: 0;
    }

    .toolbar-title {
      font-weight: 600;
      color: #303133;
    }

    .paper-select {
      width: 80px;
    }

    .page-count-input {
      width: 86px;
    }

    .spacer {
      flex: 1;
    }

    .toolbar-badge {
      :deep(.el-badge__content) {
        transform: translateY(-50%) translateX(100%) scale(0.85);
      }
    }

    .validation-trigger {
      display: inline-flex;
      align-items: center;
    }
  }

  .canvas-scroll {
    flex: 1;
    overflow: auto;
    padding: 24px;
  }

  .scale-box {
    position: relative;
    flex-shrink: 0;
    margin: 0 auto;
  }

  .canvas-pages {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    flex-direction: column;
    gap: 12mm;

    .marquee {
      position: absolute;
      z-index: 10000;
      border: 1px solid #409eff;
      background: rgba(64, 158, 255, 0.1);
      pointer-events: none;
    }

    .page-shell {
      position: relative;
      flex-shrink: 0;

      &:hover .page-actions {
        opacity: 1;
      }

      .page-caption {
        position: absolute;
        left: 0;
        top: 0;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        max-width: 100%;
        padding: 0 6px;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: #909399;
        font-size: 11px;
        line-height: 1;
        white-space: nowrap;
        cursor: pointer;
        transition: color 0.15s, background-color 0.15s;

        &:hover {
          color: #409eff;
          background: rgba(64, 158, 255, 0.08);
        }

        .page-caption-icon {
          font-size: 12px;
        }

        .page-caption-tag {
          padding: 0 4px;
          border-radius: 3px;
          background: #f4f4f5;
          color: #909399;
          font-size: 10px;
        }
      }

      .page-actions {
        position: absolute;
        left: calc(100% + 6px);
        top: 8mm;
        display: flex;
        flex-direction: column;
        gap: 6px;
        z-index: 30;
        opacity: 0.6;
        transition: opacity 0.15s;

        :deep(.el-button) {
          margin-left: 0;
        }

        :deep(.el-button.is-circle) {
          width: 24px;
          height: 24px;
        }

        :deep(.el-badge) {
          display: inline-flex;
          line-height: 0;
        }

        :deep(.el-badge__content) {
          transform: translateY(-50%) translateX(100%) scale(0.82);
        }
      }
    }

    .canvas-page {
      position: relative;
      flex-shrink: 0;
      background-color: #fff;
      overflow: hidden;
      user-select: none;

      &.show-grid {
        background-image:
          linear-gradient(to right, rgba(64, 158, 255, 0.12) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(64, 158, 255, 0.12) 1px, transparent 1px);
        background-size: 5mm 5mm;
      }

      &.show-element-outlines :deep(.element-box) {
        outline: 1px dashed rgba(64, 158, 255, 0.46);
        outline-offset: 0;
      }

      .margin-guide {
        position: absolute;
        border: 1px dashed rgba(64, 158, 255, 0.4);
        pointer-events: none;
        z-index: 0;
        box-sizing: border-box;
      }

      .zone {
        position: absolute;
        left: 0;
        right: 0;
        pointer-events: none;
        z-index: 0;

        &.header-zone {
          background: rgba(64, 158, 255, 0.05);
          border-bottom: 1px dashed rgba(64, 158, 255, 0.35);
        }

        &.footer-zone {
          background: rgba(230, 162, 60, 0.06);
          border-top: 1px dashed rgba(230, 162, 60, 0.35);
        }
      }

      .zone-line {
        position: absolute;
        left: 0;
        right: 0;
        height: 6px;
        margin-top: -3px;
        cursor: ns-resize;
        z-index: 20;
        background: transparent;

        &.is-static {
          cursor: default;
        }

        &::before {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          top: 2px;
          border-top: 1px solid rgba(64, 158, 255, 0.6);
        }

        &.footer-line {
          &::before {
            border-top-color: rgba(230, 162, 60, 0.7);
          }

          span {
            color: #e6a23c;
          }
        }

        span {
          position: absolute;
          left: 2mm;
          top: -14px;
          font-size: 10px;
          color: #409eff;
          background: #fff;
          padding: 0 4px;
          white-space: nowrap;
        }
      }

      .element-box {
        &.is-hidden {
          opacity: 0.25;
        }

        &.is-locked {
          cursor: not-allowed;
        }
      }

      .group-box {
        position: absolute;
        z-index: 0;
        box-sizing: border-box;
        border: 1px dashed rgba(64, 158, 255, 0.5);
        opacity: 0;
        pointer-events: auto;
        cursor: move;
        transition: opacity 0.15s;

        &.active,
        &.visible {
          opacity: 1;
        }
      }

      .selection {
        position: absolute;
        border: 1px solid #409eff;
        pointer-events: none;
        z-index: 9999;
        box-sizing: border-box;
      }

      .handle {
        position: absolute;
        width: 8px;
        height: 8px;
        margin: -4px 0 0 -4px;
        background: #fff;
        border: 1px solid #409eff;
        border-radius: 2px;
        pointer-events: auto;

        &.handle-nw {
          left: 0;
          top: 0;
          cursor: nwse-resize;
        }

        &.handle-n {
          left: 50%;
          top: 0;
          cursor: ns-resize;
        }

        &.handle-ne {
          left: 100%;
          top: 0;
          cursor: nesw-resize;
        }

        &.handle-e {
          left: 100%;
          top: 50%;
          cursor: ew-resize;
        }

        &.handle-se {
          left: 100%;
          top: 100%;
          cursor: nwse-resize;
        }

        &.handle-s {
          left: 50%;
          top: 100%;
          cursor: ns-resize;
        }

        &.handle-sw {
          left: 0;
          top: 100%;
          cursor: nesw-resize;
        }

        &.handle-w {
          left: 0;
          top: 50%;
          cursor: ew-resize;
        }
      }

      .guide {
        position: absolute;
        pointer-events: none;
        z-index: 9998;

        &.guide-v {
          top: 0;
          bottom: 0;
          width: 0;
          border-left: 1px dashed #f56c6c;
        }

        &.guide-h {
          left: 0;
          right: 0;
          height: 0;
          border-top: 1px dashed #f56c6c;
        }
      }
    }
  }
}

.validation-summary-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.validation-summary-empty {
  padding: 6px 4px;
  font-size: 12px;
  color: #909399;
}

.validation-summary-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 8px;
  border-radius: 5px;
  cursor: pointer;
  font-size: 12px;
  color: #606266;

  &:hover {
    background: #f5f7fa;
  }
}

.summary-page {
  font-weight: 600;
  color: #303133;
}

.summary-count {
  display: flex;
  align-items: center;
  gap: 6px;
}

.summary-error {
  color: #f56c6c;
}

.summary-warning {
  color: #e6a23c;
}

.canvas-panel.layout-preview {
  .canvas-page {
    pointer-events: none;
  }

  .selection,
  .group-box,
  .guide,
  .zone-line {
    display: none !important;
  }

  .page-caption::after {
    content: '数据布局预览';
    margin-left: 6px;
    padding: 0 5px;
    border-radius: 3px;
    color: #409eff;
    background: #ecf5ff;
    font-size: 10px;
  }
}
</style>
