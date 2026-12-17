<template>
  <router-view />
</template>

<script setup lang="ts">
import useSettingsStore from '@/store/modules/settings'
import { handleThemeStyle } from '@/utils/theme'

const route = useRoute()
const REPORT_TEMPLATE_PATH = '/report-template'

// 修改页面缩放变量
function setZoomFactor(scale: number) {
  document.documentElement.style.setProperty('--zoom-factor', scale + '')
  document.body.style.zoom = scale + ''
}

/** 报告模板设计器内部已有 fitScale，禁止再叠加 body zoom */
function applyGlobalZoom() {
  if (route.path.startsWith(REPORT_TEMPLATE_PATH)) {
    setZoomFactor(1)
    return
  }

  const screenWidth = window.screen.width
  // 这里可以根据屏幕分辨率进行一些适配操作，仅针对电脑端，排除手机的情况
  if (!/Mobi|Android|iPhone/i.test(navigator.userAgent)) {
    if (screenWidth < 1400) {
      setZoomFactor(0.8)
    } else {
      setZoomFactor(1)
    }
  } else {
    setZoomFactor(1)
  }
}

onMounted(async () => {
  await nextTick()
  // 初始化主题样式
  handleThemeStyle(useSettingsStore().themeColor)
  applyGlobalZoom()
})

watch(
  () => route.path,
  () => applyGlobalZoom()
)
</script>
