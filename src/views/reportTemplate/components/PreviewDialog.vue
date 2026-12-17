<template>
  <el-dialog
    v-model="visible"
    title="报告预览"
    width="82%"
    top="4vh"
    destroy-on-close
    class="preview-dialog"
    append-to-body
  >
    <div class="preview-toolbar">
      <div class="preview-meta">
        <el-tag size="small" effect="plain">{{ store.template.settings.paper }} · {{ orientationLabel }}</el-tag>
        <span>共 {{ store.previewPageCount || store.template.settings.pageCount }} 页</span>
        <span v-if="store.previewDiagnostics.length" class="issue-count">
          {{ store.previewDiagnostics.length }} 条提示
        </span>
      </div>
      <div class="preview-actions">
        <el-button size="small" @click="showData = !showData">{{ showData ? '隐藏样例数据' : '样例数据' }}</el-button>
        <el-button size="small" @click="refresh">刷新</el-button>
        <el-button size="small" :loading="store.exportingWord" @click="exportWord">导出 Word</el-button>
        <el-button size="small" type="primary" :loading="preparingPdf" @click="print">打印 / 另存 PDF</el-button>
      </div>
    </div>

    <div v-if="store.previewDiagnostics.length" class="diagnostics">
      <div v-for="(issue, index) in store.previewDiagnostics.slice(0, 6)" :key="index" class="diagnostic-item">
        <el-icon><Warning /></el-icon>
        <span>{{ issue.message }}</span>
      </div>
      <div v-if="store.previewDiagnostics.length > 6" class="diagnostic-more">
        还有 {{ store.previewDiagnostics.length - 6 }} 条提示，保存前建议在右侧面板查看并处理。
      </div>
    </div>

    <div class="preview-body">
      <iframe ref="iframeRef" class="preview-frame" :srcdoc="store.previewHtml" title="报告预览"></iframe>
      <div v-if="showData" class="preview-data">
        <div class="data-title">样例数据（JSON）</div>
        <el-input v-model="sampleText" type="textarea" :rows="22" class="data-input" />
        <div class="data-actions">
          <el-button size="small" type="primary" @click="applySample">应用并刷新</el-button>
          <el-button size="small" @click="resetSample">恢复当前数据</el-button>
        </div>
      </div>
    </div>

    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Warning } from '@element-plus/icons-vue'
import { useReportTemplateStore } from '../store'

const store = useReportTemplateStore()

const iframeRef = ref<HTMLIFrameElement | null>(null)
const showData = ref(false)
const preparingPdf = ref(false)
const sampleText = ref('')

const visible = computed({
  get: () => store.previewVisible,
  set: (value: boolean) => {
    store.previewVisible = value
  }
})

const orientationLabel = computed(() => (store.template.settings.orientation === 'landscape' ? '横向' : '纵向'))

watch(
  () => store.previewVisible,
  value => {
    if (value) {
      sampleText.value = JSON.stringify(store.dictionary.sampleData, null, 2)
    }
  }
)

function refresh() {
  store.buildPreview()
}

function applySample() {
  try {
    const data = JSON.parse(sampleText.value || '{}')
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      ElMessage.error('样例数据必须是 JSON 对象')
      return
    }
    store.setSampleData(data)
    store.buildPreview()
    ElMessage.success('样例数据已应用')
  } catch (error: any) {
    ElMessage.error(`JSON 解析失败：${error.message}`)
  }
}

function resetSample() {
  sampleText.value = JSON.stringify(store.dictionary.sampleData, null, 2)
}

async function waitForPrintAssets(frame: HTMLIFrameElement): Promise<boolean> {
  const doc = frame.contentDocument
  if (!doc) return false
  const images = Array.from(doc.images).map(image => {
    if (image.complete) return Promise.resolve()
    return new Promise<void>(resolve => {
      const done = () => resolve()
      image.addEventListener('load', done, { once: true })
      image.addEventListener('error', done, { once: true })
    })
  })
  const timeout = new Promise<boolean>(resolve => {
    window.setTimeout(() => resolve(false), 15000)
  })
  return Promise.race([
    Promise.all([doc.fonts?.ready ?? Promise.resolve(), ...images]).then(() => true),
    timeout
  ])
}

async function print() {
  const frame = iframeRef.value
  if (!frame?.contentWindow) {
    ElMessage.warning('预览尚未加载')
    return
  }
  if (preparingPdf.value) return
  preparingPdf.value = true
  try {
    const ready = await waitForPrintAssets(frame)
    if (!ready) {
      ElMessage.warning('部分图片或字体加载超时，PDF 可能出现缺失，建议刷新后重试')
    }
    await new Promise(resolve => window.requestAnimationFrame(() => resolve(undefined)))
    frame.contentWindow.focus()
    frame.contentWindow.print()
  } finally {
    preparingPdf.value = false
  }
}

function exportWord() {
  store.exportWord()
}
</script>

<style scoped lang="scss">
.preview-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.preview-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: #606266;
}
.issue-count {
  color: #e6a23c;
}
.preview-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.diagnostics {
  margin-bottom: 10px;
  padding: 8px 10px;
  border-radius: 6px;
  background: #fdf6ec;
}
.diagnostic-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #b88230;
  line-height: 1.8;
}
.diagnostic-more {
  font-size: 12px;
  color: #b88230;
  margin-top: 4px;
}
.preview-body {
  display: flex;
  gap: 12px;
  height: 68vh;
}
.preview-frame {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 1px solid #e4e7ed;
  border-radius: 6px;
  background: #e9ebef;
}
.preview-data {
  width: 340px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.data-title {
  font-size: 12px;
  font-weight: 600;
  color: #303133;
}
.data-input :deep(textarea) {
  font-family: Consolas, Monaco, monospace;
  font-size: 12px;
  line-height: 1.6;
}
.data-actions {
  display: flex;
  gap: 8px;
}
.data-actions :deep(.el-button) {
  margin-left: 0;
}
</style>
