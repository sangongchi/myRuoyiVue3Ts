<template>
  <el-dialog v-model="store.pageSettingsVisible" title="页面设置" width="580px" destroy-on-close>
    <div class="page-form">
      <div class="form-row">
        <label>纸张尺寸</label>
        <el-select v-model="form.size" style="width: 100%" @change="handleSizeChange">
          <el-option v-for="(preset, key) in PAGE_PRESETS" :key="key" :label="preset.label" :value="key" />
          <el-option label="自定义尺寸" value="custom" />
        </el-select>
      </div>

      <div v-if="form.size === 'custom'" class="size-row">
        <div class="form-field">
          <label>宽度 (mm)</label>
          <el-input-number v-model="form.width" :min="10" :max="1000" :precision="1" controls-position="right" />
        </div>
        <div class="form-field">
          <label>高度 (mm)</label>
          <el-input-number v-model="form.height" :min="10" :max="1000" :precision="1" controls-position="right" />
        </div>
      </div>

      <div class="form-row">
        <label>页面方向</label>
        <el-radio-group v-model="form.orientation">
          <el-radio-button value="portrait">纵向</el-radio-button>
          <el-radio-button value="landscape">横向</el-radio-button>
        </el-radio-group>
      </div>

      <div class="size-preview">
        <span class="size-dot"></span>
        实际纸张：{{ sizeText }}
      </div>

      <div class="form-row">
        <label>页边距 (mm)</label>
        <div class="margin-grid">
          <div class="margin-item">
            <span>上</span>
            <el-input-number v-model="form.marginTop" :min="0" :max="200" :precision="1" controls-position="right" />
          </div>
          <div class="margin-item">
            <span>右</span>
            <el-input-number v-model="form.marginRight" :min="0" :max="200" :precision="1" controls-position="right" />
          </div>
          <div class="margin-item">
            <span>下</span>
            <el-input-number v-model="form.marginBottom" :min="0" :max="200" :precision="1" controls-position="right" />
          </div>
          <div class="margin-item">
            <span>左</span>
            <el-input-number v-model="form.marginLeft" :min="0" :max="200" :precision="1" controls-position="right" />
          </div>
        </div>
      </div>

      <div class="form-hint">
        画布会按页面内容高度自动分页；组件库中的“分页符”可强制另起一页，“空白页”可插入整页空白。
      </div>
    </div>

    <template #footer>
      <el-button @click="resetForm">恢复默认</el-button>
      <el-button @click="store.pageSettingsVisible = false">取消</el-button>
      <el-button type="primary" @click="apply">应用设置</el-button>
    </template>
  </el-dialog>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useReportBuilderStore } from './store'
import { PAGE_PRESETS, defaultPageSettings, getPageSizeMm } from './utils'
import type { PageSettings, PageSizeKey } from './types'

const store = useReportBuilderStore()
const form = ref<PageSettings>(defaultPageSettings())

watch(
  () => store.pageSettingsVisible,
  (visible) => {
    if (visible) form.value = JSON.parse(JSON.stringify(store.pageSettings))
  }
)

const sizeText = computed(() => {
  const size = getPageSizeMm(form.value)
  return `${size.width} × ${size.height} mm · ${form.value.orientation === 'landscape' ? '横向' : '纵向'}`
})

function handleSizeChange(value: PageSizeKey) {
  if (value === 'custom') return
  const preset = PAGE_PRESETS[value as Exclude<PageSizeKey, 'custom'>]
  if (!preset) return
  form.value.width = preset.width
  form.value.height = preset.height
}

function resetForm() {
  form.value = defaultPageSettings()
}

function apply() {
  if (form.value.width < 10 || form.value.height < 10) {
    store.toast('页面尺寸不能小于 10mm', 'e')
    return
  }
  store.setPageSettings(JSON.parse(JSON.stringify(form.value)))
  store.pageSettingsVisible = false
}
</script>

<style scoped>
.page-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.form-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.form-row > label,
.form-field label {
  font-size: 12px;
  color: var(--txt-sec);
  font-weight: 500;
}
.size-row {
  display: flex;
  gap: 12px;
}
.form-field {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.form-field :deep(.el-input-number),
.margin-item :deep(.el-input-number) {
  width: 100%;
}
.size-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--accent-lt);
  color: var(--txt-sec);
  font-size: 12px;
}
.size-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
}
.margin-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.margin-item {
  display: flex;
  align-items: center;
  gap: 8px;
}
.margin-item span {
  width: 16px;
  font-size: 11px;
  color: var(--txt-ter);
  flex-shrink: 0;
}
.form-hint {
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--bg-ter);
  color: var(--txt-ter);
  font-size: 11px;
  line-height: 1.7;
}
</style>
