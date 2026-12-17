<template>
  <div class="report-template-designer">
    <header class="designer-header">
      <div class="brand">
        <svg viewBox="0 0 28 28" class="brand-icon">
          <rect width="28" height="28" rx="7" fill="#409eff" />
          <path d="M7 7h14v1.6H7zM7 12h10v1.6H7zM7 17h12v1.6H7z" fill="#fff" />
        </svg>
        <span>报告模板设计器</span>
      </div>

      <div class="header-center">
        <el-input v-model="store.template.settings.name" class="template-name" placeholder="模板名称" @change="store.commitHistory()" />
        <el-tag :type="store.dirty ? 'warning' : 'success'" size="small" effect="plain">{{ saveText }}</el-tag>
      </div>

      <div class="header-actions">
        <el-button-group>
          <el-button :icon="RefreshLeft" :disabled="!canUndo" title="撤销 Ctrl+Z" @click="store.undo()" />
          <el-button :icon="RefreshRight" :disabled="!canRedo" title="重做 Ctrl+Y" @click="store.redo()" />
        </el-button-group>
        <el-button :icon="Collection" @click="dictionaryVisible = true">字段字典</el-button>
        <el-button :icon="Box" :disabled="store.selectedIds.length === 0" @click="onSaveCustomComponent">存为组件</el-button>
        <el-dropdown trigger="click" @command="onFileCommand">
          <el-button>
            文件
            <el-icon class="el-icon--right"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="import-template">导入模板 JSON</el-dropdown-item>
              <el-dropdown-item command="export-template">导出模板 JSON</el-dropdown-item>
              <el-dropdown-item command="export-html">导出 HTML</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-dropdown trigger="click" @command="onServerCommand">
          <el-button :loading="serverBusy">
            服务端
            <el-icon class="el-icon--right"><ArrowDown /></el-icon>
          </el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="save">保存到服务端</el-dropdown-item>
              <el-dropdown-item command="open">打开服务端模板</el-dropdown-item>
              <el-dropdown-item divided command="pdf">生成 PDF</el-dropdown-item>
              <el-dropdown-item command="docx">生成 Word</el-dropdown-item>
              <el-dropdown-item command="merge">合并 PDF</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-button :icon="Check" @click="store.saveNow()">保存</el-button>
        <el-button type="primary" :icon="View" @click="handlePreview">预览 / 打印</el-button>
      </div>
    </header>

    <main class="designer-main">
      <ElementPalette @open-dictionary="dictionaryVisible = true" />
      <DesignCanvas />
      <PropertyPanel />
    </main>

    <footer class="designer-footer">
      <span>{{ pageSpec.width }} × {{ pageSpec.height }} mm</span>
      <el-divider direction="vertical" />
      <span v-if="store.selectedIds.length > 1">已选 {{ store.selectedIds.length }} 个</span>
      <el-divider v-if="store.selectedIds.length > 1" direction="vertical" />
      <span>{{ store.template.settings.pageCount }} 页</span>
      <el-divider direction="vertical" />
      <span>元素 {{ store.template.elements.length }}</span>
      <el-divider direction="vertical" />
      <span :class="{ 'has-issues': store.issues.length > 0 }">校验 {{ store.issues.length }} 条</span>
      <el-divider direction="vertical" />
      <span>缩放 {{ Math.round(store.effectiveZoom * 100) }}%</span>
      <span class="footer-tip">Ctrl+拖拽框选 · 点击组合框移动整组 · 点击元素移动单个 · 方向键微调 · Delete 删除 · Ctrl+Z 撤销 · Ctrl+S 保存</span>
    </footer>

    <PreviewDialog />
    <FieldDictionaryDialog v-model="dictionaryVisible" />
    <ServerTemplateDialog v-model="serverTemplateVisible" @load="onLoadServerTemplate" />
    <MergePdfDialog v-model="mergeVisible" />

    <input ref="templateFileRef" type="file" accept=".json,application/json" hidden @change="onTemplateFileChange" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, Box, Check, Collection, RefreshLeft, RefreshRight, View } from '@element-plus/icons-vue'
import ElementPalette from './components/ElementPalette.vue'
import DesignCanvas from './components/DesignCanvas.vue'
import PropertyPanel from './components/PropertyPanel.vue'
import PreviewDialog from './components/PreviewDialog.vue'
import FieldDictionaryDialog from './components/FieldDictionaryDialog.vue'
import ServerTemplateDialog from './components/ServerTemplateDialog.vue'
import MergePdfDialog from './components/MergePdfDialog.vue'
import { useReportTemplateStore } from './store'
import { readJsonFile } from './core/templateIO'
import {
  downloadBlob,
  renderServerReport,
  saveServerTemplate,
  updateServerTemplate,
  type ServerTemplateDetail
} from '@/api/reportRender'

defineOptions({ name: 'ReportTemplateDesigner' })

const store = useReportTemplateStore()

const dictionaryVisible = ref(false)
const templateFileRef = ref<HTMLInputElement | null>(null)
const serverTemplateVisible = ref(false)
const mergeVisible = ref(false)
const serverBusy = ref(false)
const serverTemplateId = ref('')

const pageSpec = computed(() => store.pageSpec)
const canUndo = computed(() => store.historyIndex > 0)
const canRedo = computed(() => store.historyIndex < store.history.length - 1)

const saveText = computed(() => {
  if (store.dirty || !store.lastSavedAt) return '未保存'
  const time = new Date(store.lastSavedAt)
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value))
  return `已保存 ${pad(time.getHours())}:${pad(time.getMinutes())}:${pad(time.getSeconds())}`
})

function handlePreview() {
  if (store.template.elements.length === 0) {
    ElMessage.warning('画布为空，请先拖入元素')
    return
  }
  store.buildPreview()
}

async function onSaveCustomComponent() {
  if (store.selectedIds.length === 0) {
    ElMessage.warning('请先选择元素或组合')
    return
  }
  const count = store.activeGroupId ? store.selectedElements.length : store.selectedIds.length
  const defaultName = count > 1
    ? `组合组件 ${store.customComponents.length + 1}`
    : `${store.selectedElements[0]?.name || '元素'}组件`
  try {
    const { value } = await ElMessageBox.prompt(
      '保存后可在左侧“自定义组件”中拖入画布或双击复用。',
      '保存为自定义组件',
      {
        confirmButtonText: '保存',
        cancelButtonText: '取消',
        inputValue: defaultName,
        inputPlaceholder: '请输入组件名称',
        inputPattern: /\S/,
        inputErrorMessage: '组件名称不能为空'
      }
    )
    store.saveSelectionAsCustomComponent(value)
  } catch {
    // 用户取消
  }
}

function onFileCommand(command: string) {
  if (command === 'import-template') {
    templateFileRef.value?.click()
    return
  }
  if (command === 'export-template') {
    store.exportJson()
    return
  }
  if (command === 'export-html') {
    store.exportHtml()
  }
  if (command === 'export-word') {
    store.exportWord()
  }
}

async function onServerCommand(command: string) {
  if (command === 'open') {
    serverTemplateVisible.value = true
    return
  }
  if (command === 'merge') {
    mergeVisible.value = true
    return
  }
  if (command === 'save') {
    await saveCurrentToServer()
    return
  }
  if (command === 'pdf' || command === 'docx') {
    await renderOnServer(command)
  }
}

async function saveCurrentToServer() {
  if (!store.template.settings.name?.trim()) {
    ElMessage.warning('请先填写模板名称')
    return
  }
  serverBusy.value = true
  try {
    let name = store.template.settings.name.trim()
    try {
      const result = await ElMessageBox.prompt('保存后可在“服务端 → 打开服务端模板”中重新载入。', '保存到服务端', {
        confirmButtonText: '保存',
        cancelButtonText: '取消',
        inputValue: name,
        inputPattern: /\S/,
        inputErrorMessage: '模板名称不能为空'
      })
      name = result.value.trim()
    } catch {
      return
    }
    const payload = {
      name,
      template: store.template,
      sampleData: store.dictionary.sampleData,
      dictionary: store.dictionary
    }
    const detail = serverTemplateId.value
      ? await updateServerTemplate(serverTemplateId.value, payload)
      : await saveServerTemplate(payload)
    serverTemplateId.value = detail.id
    store.template.settings.name = detail.name
    ElMessage.success('已保存到服务端')
  } catch (error: any) {
    ElMessage.error(error.message || '保存到服务端失败')
  } finally {
    serverBusy.value = false
  }
}

async function renderOnServer(format: 'pdf' | 'docx') {
  if (store.template.elements.length === 0) {
    ElMessage.warning('画布为空，请先拖入元素')
    return
  }
  serverBusy.value = true
  try {
    const result = await renderServerReport({
      template: store.template,
      data: store.dictionary.sampleData,
      format,
      options: {
        fileName: store.template.settings.name || '报告',
        docxMode: 'visual'
      }
    })
    downloadBlob(result.blob, result.fileName)
    ElMessage.success(`${format === 'pdf' ? 'PDF' : 'Word'} 已生成`)
  } catch (error: any) {
    ElMessage.error(error.message || '服务端生成失败')
  } finally {
    serverBusy.value = false
  }
}

function onLoadServerTemplate(detail: ServerTemplateDetail) {
  serverTemplateId.value = detail.id
  store.loadTemplate({ template: detail.template, dictionary: detail.dictionary })
  store.setSampleData(detail.sampleData || {})
  ElMessage.success(`已加载服务端模板「${detail.name}」`)
}

async function onTemplateFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const raw = await readJsonFile(file)
    store.loadTemplate(raw)
  } catch (error: any) {
    ElMessage.error(`模板导入失败：${error.message}`)
  } finally {
    input.value = ''
  }
}

function onKeydown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  const editing =
    !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  const key = event.key.toLowerCase()

  if ((event.ctrlKey || event.metaKey) && key === 's') {
    event.preventDefault()
    store.saveNow()
    return
  }

  if ((event.ctrlKey || event.metaKey) && key === 'z') {
    event.preventDefault()
    if (event.shiftKey) store.redo()
    else store.undo()
    return
  }

  if ((event.ctrlKey || event.metaKey) && key === 'y') {
    event.preventDefault()
    store.redo()
    return
  }

  if (editing) return

  if ((event.ctrlKey || event.metaKey) && key === 'd') {
    event.preventDefault()
    if (store.selectedId) store.duplicateElement(store.selectedId)
    return
  }

  if ((event.ctrlKey || event.metaKey) && key === 'g') {
    event.preventDefault()
    if (event.shiftKey) store.ungroupSelected()
    else store.groupSelected()
    return
  }

  if (event.key === 'Delete' || event.key === 'Backspace') {
    if (store.activeGroupId) {
      event.preventDefault()
      store.removeGroup(store.activeGroupId)
    } else if (store.selectedId) {
      event.preventDefault()
      store.removeElement(store.selectedId)
    }
    return
  }

  if (!store.selectedElement) return

  const step = event.shiftKey ? 10 : 1
  if (event.key === 'ArrowLeft') {
    event.preventDefault()
    store.nudgeSelected(-step, 0)
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    store.nudgeSelected(step, 0)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    store.nudgeSelected(0, -step)
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    store.nudgeSelected(0, step)
  }
}

onMounted(() => {
  store.init()
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped lang="scss">
.report-template-designer {
  height: calc(100vh / var(--zoom-factor, 1) - 84px);
  min-height: 620px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #eef0f4;
  color: #303133;

  .designer-header {
    height: 56px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 0 16px;
    background: #fff;
    border-bottom: 1px solid #e4e7ed;
    z-index: 10;

    .brand {
      display: flex;
      align-items: center;
      gap: 9px;
      font-size: 15px;
      font-weight: 600;
      white-space: nowrap;

      .brand-icon {
        width: 28px;
        height: 28px;
      }
    }

    .header-center {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;

      .template-name {
        width: 260px;
      }
    }

    .header-actions {
      margin-left: auto;
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;

      :deep(.el-button) {
        margin-left: 0;
      }
    }
  }

  .designer-main {
    flex: 1;
    min-height: 0;
    display: flex;
    overflow: hidden;
  }

  .designer-footer {
    height: 30px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 0 14px;
    background: #fff;
    border-top: 1px solid #e4e7ed;
    font-size: 12px;
    color: #909399;

    .el-divider--vertical {
      margin: 0 8px;
    }
  }

  .has-issues {
    color: #e6a23c;
  }

  .footer-tip {
    margin-left: auto;
    color: #c0c4cc;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (max-width: 1200px) {
    .footer-tip {
      display: none;
    }

    .template-name {
      width: 160px;
    }
  }
}
</style>
