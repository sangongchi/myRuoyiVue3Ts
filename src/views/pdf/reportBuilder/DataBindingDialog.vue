<template>
  <el-dialog v-model="store.dataBindingVisible" title="报告数据绑定" width="640px" destroy-on-close>
    <div class="binding-tip">
      在标题、正文、表格单元格、图片地址中使用 <code v-pre>${字段}</code> 或
      <code v-pre>{{字段}}</code>，例如 <code v-pre>${patient.name}</code>、<code v-pre>{{report.date}}</code>。
    </div>

    <el-tabs v-model="activeTab">
      <el-tab-pane label="JSON 数据" name="json">
        <div class="toolbar">
          <el-button size="small" @click="formatJson">格式化</el-button>
          <el-button size="small" @click="jsonText = ''">清空</el-button>
        </div>
        <el-input
          v-model="jsonText"
          type="textarea"
          :rows="12"
          placeholder='{"patient":{"name":"张三","gender":"男"},"report":{"date":"2026-11-02"}}'
        />
      </el-tab-pane>

      <el-tab-pane label="接口获取" name="api">
        <div class="api-form">
          <div class="api-field">
            <label>接口地址</label>
            <el-input v-model="apiUrl" placeholder="/api/report/data" />
          </div>
          <div class="api-row">
            <div class="api-field">
              <label>请求方法</label>
              <el-select v-model="apiMethod" style="width: 100%">
                <el-option label="GET" value="GET" />
                <el-option label="POST" value="POST" />
              </el-select>
            </div>
            <div class="api-field">
              <label>数据路径</label>
              <el-input v-model="apiDataPath" placeholder="rows / list" />
            </div>
          </div>
          <div class="api-field">
            <label>请求参数 (JSON)</label>
            <el-input v-model="apiParamsText" type="textarea" :rows="3" placeholder='{"patientId": 1001}' />
          </div>
          <el-button type="primary" :loading="loading" style="width: 100%" @click="fetchFromApi">
            {{ loading ? '获取中...' : '获取接口数据' }}
          </el-button>
        </div>
      </el-tab-pane>
    </el-tabs>

    <div v-if="error" class="binding-error">{{ error }}</div>

    <div v-if="keys.length > 0" class="binding-preview">
      <div class="preview-title">当前可用字段</div>
      <div class="key-list">
        <code v-for="key in keys" :key="key">{{ '${' + key + '}' }}</code>
      </div>
    </div>

    <template #footer>
      <el-button @click="store.dataBindingVisible = false">取消</el-button>
      <el-button type="primary" @click="applyJson">应用数据</el-button>
    </template>
  </el-dialog>
</template>

<script lang="ts" setup>
import { computed, ref, watch } from 'vue'
import { useReportBuilderStore } from './store'
import { createDefaultDataSource, fetchApiData } from './api'

const store = useReportBuilderStore()

const activeTab = ref<'json' | 'api'>('json')
const jsonText = ref('')
const apiUrl = ref('')
const apiMethod = ref<'GET' | 'POST'>('GET')
const apiParamsText = ref('')
const apiDataPath = ref('')
const loading = ref(false)
const error = ref('')

watch(
  () => store.dataBindingVisible,
  (visible) => {
    if (!visible) return
    jsonText.value = Object.keys(store.dataContext).length > 0 ? JSON.stringify(store.dataContext, null, 2) : ''
    error.value = ''
  }
)

const keys = computed(() => flattenKeys(store.dataContext))

function flattenKeys(value: any, prefix = '', depth = 0): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 3) return []
  const result: string[] = []
  for (const key of Object.keys(value)) {
    const path = prefix ? prefix + '.' + key : key
    const item = value[key]
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      result.push(...flattenKeys(item, path, depth + 1))
    } else {
      result.push(path)
    }
  }
  return result
}

function parseJsonObject(text: string): Record<string, any> {
  const trimmed = text.trim()
  const parsed = trimmed ? JSON.parse(trimmed) : {}
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('顶层必须是 JSON 对象')
  }
  return parsed
}

function formatJson() {
  try {
    jsonText.value = JSON.stringify(parseJsonObject(jsonText.value), null, 2)
    error.value = ''
  } catch (e: any) {
    error.value = e?.message || 'JSON 格式错误'
    store.toast('JSON 格式错误: ' + error.value, 'e')
  }
}

function applyJson() {
  try {
    const data = parseJsonObject(jsonText.value)
    store.setDataContext(data)
    store.dataBindingVisible = false
  } catch (e: any) {
    error.value = e?.message || 'JSON 解析失败'
    store.toast('JSON 解析失败: ' + error.value, 'e')
  }
}

async function fetchFromApi() {
  const url = apiUrl.value.trim()
  if (!url) {
    error.value = '请先填写接口地址'
    return
  }

  let params: Record<string, any> = {}
  if (apiParamsText.value.trim()) {
    try {
      params = JSON.parse(apiParamsText.value)
    } catch {
      error.value = '请求参数不是合法 JSON'
      store.toast(error.value, 'e')
      return
    }
  }

  loading.value = true
  error.value = ''
  try {
    const config = createDefaultDataSource('api')
    config.apiUrl = url
    config.apiMethod = apiMethod.value
    config.apiParams = params
    config.apiDataPath = apiDataPath.value.trim()

    const data = await fetchApiData(config)
    const context = Array.isArray(data) ? { list: data } : data
    if (!context || typeof context !== 'object') {
      throw new Error('接口返回内容不是对象或数组')
    }

    jsonText.value = JSON.stringify(context, null, 2)
    activeTab.value = 'json'
    store.toast('接口数据已载入，点击“应用数据”生效', 's')
  } catch (e: any) {
    error.value = e?.message || '获取失败'
    store.toast('获取失败: ' + error.value, 'e')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.binding-tip {
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--accent-lt);
  color: var(--txt-sec);
  font-size: 12px;
  line-height: 1.8;
}
.binding-tip code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--bg-pri);
  color: var(--accent);
}
.toolbar {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}
.api-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.api-row {
  display: flex;
  gap: 12px;
}
.api-field {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.api-field label {
  font-size: 12px;
  color: var(--txt-sec);
}
.binding-error {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: 6px;
  background: rgba(239, 68, 68, 0.08);
  color: var(--err);
  font-size: 12px;
}
.binding-preview {
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
}
.preview-title {
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--txt-sec);
}
.key-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 120px;
  overflow: auto;
}
.key-list code {
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--bg-ter);
  color: var(--accent);
  font-size: 11px;
}
</style>
