<template>
  <div class="slice-preview">
    <!-- 工具栏 -->
    <div class="toolbar">
      <el-button size="small" @click="zoomIn">放大</el-button>
      <el-button size="small" @click="zoomOut">缩小</el-button>
      <el-button size="small" @click="resetView">复位</el-button>
      <el-button size="small" :type="annoMode === 'rect' ? 'primary' : ''" @click="toggleAnnoMode('rect')">
        框选标注
      </el-button>
      <el-button size="small" :type="annoMode === 'text' ? 'primary' : ''" @click="toggleAnnoMode('text')">
        文字标注
      </el-button>
      <el-button size="small" type="danger" @click="removeSelected">删除选中</el-button>
      <el-button size="small" @click="adjustVisible = !adjustVisible">图像调整</el-button>
      <el-button size="small" @click="settingVisible = !settingVisible">显示设置</el-button>
    </div>

    <!-- 标题 -->
    <div v-if="options.showTitle" class="slice-title">
      切片预览（{{ orginImg.width }} × {{ orginImg.height }}）
    </div>

    <!-- OpenSeadragon 容器 -->
    <div ref="osdRef" class="osd-container"></div>

    <!-- 网格 -->
    <div v-if="options.grid" class="grid-overlay"></div>

    <!-- 标尺 -->
    <canvas v-if="options.ruler" ref="rulerTopRef" class="ruler ruler-top"></canvas>
    <canvas v-if="options.ruler" ref="rulerLeftRef" class="ruler ruler-left"></canvas>

    <!-- 左下角缩放比例 -->
    <div class="zoom-info">{{ orginImg.zoom.toFixed(2) }}X（{{ zoomPercent }}%）</div>

    <!-- 比例尺 -->
    <canvas v-if="options.scaleBar" ref="scaleBarRef" class="scalebar-canvas" width="300" height="50"></canvas>

    <!-- 倍率条 -->
    <RatioBar v-if="options.ratioBar" v-model="orginImg.zoom" @zoomChange="zoomChange" @toOriginSize="toOriginSize" />

    <!-- 方向键 -->
    <div v-if="options.directionKeys" class="direction-keys">
      <el-button class="dk dk-up" :icon="ArrowUp" circle @click="panBy(0, -0.25)" />
      <el-button class="dk dk-left" :icon="ArrowLeft" circle @click="panBy(-0.25, 0)" />
      <el-button class="dk dk-right" :icon="ArrowRight" circle @click="panBy(0.25, 0)" />
      <el-button class="dk dk-down" :icon="ArrowDown" circle @click="panBy(0, 0.25)" />
    </div>

    <!-- 浏览轨迹 -->
    <canvas v-if="options.browseTrack" ref="trackCanvasRef" class="track-canvas" width="200" height="120"></canvas>

    <!-- 显示设置面板 -->
    <div v-if="settingVisible" class="setting-panel panel">
      <div class="panel-header">
        <span>显示设置</span>
        <span class="panel-close" @click="settingVisible = false">×</span>
      </div>
      <div class="panel-body">
        <div class="setting-item">
          <span>网格</span>
          <el-switch v-model="options.grid" />
        </div>
        <div class="setting-item">
          <span>标尺</span>
          <el-switch v-model="options.ruler" />
        </div>
        <div class="setting-item">
          <span>导航图</span>
          <el-switch v-model="options.navigator" />
        </div>
        <div class="setting-item">
          <span>比例尺</span>
          <el-switch v-model="options.scaleBar" />
        </div>
        <div class="setting-item">
          <span>倍率条</span>
          <el-switch v-model="options.ratioBar" />
        </div>
        <div class="setting-item">
          <span>方向键</span>
          <el-switch v-model="options.directionKeys" />
        </div>
        <div class="setting-item">
          <span>浏览轨迹</span>
          <el-switch v-model="options.browseTrack" />
        </div>
        <div class="setting-item">
          <span>显示标题</span>
          <el-switch v-model="options.showTitle" />
        </div>
        <div class="setting-item">
          <span>比例尺颜色</span>
          <el-color-picker v-model="options.scaleBarColor" size="small" />
        </div>
      </div>
    </div>

    <!-- 图像调整面板 -->
    <div v-if="adjustVisible" class="adjust-panel panel">
      <div class="panel-header">
        <span>图像调整</span>
        <span class="panel-close" @click="adjustVisible = false">×</span>
      </div>
      <div class="panel-body">
        <div class="adjust-item">
          <span class="adjust-label">伽马值</span>
          <el-slider v-model="adjust.gamma" :min="0.2" :max="3" :step="0.1" :show-tooltip="false" />
          <span class="adjust-value">{{ adjust.gamma.toFixed(1) }}</span>
        </div>
        <div class="adjust-item">
          <span class="adjust-label">明亮度</span>
          <el-slider v-model="adjust.brightness" :min="0" :max="200" :step="1" :show-tooltip="false" />
          <span class="adjust-value">{{ adjust.brightness }}%</span>
        </div>
        <div class="adjust-item">
          <span class="adjust-label">对比度</span>
          <el-slider v-model="adjust.contrast" :min="0" :max="200" :step="1" :show-tooltip="false" />
          <span class="adjust-value">{{ adjust.contrast }}%</span>
        </div>
        <div class="adjust-group">RGB</div>
        <div class="adjust-item">
          <span class="adjust-label">红 色</span>
          <el-slider v-model="adjust.red" :min="0" :max="200" :step="1" :show-tooltip="false" />
          <span class="adjust-value">{{ adjust.red }}%</span>
        </div>
        <div class="adjust-item">
          <span class="adjust-label">绿 色</span>
          <el-slider v-model="adjust.green" :min="0" :max="200" :step="1" :show-tooltip="false" />
          <span class="adjust-value">{{ adjust.green }}%</span>
        </div>
        <div class="adjust-item">
          <span class="adjust-label">蓝 色</span>
          <el-slider v-model="adjust.blue" :min="0" :max="200" :step="1" :show-tooltip="false" />
          <span class="adjust-value">{{ adjust.blue }}%</span>
        </div>
      </div>
      <div class="panel-footer">
        <el-button size="small" @click="resetAdjust">重置</el-button>
        <el-button size="small" @click="restoreAdjust">恢复</el-button>
        <el-button size="small" type="primary" @click="applyAdjust">应用</el-button>
      </div>
    </div>

    <!-- SVG 滤镜（伽马 / RGB / 亮度对比度） -->
    <svg class="svg-defs" aria-hidden="true">
      <defs>
        <filter id="sliceAdjustFilter" color-interpolation-filters="sRGB">
          <feComponentTransfer>
            <feFuncR type="gamma" :exponent="gammaExponent" />
            <feFuncG type="gamma" :exponent="gammaExponent" />
            <feFuncB type="gamma" :exponent="gammaExponent" />
          </feComponentTransfer>
          <feComponentTransfer>
            <feFuncR type="linear" :slope="adjust.red / 100" />
            <feFuncG type="linear" :slope="adjust.green / 100" />
            <feFuncB type="linear" :slope="adjust.blue / 100" />
          </feComponentTransfer>
          <feComponentTransfer>
            <feFuncR type="linear" :slope="contrastSlope" :intercept="bcIntercept" />
            <feFuncG type="linear" :slope="contrastSlope" :intercept="bcIntercept" />
            <feFuncB type="linear" :slope="contrastSlope" :intercept="bcIntercept" />
          </feComponentTransfer>
        </filter>
      </defs>
    </svg>
  </div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import OpenSeadragon from 'openseadragon'
import { initOSDFabricJS } from 'openseadragon-fabric'
import * as fabric from 'fabric'
import { throttle } from 'radash'
import NP from 'number-precision'
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight } from '@element-plus/icons-vue'
import RatioBar from './ratio-bar.vue'
import sliceData from './data.json'

const SINGLE_RULE_LEN = 30 // 比例尺单个刻度 px
const SCALE_STEP = 5 // 比例尺刻度数量

const osdRef = ref<HTMLElement | null>(null)
const scaleBarRef = ref<HTMLCanvasElement | null>(null)
const rulerTopRef = ref<HTMLCanvasElement | null>(null)
const rulerLeftRef = ref<HTMLCanvasElement | null>(null)
const trackCanvasRef = ref<HTMLCanvasElement | null>(null)

let viewer: any = null
let fabricOverlay: any = null

const orginImg = reactive({
  width: 0, // 图片像素宽度
  mppX: 0, // 每像素物理宽度 μm
  height: 0,
  mppY: 0,
  zoom: 1 // 当前缩放倍数
})
const containerInfo = reactive({ width: 1, height: 1 })
const homeZoom = ref(0) // 适配窗口时的 zoom，用于计算缩放百分比

// 显示设置
const options = reactive({
  grid: false,
  ruler: false,
  navigator: true,
  scaleBar: true,
  ratioBar: true,
  directionKeys: true,
  browseTrack: false,
  showTitle: false,
  scaleBarColor: '#000000'
})
const settingVisible = ref(false)

// 图像调整
const ADJUST_DEFAULT = { gamma: 1, brightness: 100, contrast: 100, red: 100, green: 100, blue: 100 }
const adjust = reactive({ ...ADJUST_DEFAULT })
let appliedAdjust = { ...ADJUST_DEFAULT }
const adjustVisible = ref(false)

// 标注
const annoMode = ref<null | 'rect' | 'text'>(null)

// 浏览轨迹
const trackPoints: { x: number; y: number }[] = []

// 1 屏幕 px 对应的物理长度（μm）
const umPerScreenPx = computed(() => {
  return NP.round(NP.times(NP.divide(orginImg.width, containerInfo.width, orginImg.zoom), orginImg.mppX), 6)
})

// 1 屏幕 px 对应的图像 px
const imgPxPerScreenPx = computed(() => {
  return NP.divide(orginImg.width, containerInfo.width, orginImg.zoom) || 1
})

// 缩放百分比（相对适配窗口）
const zoomPercent = computed(() => {
  if (!homeZoom.value) return 100
  return Math.round(NP.times(NP.divide(orginImg.zoom, homeZoom.value), 100))
})

// 滤镜参数
const gammaExponent = computed(() => NP.round(NP.divide(1, adjust.gamma), 4))
const contrastSlope = computed(() => NP.round(NP.divide(adjust.contrast, 100), 4))
const bcIntercept = computed(() => {
  // out = c*(in - 0.5) + 0.5 + (b - 1)
  return NP.round(NP.plus(NP.minus(NP.divide(adjust.brightness, 100), 1), NP.times(0.5, NP.minus(1, contrastSlope.value))), 4)
})

onMounted(async () => {
  await nextTick()
  syncContainerInfo()
  orginImg.width = Number(sliceData.size.width)
  orginImg.mppX = Number(sliceData.size.mppX)
  orginImg.height = Number(sliceData.size.height)
  orginImg.mppY = Number(sliceData.size.mppY)
  initViewer()
  window.addEventListener('resize', onWindowResize)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onWindowResize)
  window.removeEventListener('keydown', onKeydown)
  viewer?.destroy()
  viewer = null
})

function syncContainerInfo() {
  const el = osdRef.value
  if (!el) return
  containerInfo.width = el.clientWidth || 1
  containerInfo.height = el.clientHeight || 1
}

function initViewer() {
  try {
    viewer = OpenSeadragon({
      element: osdRef.value as HTMLElement,
      constrainDuringPan: true,
      showZoomControl: false,
      showHomeControl: false,
      showFullPageControl: false,
      showRotationControl: false,
      visibilityRatio: 0.2,
      tileSources: {
        Image: {
          xmlns: 'http://schemas.microsoft.com/deepzoom/2008',
          Url: sliceData.url,
          Format: sliceData.format,
          Overlap: sliceData.overlap,
          TileSize: sliceData.tileSize,
          Size: {
            Width: sliceData.size.width,
            Height: sliceData.size.height
          }
        }
      },
      showNavigator: true,
      navigatorAutoFade: false,
      navigatorHeight: '90px',
      navigatorWidth: '200px',
      navigatorBackground: '#fefefe',
      navigatorBorderColor: 'transparent',
      navigatorDisplayRegionColor: '#FF0000',
      panHorizontal: true,
      defaultZoomLevel: 1,
      minZoomLevel: 0.5,
      maxZoomLevel: 40,
      gestureSettingsMouse: {
        clickToZoom: false,
        dblClickToZoom: false,
        pinchToZoom: true,
        scrollToZoom: true
      },
      gestureSettingsTouch: {
        clickToZoom: false,
        dblClickToZoom: false,
        pinchToZoom: true
      }
    })
    initFabric()

    viewer.addHandler('open', () => {
      syncContainerInfo()
      homeZoom.value = viewer.viewport.getHomeZoom()
      orginImg.zoom = NP.round(viewer.viewport.getZoom(), 3)
      refreshOverlays()
      pushTrackPoint()
    })
    viewer.addHandler('zoom', refreshOverlays)
    viewer.addHandler('pan', refreshOverlays)
    viewer.addHandler('animation', refreshOverlays)
    viewer.addHandler('resize', () => {
      syncContainerInfo()
      refreshOverlays()
    })
  } catch (e) {
    console.warn('切片预览初始化失败', e)
  }
}

// 初始化 fabric 绘图层
function initFabric() {
  initOSDFabricJS()
  fabricOverlay = viewer.fabricOverlay({
    fabricCanvasOptions: {
      selection: true
    }
  })
  bindAnnoEvents()
}

// 缩放 / 平移时刷新标尺、比例尺、浏览轨迹
const refreshOverlays = throttle({ interval: 60 }, () => {
  if (!viewer) return
  orginImg.zoom = NP.round(viewer.viewport.getZoom(true), 3)
  if (options.ruler) drawRulers()
  if (options.scaleBar) updateScaleBar()
  if (options.browseTrack) pushTrackPoint()
})

// ==================== 缩放 ====================
function zoomIn() {
  viewer?.viewport.zoomTo(viewer.viewport.getZoom() * 1.4)
}
function zoomOut() {
  viewer?.viewport.zoomTo(viewer.viewport.getZoom() / 1.4)
}
function resetView() {
  viewer?.viewport.goHome()
}
function zoomChange(val: number) {
  viewer?.viewport.zoomTo(val)
}
// 1px = 1μm 的缩放比例
function toOriginSize() {
  const targetZoom = NP.round(NP.times(NP.divide(orginImg.width, containerInfo.width), orginImg.mppX), 2)
  zoomChange(targetZoom)
}
function panBy(dx: number, dy: number) {
  if (!viewer) return
  const b = viewer.viewport.getBounds(true)
  viewer.viewport.panTo(new OpenSeadragon.Point(b.x + b.width * dx, b.y + b.height * dy))
}

// ==================== 标注（框选 / 文字） ====================
let isDrawing = false
let drawStart = { x: 0, y: 0 }
let drawingRect: any = null

function getCanvas(): any {
  return fabricOverlay?.fabricCanvas()
}

function toggleAnnoMode(mode: 'rect' | 'text') {
  annoMode.value = annoMode.value === mode ? null : mode
  viewer?.setMouseNavEnabled(!annoMode.value)
  const canvas = getCanvas()
  if (canvas) {
    canvas.defaultCursor = annoMode.value ? 'crosshair' : 'default'
    canvas.discardActiveObject()
    canvas.requestRenderAll()
  }
}

function bindAnnoEvents() {
  const canvas = getCanvas()
  if (!canvas) return

  canvas.on('mouse:down', (opt: any) => {
    if (!annoMode.value || opt.target) return
    const pointer = canvas.getPointer(opt.e)
    if (annoMode.value === 'text') {
      addTextAnno(pointer.x, pointer.y)
      return
    }
    isDrawing = true
    drawStart = { x: pointer.x, y: pointer.y }
    drawingRect = new fabric.Rect({
      left: pointer.x,
      top: pointer.y,
      width: 0,
      height: 0,
      stroke: '#f56c6c',
      strokeWidth: 2,
      strokeUniform: true, // 描边宽度不随缩放变化
      fill: 'rgba(245, 108, 108, 0.08)',
      hasControls: true,
      lockRotation: true
    })
    canvas.add(drawingRect)
  })

  canvas.on('mouse:move', (opt: any) => {
    if (!isDrawing || !drawingRect) return
    const pointer = canvas.getPointer(opt.e)
    drawingRect.set({
      left: Math.min(drawStart.x, pointer.x),
      top: Math.min(drawStart.y, pointer.y),
      width: Math.abs(pointer.x - drawStart.x),
      height: Math.abs(pointer.y - drawStart.y)
    })
    canvas.requestRenderAll()
  })

  canvas.on('mouse:up', () => {
    if (!isDrawing) return
    isDrawing = false
    const minSize = NP.times(5, imgPxPerScreenPx.value)
    if (drawingRect && (drawingRect.width < minSize || drawingRect.height < minSize)) {
      canvas.remove(drawingRect)
    } else if (drawingRect) {
      drawingRect.setCoords()
      canvas.setActiveObject(drawingRect)
    }
    drawingRect = null
    canvas.requestRenderAll()
  })
}

// 添加文字标注
function addTextAnno(x: number, y: number) {
  const canvas = getCanvas()
  if (!canvas) return
  const text = new fabric.IText('双击编辑文字', {
    left: x,
    top: y,
    fontSize: Math.max(12, NP.times(16, imgPxPerScreenPx.value)),
    fill: '#f56c6c',
    hasControls: true
  })
  canvas.add(text)
  canvas.setActiveObject(text)
  canvas.requestRenderAll()
  try {
    text.enterEditing()
    text.selectAll()
  } catch (e) {
    console.warn('进入文字编辑失败', e)
  }
}

// 删除选中的标注
function removeSelected() {
  const canvas = getCanvas()
  if (!canvas) return
  const active = canvas.getActiveObject()
  if (active?.isEditing) return
  const objs = canvas.getActiveObjects()
  if (!objs.length) return
  objs.forEach((obj: any) => canvas.remove(obj))
  canvas.discardActiveObject()
  canvas.requestRenderAll()
}

function onKeydown(e: KeyboardEvent) {
  const target = e.target as HTMLElement
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
  const canvas = getCanvas()
  if (canvas?.getActiveObject()?.isEditing) return
  if (e.key === 'Delete' || e.key === 'Backspace') {
    removeSelected()
    return
  }
  if (!options.directionKeys) return
  const step = 0.25
  if (e.key === 'ArrowUp') panBy(0, -step)
  else if (e.key === 'ArrowDown') panBy(0, step)
  else if (e.key === 'ArrowLeft') panBy(-step, 0)
  else if (e.key === 'ArrowRight') panBy(step, 0)
  else return
  e.preventDefault()
}

// ==================== 比例尺 ====================
function updateScaleBar() {
  const canvas = scaleBarRef.value
  if (!canvas || !viewer) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.beginPath()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = options.scaleBarColor
  ctx.fillStyle = options.scaleBarColor
  ctx.font = '12px sans-serif'
  const umPerPx = umPerScreenPx.value
  // 单刻度超过 50μm 时用 mm 显示
  const useMm = NP.times(umPerPx, SINGLE_RULE_LEN) > 50
  const unitLabel = useMm ? 'mm' : 'μm'
  for (let i = 1; i <= SCALE_STEP + 1; i++) {
    const x = i * SINGLE_RULE_LEN
    ctx.moveTo(x, 14)
    ctx.lineTo(x, 26)
    let val = NP.round(NP.times(NP.minus(i, 1), SINGLE_RULE_LEN, umPerPx), 1)
    if (useMm) val = NP.round(NP.divide(val, 1000), 2)
    ctx.fillText(i > SCALE_STEP ? `${val}${unitLabel}` : `${val}`, x - 8, 40)
  }
  ctx.moveTo(SINGLE_RULE_LEN, 26)
  ctx.lineTo((SCALE_STEP + 1) * SINGLE_RULE_LEN, 26)
  ctx.stroke()
}

// ==================== 标尺（屏幕边缘刻度） ====================
function drawRulers() {
  drawOneRuler(rulerTopRef.value, 'h')
  drawOneRuler(rulerLeftRef.value, 'v')
}

function drawOneRuler(canvas: HTMLCanvasElement | null, dir: 'h' | 'v') {
  if (!canvas || !viewer) return
  const thick = 24
  const len = dir === 'h' ? containerInfo.width : containerInfo.height
  canvas.width = dir === 'h' ? len : thick
  canvas.height = dir === 'h' ? thick : len
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.beginPath()
  ctx.strokeStyle = '#606266'
  ctx.fillStyle = '#606266'
  ctx.font = '10px sans-serif'
  const step = 100 // 每 100 屏幕 px 一个刻度
  for (let s = 0; s <= len; s += step) {
    const pt = viewer.viewport.viewerElementToImageCoordinates(
      dir === 'h' ? new OpenSeadragon.Point(s, 0) : new OpenSeadragon.Point(0, s)
    )
    const um = NP.times(dir === 'h' ? pt.x : pt.y, orginImg.mppX)
    if (um < 0) continue
    if (dir === 'h') {
      ctx.moveTo(s, thick - 8)
      ctx.lineTo(s, thick)
      ctx.fillText(formatPhys(um), s + 2, 10)
    } else {
      ctx.moveTo(thick - 8, s)
      ctx.lineTo(thick, s)
      ctx.save()
      ctx.translate(10, s + 2)
      ctx.rotate(Math.PI / 2)
      ctx.fillText(formatPhys(um), 0, 0)
      ctx.restore()
    }
  }
  ctx.stroke()
}

function formatPhys(um: number) {
  const v = NP.round(um, 0)
  return v >= 10000 ? `${NP.round(NP.divide(um, 1000), 1)}mm` : `${v}μm`
}

// ==================== 浏览轨迹 ====================
function pushTrackPoint() {
  if (!viewer) return
  const center = viewer.viewport.getCenter(true)
  const imgPt = viewer.viewport.viewportToImageCoordinates(center)
  const last = trackPoints[trackPoints.length - 1]
  const minDist = NP.divide(orginImg.width, 100)
  if (!last || Math.hypot(imgPt.x - last.x, imgPt.y - last.y) > minDist) {
    trackPoints.push({ x: imgPt.x, y: imgPt.y })
    if (trackPoints.length > 200) trackPoints.shift()
  }
  drawTrack()
}

function drawTrack() {
  const canvas = trackCanvasRef.value
  if (!canvas || !viewer) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const W = canvas.width
  const H = canvas.height
  ctx.clearRect(0, 0, W, H)
  const s = Math.min(W / orginImg.width, H / orginImg.height)
  const ox = (W - orginImg.width * s) / 2
  const oy = (H - orginImg.height * s) / 2
  // 切片轮廓
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)'
  ctx.strokeRect(ox, oy, orginImg.width * s, orginImg.height * s)
  // 轨迹
  if (trackPoints.length > 1) {
    ctx.beginPath()
    ctx.strokeStyle = '#409eff'
    trackPoints.forEach((p, i) => {
      const x = ox + p.x * s
      const y = oy + p.y * s
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()
  }
  // 当前可视区域
  const b = viewer.viewport.getBounds(true)
  const tl = viewer.viewport.viewportToImageCoordinates(new OpenSeadragon.Point(b.x, b.y))
  const br = viewer.viewport.viewportToImageCoordinates(new OpenSeadragon.Point(b.x + b.width, b.y + b.height))
  ctx.strokeStyle = '#e6a23c'
  ctx.strokeRect(ox + tl.x * s, oy + tl.y * s, (br.x - tl.x) * s, (br.y - tl.y) * s)
}

// ==================== 显示设置 ====================
watch(
  () => options.navigator,
  val => {
    const navEl = viewer?.navigator?.element as HTMLElement | undefined
    if (navEl) navEl.style.display = val ? '' : 'none'
  }
)
watch(
  () => options.ruler,
  async val => {
    if (val) {
      await nextTick()
      drawRulers()
    }
  }
)
watch(
  () => options.scaleBar,
  async val => {
    if (val) {
      await nextTick()
      updateScaleBar()
    }
  }
)
watch(
  () => options.scaleBarColor,
  () => updateScaleBar()
)
watch(
  () => options.browseTrack,
  async val => {
    if (val) {
      await nextTick()
      pushTrackPoint()
    } else {
      trackPoints.length = 0
    }
  }
)

// ==================== 图像调整 ====================
function getDrawerEl(): HTMLElement | null {
  return viewer?.drawer?.container || viewer?.canvas || null
}

function isDefaultAdjust() {
  return (Object.keys(ADJUST_DEFAULT) as (keyof typeof ADJUST_DEFAULT)[]).every(k => adjust[k] === ADJUST_DEFAULT[k])
}

function applyAdjustFilter() {
  const el = getDrawerEl()
  if (!el) return
  el.style.filter = isDefaultAdjust() ? '' : 'url(#sliceAdjustFilter)'
}

// 滑块变化实时预览
watch(adjust, () => applyAdjustFilter(), { deep: true })

function resetAdjust() {
  Object.assign(adjust, ADJUST_DEFAULT)
}
function restoreAdjust() {
  Object.assign(adjust, appliedAdjust)
}
function applyAdjust() {
  appliedAdjust = { ...adjust }
  applyAdjustFilter()
  ElMessage.success('图像调整已应用')
}

function onWindowResize() {
  syncContainerInfo()
  refreshOverlays()
}
</script>

<style lang="scss" scoped>
.slice-preview {
  position: relative;
  width: 100%;
  height: calc(100vh - 84px);
  overflow: hidden;
  background: #1f1f1f;
}

.osd-container {
  width: 100%;
  height: 100%;
}

.toolbar {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 1000;
  display: flex;
  gap: 8px;

  .el-button + .el-button {
    margin-left: 0;
  }
}

.slice-title {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 900;
  padding: 4px 16px;
  color: #fff;
  font-size: 14px;
  background: rgba(0, 0, 0, 0.5);
  border-radius: 4px;
  pointer-events: none;
}

.grid-overlay {
  position: absolute;
  inset: 0;
  z-index: 10;
  pointer-events: none;
  background-image:
    linear-gradient(to right, rgba(64, 158, 255, 0.25) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(64, 158, 255, 0.25) 1px, transparent 1px);
  background-size: 60px 60px;
}

.ruler {
  position: absolute;
  z-index: 20;
  pointer-events: none;
}

.ruler-top {
  top: 0;
  left: 0;
}

.ruler-left {
  top: 0;
  left: 0;
}

.zoom-info {
  position: absolute;
  left: 12px;
  bottom: 64px;
  z-index: 21;
  padding: 2px 10px;
  color: #fff;
  font-size: 13px;
  font-weight: bold;
  background: rgba(0, 0, 0, 0.45);
  border-radius: 4px;
  pointer-events: none;
}

.scalebar-canvas {
  position: absolute;
  left: 12px;
  bottom: 8px;
  z-index: 21;
  pointer-events: none;
}

.direction-keys {
  position: absolute;
  right: 16px;
  bottom: 16px;
  z-index: 30;
  display: grid;
  grid-template-columns: repeat(3, 32px);
  grid-template-rows: repeat(3, 32px);
  gap: 4px;

  .dk {
    margin: 0;
    width: 32px;
    height: 32px;
    padding: 0;
  }

  .dk-up {
    grid-area: 1 / 2;
  }

  .dk-left {
    grid-area: 2 / 1;
  }

  .dk-right {
    grid-area: 2 / 3;
  }

  .dk-down {
    grid-area: 3 / 2;
  }
}

.track-canvas {
  position: absolute;
  right: 16px;
  bottom: 140px;
  z-index: 30;
  background: rgba(0, 0, 0, 0.45);
  border-radius: 4px;
}

.panel {
  position: absolute;
  z-index: 1001;
  width: 300px;
  color: #fff;
  background: #2b2f3a;
  border-radius: 6px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
  overflow: hidden;
}

.setting-panel {
  top: 56px;
  right: 16px;
}

.adjust-panel {
  top: 56px;
  right: 330px;
  width: 360px;
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  font-size: 14px;
  font-weight: bold;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);

  .panel-close {
    cursor: pointer;
    color: #f56c6c;
    font-size: 18px;
    line-height: 1;
  }
}

.panel-body {
  padding: 8px 16px 16px;
}

.panel-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 10px 16px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);

  .el-button + .el-button {
    margin-left: 0;
  }
}

.setting-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
  font-size: 14px;
}

.adjust-group {
  padding: 6px 0 2px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.65);
}

.adjust-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 0;

  .adjust-label {
    width: 48px;
    flex-shrink: 0;
    font-size: 13px;
  }

  .el-slider {
    flex: 1;
  }

  .adjust-value {
    width: 44px;
    flex-shrink: 0;
    font-size: 12px;
    text-align: right;
  }
}

.svg-defs {
  position: absolute;
  width: 0;
  height: 0;
}
</style>
