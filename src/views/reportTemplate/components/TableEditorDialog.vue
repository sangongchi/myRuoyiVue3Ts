<template>
  <el-dialog
    v-model="visible"
    :title="isDynamicTable ? '动态表格配置' : '表格配置'"
    width="900px"
    top="6vh"
    append-to-body
    @closed="handleClosed"
  >
    <div class="dialog-content">
      <el-alert v-if="isDynamicTable" type="info" :closable="false" show-icon class="dynamic-tip">
        动态表格的实际行列由绑定数据决定；下方“动态数据”用于配置表头、转换代码和列，预览表格会使用当前绑定的样例数据。
      </el-alert>
      <el-form v-if="isDynamicTable" label-width="92px" label-position="left" size="small" class="dynamic-config">
      <el-form-item label="列表数据源">
        <el-select
          v-model="form.dynamicSourceKey"
          clearable
          filterable
          placeholder="选择列表数据源字段"
          style="width: 100%"
          @change="refreshDynamicPreview"
        >
          <el-option
            v-for="field in conditionFieldOptions"
            :key="field.key"
            :label="`${field.label}（${field.key}）`"
            :value="field.key"
          />
        </el-select>
      </el-form-item>
        <el-form-item label="显示表头">
          <el-switch v-model="form.showHeader" @change="refreshDynamicPreview" />
        </el-form-item>
        <template v-if="form.showHeader">
          <el-form-item label="表头数据源">
            <el-select
              v-model="form.dynamicHeaderKey"
              clearable
              filterable
              placeholder="可选，绑定表头数据字段"
              style="width: 100%"
              @change="refreshDynamicPreview"
            >
              <el-option
                v-for="field in conditionFieldOptions"
                :key="field.key"
                :label="`${field.label}（${field.key}）`"
                :value="field.key"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="表头转换代码">
            <CodeEditor
              v-model="form.dynamicHeaderTransformCode"
              height="110px"
              placeholder="return ctx.raw"
              @update:model-value="scheduleDynamicPreview"
              @change="refreshDynamicPreview"
            />
          </el-form-item>
          <el-form-item label="跨页重复表头">
            <el-switch v-model="form.dynamicRepeatHeader" />
          </el-form-item>
        </template>
        <el-form-item label="列表转换代码">
          <CodeEditor
            v-model="form.dynamicTransformCode"
            height="150px"
            placeholder="return ctx.raw.map(item => ({ 姓名: item.name, 年龄: item.age }))"
            @update:model-value="scheduleDynamicPreview"
            @change="refreshDynamicPreview"
          />
        </el-form-item>
        <el-form-item>
          <span class="hint">
            列表与表头独立转换；均可用 ctx.raw / ctx.value / ctx.data。列表返回二维/对象数组或 { headers, rows } / { columns, rows }，表头返回字符串/对象数组或 { headers }。
          </span>
        </el-form-item>
        <el-alert v-if="dynamicPreviewError" type="error" :closable="false" show-icon class="dynamic-error">
          {{ dynamicPreviewError }}
        </el-alert>
        <el-form-item label="动态列">
          <div class="dynamic-columns">
            <div v-for="(column, index) in form.dynamicColumns" :key="index" class="dynamic-column-row">
              <el-input v-model="column.key" placeholder="字段 key" @change="refreshDynamicPreview" />
              <el-input v-model="column.title" placeholder="表头名称" @change="refreshDynamicPreview" />
              <el-button link type="danger" @click="removeDynamicColumn(index)">删除</el-button>
            </div>
            <el-button size="small" @click="addDynamicColumn">添加列</el-button>
            <div class="hint">留空自动按数据字段生成；表头数据绑定优先于动态列名称。</div>
          </div>
        </el-form-item>
      </el-form>
      <div class="table-toolbar">
        <template v-if="!isDynamicTable">
          <el-button size="small" @click="addRow">添加行</el-button>
          <el-button size="small" :disabled="form.rows.length === 0" @click="removeRow">删除末行</el-button>
          <el-button size="small" @click="addColumn">添加列</el-button>
          <el-button size="small" :disabled="form.headers.length <= 1" @click="removeColumn">删除末列</el-button>
        </template>
        <el-button size="small" @click="distributeWidths">全部自动</el-button>
        <el-checkbox v-if="!isDynamicTable" v-model="form.showHeader">显示表头</el-checkbox>
        <span class="toolbar-tip">{{ form.headers.length }} 列 × {{ form.rows.length }} 行</span>
      </div>

      <div class="table-actions">
        <span class="hint">按住 Ctrl 点击单元格可多选；右键单元格可配置样式</span>
        <el-button size="small" :disabled="selectedCells.length < 2" @click="mergeSelectedCells">合并选中</el-button>
        <el-button size="small" :disabled="selectedCells.length === 0" @click="unmergeSelectedCells">
          取消合并
        </el-button>
      </div>
      <div class="table-scroll">
        <table class="editor-table">
          <colgroup>
            <col v-for="(width, index) in editorColumnWidths" :key="'col-' + index" :style="{ width: width + '%' }" />
          </colgroup>
          <thead v-if="form.showHeader">
            <tr>
              <th
                v-for="cell in editorHeaderCells"
                :key="cell.key"
                :rowspan="cell.rowSpan"
                :colspan="cell.colSpan"
                :style="editorCellStyle('header', cell.rowIndex, cell.colIndex, cell.colSpan)"
                :class="{ 'cell-selected': isCellSelected(cell) }"
                @click="onEditorCellClick(cell, $event)"
                @contextmenu.prevent="openCellStyleDialog(cell)"
              >
                <span v-if="isDynamicTable" class="cell-text">{{ form.headers[cell.colIndex] }}</span>
                <VariableTextarea
                  v-else
                  v-model="form.headers[cell.colIndex]"
                  class="table-cell-variable"
                  :fields="variableFields"
                  :rows="1"
                  compact
                  placeholder="表头"
                />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in editorBodyRows" :key="'r-' + rowIndex">
              <td
                v-for="cell in row"
                :key="cell.key"
                :rowspan="cell.rowSpan"
                :colspan="cell.colSpan"
                :style="editorCellStyle('body', cell.rowIndex, cell.colIndex, cell.colSpan)"
                :class="{ 'cell-selected': isCellSelected(cell) }"
                @click="onEditorCellClick(cell, $event)"
                @contextmenu.prevent="openCellStyleDialog(cell)"
              >
                <span v-if="isDynamicTable" class="cell-text">{{ form.rows[cell.rowIndex]?.[cell.colIndex] }}</span>
                <VariableTextarea
                  v-else
                  v-model="form.rows[cell.rowIndex][cell.colIndex]"
                  class="table-cell-variable"
                  :fields="variableFields"
                  :rows="1"
                  compact
                  placeholder="单元格"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <el-divider content-position="left">列宽</el-divider>
      <div class="width-list">
        <div v-for="(width, index) in form.columnFixedWidths" :key="'w-' + index" class="width-item">
          <span>第 {{ index + 1 }} 列</span>
          <el-select
            v-model="form.columnWidthModes[index]"
            size="small"
            class="width-mode"
            @change="onWidthModeChange(index)"
          >
            <el-option label="自动" value="auto" />
            <el-option label="固定" value="fixed" />
            <el-option label="百分比" value="percent" />
          </el-select>
          <el-input-number
            v-if="form.columnWidthModes[index] === 'fixed'"
            v-model="form.columnFixedWidths[index]"
            :min="0"
            :max="500"
            :step="1"
            size="small"
          />
          <el-input-number
            v-else-if="form.columnWidthModes[index] === 'percent'"
            v-model="form.columnWidths[index]"
            :min="0"
            :max="100"
            :step="1"
            size="small"
          />
          <span class="width-unit">
            {{
              form.columnWidthModes[index] === 'fixed'
                ? 'mm'
                : form.columnWidthModes[index] === 'percent'
                  ? '%'
                  : '均分'
            }}
          </span>
        </div>
      </div>
      <div class="hint">自动列均分剩余宽度；固定按 mm；百分比按表格宽度计算。</div>

      <el-divider content-position="left">边框与表头</el-divider>
      <el-form label-width="88px" label-position="left" size="small">
        <div class="grid-2">
          <el-form-item label="边框粗细">
            <el-input-number v-model="form.borderWidth" :min="0" :max="10" :step="1" controls-position="right" />
          </el-form-item>
          <el-form-item label="边框样式">
            <el-select v-model="form.borderStyle">
              <el-option label="实线" value="solid" />
              <el-option label="虚线" value="dashed" />
              <el-option label="点线" value="dotted" />
              <el-option label="无边框" value="none" />
            </el-select>
          </el-form-item>
          <el-form-item label="边框颜色">
            <el-color-picker v-model="form.borderColor" />
            <el-input v-model="form.borderColor" class="color-input" />
          </el-form-item>
          <el-form-item label="单元格边距">
            <el-input-number v-model="form.cellPadding" :min="0" :max="20" :step="1" controls-position="right" />
          </el-form-item>
          <el-form-item label="单元格高度">
            <el-input-number v-model="form.cellHeight" :min="0" :max="500" :step="1" controls-position="right" />
            <span class="width-unit">px，0 为自动</span>
          </el-form-item>
          <el-form-item label="表头背景">
            <el-color-picker v-model="form.headerBg" />
            <el-input v-model="form.headerBg" class="color-input" />
          </el-form-item>
          <el-form-item label="表头文字">
            <el-color-picker v-model="form.headerColor" />
            <el-input v-model="form.headerColor" class="color-input" />
          </el-form-item>
          <el-form-item label="表头边框">
            <el-color-picker v-model="form.headerBorderColor" />
            <el-input v-model="form.headerBorderColor" class="color-input" placeholder="跟随边框" />
          </el-form-item>
          <el-form-item label="表头字重">
            <el-select v-model="form.headerFontWeight" style="width: 100%">
              <el-option label="常规" :value="400" />
              <el-option label="中等" :value="500" />
              <el-option label="半粗" :value="600" />
              <el-option label="加粗" :value="700" />
              <el-option label="特粗" :value="800" />
            </el-select>
          </el-form-item>
          <el-form-item label="单元格背景">
            <el-color-picker v-model="form.cellBg" />
            <el-input v-model="form.cellBg" class="color-input" placeholder="transparent" />
          </el-form-item>
          <el-form-item label="表头对齐">
            <el-select v-model="form.headerTextAlign">
              <el-option label="左对齐" value="left" />
              <el-option label="居中" value="center" />
              <el-option label="右对齐" value="right" />
            </el-select>
          </el-form-item>
          <el-form-item label="数据对齐">
            <el-select v-model="form.cellTextAlign">
              <el-option label="左对齐" value="left" />
              <el-option label="居中" value="center" />
              <el-option label="右对齐" value="right" />
            </el-select>
          </el-form-item>
          <el-form-item label="左右外边框">
            <el-switch v-model="form.showSideBorders" />
          </el-form-item>
        </div>
      </el-form>

      <el-divider content-position="left">合并单元格</el-divider>
      <div class="merge-list">
        <div v-for="merge in form.merges" :key="merge.id" class="merge-item">
          <span>{{ mergeSummary(merge) }}</span>
          <el-button link type="danger" size="small" @click="removeMerge(merge.id)">删除</el-button>
        </div>
        <div v-if="form.merges.length === 0" class="hint">暂无合并配置</div>
        <div class="hint">在预览表格中按住 Ctrl 选择单元格后点击「合并选中」。</div>
      </div>
      <el-divider content-position="left">高级样式规则（也可右键单元格配置）</el-divider>
      <div class="rule-list">
        <div v-for="rule in form.styleRules" :key="rule.id" class="rule-item">
          <span>{{ ruleSummary(rule) }}</span>
          <el-button link type="danger" size="small" @click="removeRule(rule.id)">删除</el-button>
        </div>
        <div v-if="form.styleRules.length === 0" class="hint">暂无样式规则</div>
        <div class="hint">右键预览表格中的单元格配置背景、文字颜色、代码和样式。</div>
      </div>
      <el-alert type="info" :closable="false" show-icon>
        单元格内容支持 &#123;&#123;字段key&#125;&#125; 插值；点击输入框右侧 {x} 或输入 &#123;&#123;
        可直接选择变量；固定列宽单位为 mm，0 表示自动均分剩余宽度。
      </el-alert>
    </div>

    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" @click="apply">应用</el-button>
    </template>

    <el-dialog v-model="cellStyleDialogVisible" title="单元格样式" width="520px" append-to-body>
      <el-form label-width="88px" label-position="left" size="small">
        <el-form-item label="作用范围">
          <el-select v-model="cellStyleDraft.scope" style="width: 100%" @change="onCellStyleScopeChange">
            <el-option label="当前单元格" value="cell" />
            <el-option label="当前行" value="row" />
            <el-option label="当前列" value="column" />
          </el-select>
        </el-form-item>
        <el-form-item label="条件字段">
          <el-select
            v-model="cellStyleDraft.conditionField"
            filterable
            clearable
            allow-create
            default-first-option
            placeholder="留空则始终应用"
            style="width: 100%"
          >
            <el-option
              v-for="field in conditionFieldOptions"
              :key="field.key"
              :label="field.pathLabel || field.label"
              :value="field.key"
            />
          </el-select>
        </el-form-item>
        <template v-if="cellStyleDraft.conditionField">
          <el-form-item label="操作符">
            <el-select v-model="cellStyleDraft.conditionOperator" style="width: 100%">
              <el-option label="等于" value="eq" />
              <el-option label="不等于" value="neq" />
              <el-option label="包含" value="contains" />
              <el-option label="大于" value="gt" />
              <el-option label="小于" value="lt" />
              <el-option label="非空" value="notEmpty" />
            </el-select>
          </el-form-item>
          <el-form-item v-if="cellStyleDraft.conditionOperator !== 'notEmpty'" label="条件值">
            <el-input v-model="cellStyleDraft.conditionValue" />
          </el-form-item>
        </template>
        <el-form-item label="背景色">
          <el-color-picker v-model="cellStyleDraft.background" />
          <el-input v-model="cellStyleDraft.background" class="color-input" placeholder="transparent" />
        </el-form-item>
        <el-form-item label="文字色">
          <el-color-picker v-model="cellStyleDraft.color" />
          <el-input v-model="cellStyleDraft.color" class="color-input" placeholder="#000000" />
        </el-form-item>
        <el-form-item label="格式化代码">
          <CodeEditor
            v-model="cellStyleDraft.formatCode"
            height="120px"
            placeholder="return { text: value, style: { color: 'red' } }"
          />
        </el-form-item>
        <el-form-item label="字重">
          <el-select v-model="cellStyleDraft.fontWeight" clearable style="width: 100%">
            <el-option label="常规" :value="400" />
            <el-option label="中等" :value="500" />
            <el-option label="半粗" :value="600" />
            <el-option label="加粗" :value="700" />
            <el-option label="特粗" :value="800" />
          </el-select>
        </el-form-item>
        <el-form-item label="对齐">
          <el-select v-model="cellStyleDraft.textAlign" clearable style="width: 100%">
            <el-option label="左对齐" value="left" />
            <el-option label="居中" value="center" />
            <el-option label="右对齐" value="right" />
          </el-select>
        </el-form-item>
      </el-form>
      <el-alert type="warning" :closable="false" show-icon>
        代码会在画布、预览和导出时执行，可用 value/sourceText/row/col/section/data，请仅使用可信代码。
      </el-alert>
      <template #footer>
        <el-button type="danger" plain @click="clearCellStyle">清除样式</el-button>
        <el-button @click="cellStyleDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="saveCellStyle">保存</el-button>
      </template>
    </el-dialog>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type {
  DynamicTableColumn,
  DynamicTableProps,
  TableAlign,
  TableColumnWidthMode,
  TableMerge,
  TableProps,
  TableRuleStyle,
  TableStyleRule
} from '../core/types'
import { uid } from '../core/factory'
import {
  ensureTableShape,
  getEffectiveSpan,
  getMergeAt,
  isCoveredByMerge,
  normalizeColumnWidths,
  resolveCellFormat,
  resolveColumnWidths
} from '../core/table'
import { resolveDynamicTable } from '../core/dynamicTable'
import { getFieldValue } from '../core/serializer'
import { useReportTemplateStore } from '../store'
import VariableTextarea from './VariableTextarea.vue'
import CodeEditor from './CodeEditor.vue'

interface TableForm {
  headers: string[]
  rows: string[][]
  showHeader: boolean
  headerBg: string
  headerColor: string
  headerBorderColor: string
  headerFontWeight: number
  borderColor: string
  borderWidth: number
  borderStyle: string
  cellPadding: number
  cellHeight: number
  cellBg: string
  showSideBorders: boolean
  columnWidthModes: TableColumnWidthMode[]
  columnFixedWidths: number[]
  headerTextAlign: TableAlign
  cellTextAlign: TableAlign
  merges: TableMerge[]
  styleRules: TableStyleRule[]
  columnWidths: number[]
  dynamicHeaderKey: string
  dynamicHeaderTransformCode: string
  dynamicTransformCode: string
  dynamicFirstRowAsHeader: boolean
  dynamicRepeatHeader: boolean
  dynamicColumns: DynamicTableColumn[]
  dynamicSourceKey: string
}

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ (event: 'update:modelValue', value: boolean): void }>()

const store = useReportTemplateStore()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const form = ref<TableForm>(createEmptyForm())
const isDynamicTable = computed(() => store.selectedElement?.type === 'dynamicTable')
const dynamicPreviewError = ref('')
let dynamicPreviewTimer: number | undefined
let originalProps: Record<string, any> | null = null
let originalElementId = ''
let originalHeight = 0
let originalKey = ''
let originalBindingKey = ''
let applied = false

interface RuleDraft {
  scope: 'cell' | 'row' | 'column'
  row: number
  col: number
  conditionField: string
  conditionOperator: 'eq' | 'neq' | 'contains' | 'gt' | 'lt' | 'notEmpty'
  conditionValue: string
  background: string
  color: string
  formatCode: string
  fontWeight?: number
  textAlign?: TableAlign
}

function createRuleDraft(): RuleDraft {
  return {
    scope: 'cell',
    row: 0,
    col: 0,
    conditionField: '',
    conditionOperator: 'eq',
    conditionValue: '',
    background: '',
    color: '',
    formatCode: '',
    fontWeight: undefined,
    textAlign: undefined
  }
}

const conditionFieldOptions = computed(() => store.availableFields)

function createEmptyForm(): TableForm {
  return {
    headers: ['列1', '列2', '列3'],
    rows: [['', '', '']],
    showHeader: true,
    headerBg: '#f2f3f5',
    headerColor: '#000000',
    headerBorderColor: '',
    headerFontWeight: 700,
    borderColor: '#333333',
    borderWidth: 1,
    borderStyle: 'solid',
    cellPadding: 2,
    cellHeight: 0,
    cellBg: '#ffffff',
    showSideBorders: true,
    columnWidthModes: ['auto', 'auto', 'auto'],
    columnFixedWidths: [0, 0, 0],
    headerTextAlign: 'center',
    cellTextAlign: 'left',
    merges: [],
    styleRules: [],
    columnWidths: [34, 33, 33],
    dynamicHeaderKey: '',
    dynamicHeaderTransformCode: '',
    dynamicTransformCode: '',
    dynamicFirstRowAsHeader: true,
    dynamicRepeatHeader: true,
    dynamicColumns: [],
    dynamicSourceKey: ''
  }
}

function reset() {
  const element = store.selectedElement
  if (!element || !['table', 'dynamicTable'].includes(element.type)) return
  originalElementId = element.id
  originalProps = JSON.parse(JSON.stringify(element.props))
  originalHeight = element.height
  originalKey = element.key
  originalBindingKey = element.binding.key
  applied = false
  const source = element.props as TableProps
  const dynamicSource = element.props as DynamicTableProps
  const headers = [...(source.headers || [])]
  const rows = (source.rows || []).map(row => [...row])
  const columnCount = Math.max(1, headers.length, ...rows.map(row => row.length))
  while (headers.length < columnCount) headers.push(`列${headers.length + 1}`)
  rows.forEach(row => {
    while (row.length < columnCount) row.push('')
  })
  form.value = {
    headers,
    rows,
    showHeader: source.showHeader !== false,
    headerBg: source.headerBg || '#f2f3f5',
    headerColor: source.headerColor || '#000000',
    headerBorderColor: source.headerBorderColor || '',
    headerFontWeight: Number(source.headerFontWeight ?? 700),
    borderColor: source.borderColor || '#333333',
    borderWidth: Number(source.borderWidth ?? 1),
    borderStyle: source.borderStyle || 'solid',
    cellPadding: Number(source.cellPadding ?? 2),
    cellHeight: Number(source.cellHeight ?? 0),
    cellBg: source.cellBg || '#ffffff',
    showSideBorders: source.showSideBorders !== false,
    columnWidthModes: Array.from({ length: columnCount }, (_, index) => source.columnWidthModes?.[index] || 'auto'),
    columnFixedWidths: Array.from({ length: columnCount }, (_, index) =>
      Math.max(0, Number(source.columnFixedWidths?.[index]) || 0)
    ),
    headerTextAlign: source.headerTextAlign || 'center',
    cellTextAlign: source.cellTextAlign || 'left',
    merges: JSON.parse(JSON.stringify(source.merges || [])),
    styleRules: JSON.parse(JSON.stringify(source.styleRules || [])),
    columnWidths: normalizeColumnWidths(source.columnWidths, columnCount),
    dynamicHeaderKey: dynamicSource.headerKey || '',
    dynamicHeaderTransformCode: dynamicSource.headerTransformCode || '',
    dynamicTransformCode: dynamicSource.transformCode || '',
    dynamicFirstRowAsHeader: dynamicSource.firstRowAsHeader !== false,
    dynamicRepeatHeader: dynamicSource.repeatHeader !== false,
    dynamicColumns: JSON.parse(JSON.stringify(dynamicSource.tableColumns || [])),
    dynamicSourceKey: element.key || element.binding.key || ''
  }
  if (element.type === 'dynamicTable') refreshDynamicPreview()
  selectedCells.value = []
  cellStyleDialogVisible.value = false
  cellStyleTarget.value = null
}

function syncColumnConfigToCount(count: number) {
  const safeCount = Math.max(1, count)
  form.value.columnWidthModes = Array.from(
    { length: safeCount },
    (_, index) => form.value.columnWidthModes[index] || 'auto'
  )
  form.value.columnFixedWidths = Array.from({ length: safeCount }, (_, index) =>
    Math.max(0, Number(form.value.columnFixedWidths[index]) || 0)
  )
  form.value.columnWidths = normalizeColumnWidths(form.value.columnWidths, safeCount)
}

function refreshDynamicPreview() {
  if (!isDynamicTable.value) return
  const element = store.selectedElement
  if (!element) return
  const source = element.props as DynamicTableProps
  const key = form.value.dynamicSourceKey
  const raw = key ? getFieldValue(sampleData.value, key) : undefined
  const result = resolveDynamicTable(
    {
      ...source,
      headerKey: form.value.dynamicHeaderKey,
      headerTransformCode: form.value.dynamicHeaderTransformCode,
      transformCode: form.value.dynamicTransformCode,
      showHeader: form.value.showHeader,
      firstRowAsHeader: form.value.dynamicFirstRowAsHeader,
      tableColumns: JSON.parse(JSON.stringify(form.value.dynamicColumns))
    },
    raw,
    sampleData.value,
    { fallbackToSample: true }
  )
  dynamicPreviewError.value = result.error || ''
  form.value.headers = result.headers.length ? result.headers : ['列1']
  form.value.rows = result.rows
  syncColumnConfigToCount(Math.max(1, form.value.headers.length, ...form.value.rows.map(row => row.length)))
}

function scheduleDynamicPreview() {
  if (dynamicPreviewTimer) window.clearTimeout(dynamicPreviewTimer)
  dynamicPreviewTimer = window.setTimeout(() => {
    dynamicPreviewTimer = undefined
    refreshDynamicPreview()
  }, 300)
}

function addDynamicColumn() {
  const index = form.value.dynamicColumns.length + 1
  form.value.dynamicColumns.push({ key: `column${index}`, title: `列${index}` })
  refreshDynamicPreview()
}

function removeDynamicColumn(index: number) {
  if (index < 0 || index >= form.value.dynamicColumns.length) return
  form.value.dynamicColumns.splice(index, 1)
  refreshDynamicPreview()
}

watch(
  () => visible.value,
  value => {
    if (value) reset()
  }
)

function addRow() {
  form.value.rows.push(Array.from({ length: form.value.headers.length }, () => ''))
}

function removeRow() {
  if (form.value.rows.length === 0) return
  form.value.rows.pop()
}

function addColumn() {
  form.value.headers.push(`列${form.value.headers.length + 1}`)
  form.value.rows.forEach(row => row.push(''))
  form.value.columnWidthModes.push('auto')
  form.value.columnFixedWidths.push(0)
  form.value.columnWidths = normalizeColumnWidths([...form.value.columnWidths, 0], form.value.headers.length)
}

function removeColumn() {
  if (form.value.headers.length <= 1) return
  form.value.headers.pop()
  form.value.rows.forEach(row => row.pop())
  form.value.columnWidthModes.pop()
  form.value.columnFixedWidths.pop()
  form.value.columnWidths.splice(-1, 1)
  form.value.columnWidths = normalizeColumnWidths(form.value.columnWidths, form.value.headers.length)
}

function distributeWidths() {
  form.value.columnWidthModes = form.value.headers.map(() => 'auto')
  form.value.columnFixedWidths = form.value.headers.map(() => 0)
  form.value.columnWidths = normalizeColumnWidths(undefined, form.value.headers.length)
}

function onWidthModeChange(index: number) {
  const mode = form.value.columnWidthModes[index]
  if (mode === 'fixed' && !(form.value.columnFixedWidths[index] > 0)) {
    form.value.columnFixedWidths[index] = 30
  }
  if (mode === 'percent' && !(form.value.columnWidths[index] > 0)) {
    form.value.columnWidths[index] = Math.round(100 / form.value.headers.length)
  }
}

function removeMerge(id: string) {
  form.value.merges = form.value.merges.filter(merge => merge.id !== id)
}

function mergeSummary(merge: TableMerge): string {
  const section = merge.section === 'header' ? '表头' : `数据第 ${merge.row + 1} 行`
  return `${section} · 第 ${merge.col + 1} 列 · 跨 ${merge.rowSpan} 行 ${merge.colSpan} 列`
}

function operatorLabel(operator?: string): string {
  switch (operator) {
    case 'neq':
      return '≠'
    case 'contains':
      return '包含'
    case 'gt':
      return '>'
    case 'lt':
      return '<'
    case 'notEmpty':
      return '非空'
    default:
      return '='
  }
}

function removeRule(id: string) {
  form.value.styleRules = form.value.styleRules.filter(rule => rule.id !== id)
}

function ruleSummary(rule: TableStyleRule): string {
  const scopeLabel = rule.scope === 'cell' ? '单元格' : rule.scope === 'row' ? '行' : '列'
  const position =
    rule.scope === 'cell'
      ? `第 ${(rule.row ?? 0) + 1} 行 第 ${(rule.col ?? 0) + 1} 列`
      : rule.scope === 'row'
        ? `第 ${(rule.row ?? 0) + 1} 行`
        : `第 ${(rule.col ?? 0) + 1} 列`
  const condition = rule.conditionField
    ? `${rule.conditionField} ${operatorLabel(rule.conditionOperator)} ${rule.conditionValue ?? ''}`.trim()
    : '无条件'
  return `${scopeLabel} · ${position} · ${condition}`
}
interface EditorCellRef {
  section: 'header' | 'body'
  row: number
  col: number
}

interface EditorCell extends EditorCellRef {
  rowIndex: number
  colIndex: number
  rowSpan: number
  colSpan: number
  key: string
}

const selectedCells = ref<EditorCellRef[]>([])
const sampleData = computed(() => store.resolvedSampleData)
const variableFields = computed(() => store.availableFields)

const editorColumnWidths = computed(() =>
  resolveColumnWidths(
    form.value as unknown as TableProps,
    form.value.headers.length,
    store.selectedElement?.width || 100
  )
)

function editorCellStyle(
  section: 'header' | 'body',
  rowIndex: number,
  colIndex: number,
  colSpan: number
): Record<string, any> {
  const isHeader = section === 'header'
  const sourceText =
    section === 'header' ? (form.value.headers[colIndex] ?? '') : (form.value.rows[rowIndex]?.[colIndex] ?? '')
  const format = resolveCellFormat(form.value.styleRules, sampleData.value, section, rowIndex, colIndex, sourceText)
  const ruleStyle = format.style
  const borderColor =
    ruleStyle.borderColor ||
    (isHeader ? form.value.headerBorderColor || form.value.borderColor : form.value.borderColor)
  const border = `${form.value.borderWidth}px ${form.value.borderStyle} ${borderColor}`
  const showSides = form.value.showSideBorders
  const isLeftEdge = colIndex === 0
  const isRightEdge = colIndex + colSpan - 1 >= form.value.headers.length - 1

  return {
    borderTop: border,
    borderBottom: border,
    borderLeft: showSides || !isLeftEdge ? border : 'none',
    borderRight: showSides || !isRightEdge ? border : 'none',
    padding: `${form.value.cellPadding}px`,
    height: form.value.cellHeight > 0 ? `${form.value.cellHeight}px` : undefined,
    textAlign: ruleStyle.textAlign || (isHeader ? form.value.headerTextAlign : form.value.cellTextAlign),
    fontWeight: ruleStyle.fontWeight ?? (isHeader ? form.value.headerFontWeight : 400),
    background: ruleStyle.background || (isHeader ? form.value.headerBg : form.value.cellBg),
    color: ruleStyle.color || (isHeader ? form.value.headerColor : 'inherit'),
    verticalAlign: 'middle',
    wordBreak: 'break-word',
    whiteSpace: 'pre-wrap'
  }
}

function buildEditorCells(section: 'header' | 'body', rowIndex: number, maxRows: number): EditorCell[] {
  const columnCount = form.value.headers.length
  const cells: EditorCell[] = []
  for (let colIndex = 0; colIndex < columnCount; colIndex += 1) {
    if (isCoveredByMerge(form.value.merges, section, rowIndex, colIndex)) continue
    const merge = getMergeAt(form.value.merges, section, rowIndex, colIndex)
    const span = merge ? getEffectiveSpan(merge, rowIndex, colIndex, maxRows, columnCount) : { rowSpan: 1, colSpan: 1 }
    cells.push({
      section,
      row: rowIndex,
      col: colIndex,
      rowIndex,
      colIndex,
      rowSpan: span.rowSpan,
      colSpan: span.colSpan,
      key: `${section}:${rowIndex}:${colIndex}`
    })
  }
  return cells
}

const editorHeaderCells = computed(() => buildEditorCells('header', 0, 1))
const editorBodyRows = computed(() =>
  form.value.rows.map((_, rowIndex) => buildEditorCells('body', rowIndex, form.value.rows.length))
)

function isCellSelected(cell: EditorCell): boolean {
  return selectedCells.value.some(
    item => item.section === cell.section && item.row === cell.row && item.col === cell.col
  )
}

function onEditorCellClick(cell: EditorCell, event: MouseEvent) {
  const ref: EditorCellRef = { section: cell.section, row: cell.row, col: cell.col }
  const withModifier = event.ctrlKey || event.metaKey

  if (!withModifier) {
    selectedCells.value = [ref]
    return
  }

  if (selectedCells.value.some(item => item.section !== ref.section)) {
    selectedCells.value = [ref]
    return
  }

  const index = selectedCells.value.findIndex(
    item => item.section === ref.section && item.row === ref.row && item.col === ref.col
  )
  if (index >= 0) selectedCells.value.splice(index, 1)
  else selectedCells.value.push(ref)
}

function mergeSelectedCells() {
  if (selectedCells.value.length < 2) {
    ElMessage.warning('请按住 Ctrl 至少选择两个单元格')
    return
  }
  const section = selectedCells.value[0].section
  if (selectedCells.value.some(item => item.section !== section)) {
    ElMessage.warning('表头和数据单元格不能一起合并')
    return
  }

  const rows = selectedCells.value.map(item => item.row)
  const cols = selectedCells.value.map(item => item.col)
  const minRow = Math.min(...rows)
  const maxRow = Math.max(...rows)
  const minCol = Math.min(...cols)
  const maxCol = Math.max(...cols)
  const rowSpan = section === 'header' ? 1 : maxRow - minRow + 1
  const colSpan = maxCol - minCol + 1

  if (rowSpan === 1 && colSpan === 1) {
    ElMessage.warning('请选择多个单元格')
    return
  }

  form.value.merges = form.value.merges.filter(merge => {
    if (merge.section !== section) return true
    const mergeEndRow = merge.row + merge.rowSpan - 1
    const mergeEndCol = merge.col + merge.colSpan - 1
    return mergeEndRow < minRow || merge.row > maxRow || mergeEndCol < minCol || merge.col > maxCol
  })

  form.value.merges.push({
    id: uid('merge'),
    section,
    row: section === 'header' ? 0 : minRow,
    col: minCol,
    rowSpan,
    colSpan
  })
  selectedCells.value = []
}

function unmergeSelectedCells() {
  if (selectedCells.value.length === 0) {
    ElMessage.warning('请先选择已合并的单元格')
    return
  }
  const before = form.value.merges.length
  form.value.merges = form.value.merges.filter(merge => {
    return !selectedCells.value.some(
      cell =>
        cell.section === merge.section &&
        cell.row >= merge.row &&
        cell.row < merge.row + merge.rowSpan &&
        cell.col >= merge.col &&
        cell.col < merge.col + merge.colSpan
    )
  })
  if (before === form.value.merges.length) {
    ElMessage.info('选中区域没有合并单元格')
  }
  selectedCells.value = []
}
interface CellStyleTarget {
  section: 'header' | 'body'
  row: number
  col: number
}

const cellStyleDialogVisible = ref(false)
const cellStyleTarget = ref<CellStyleTarget | null>(null)
const cellStyleDraft = ref<RuleDraft>(createRuleDraft())

function findCellStyleRule(scope: 'cell' | 'row' | 'column'): TableStyleRule | undefined {
  const target = cellStyleTarget.value
  if (!target) return undefined
  const row = scope === 'column' ? undefined : target.row
  const col = scope === 'row' ? undefined : target.col

  return form.value.styleRules.find(rule => {
    if (rule.scope !== scope) return false
    if (scope === 'column') {
      if (rule.section && rule.section !== target.section) return false
    } else if ((rule.section || 'body') !== target.section) {
      return false
    }
    if (scope === 'column') return rule.col === col
    if (scope === 'row') return rule.row === row
    return rule.row === row && rule.col === col
  })
}

function loadCellStyleDraft(scope: 'cell' | 'row' | 'column') {
  const target = cellStyleTarget.value
  if (!target) return
  const rule = findCellStyleRule(scope)
  const draft = createRuleDraft()
  draft.scope = scope
  draft.row = target.row
  draft.col = target.col

  if (rule) {
    draft.conditionField = rule.conditionField || ''
    draft.conditionOperator = rule.conditionOperator || 'eq'
    draft.conditionValue = rule.conditionValue || ''
    draft.background = rule.style.background || ''
    draft.color = rule.style.color || ''
    draft.formatCode = rule.formatCode || ''
    draft.fontWeight = rule.style.fontWeight
    draft.textAlign = rule.style.textAlign
  }
  cellStyleDraft.value = draft
}

function openCellStyleDialog(cell: EditorCell) {
  cellStyleTarget.value = { section: cell.section, row: cell.row, col: cell.col }
  loadCellStyleDraft('cell')
  cellStyleDialogVisible.value = true
}

function onCellStyleScopeChange(scope: 'cell' | 'row' | 'column') {
  loadCellStyleDraft(scope)
}

function buildRuleStyle(draft: RuleDraft): TableRuleStyle {
  const style: TableRuleStyle = {}
  if (draft.background?.trim()) style.background = draft.background.trim()
  if (draft.color?.trim()) style.color = draft.color.trim()
  if (draft.fontWeight !== undefined && Number(draft.fontWeight) > 0) style.fontWeight = Number(draft.fontWeight)
  if (draft.textAlign) style.textAlign = draft.textAlign
  return style
}

function saveCellStyle() {
  const target = cellStyleTarget.value
  if (!target) return
  const draft = cellStyleDraft.value
  const style = buildRuleStyle(draft)
  const scope = draft.scope
  const row = scope === 'column' ? undefined : target.row
  const col = scope === 'row' ? undefined : target.col
  const conditionField = String(draft.conditionField || '').trim()

  form.value.styleRules = form.value.styleRules.filter(rule => {
    if (rule.scope !== scope) return true
    if (scope === 'column') {
      if (rule.section && rule.section !== target.section) return true
      return rule.col !== col
    }
    if ((rule.section || 'body') !== target.section) return true
    if (scope === 'row') return rule.row !== row
    return !(rule.row === row && rule.col === col)
  })

  form.value.styleRules.push({
    id: uid('rule'),
    scope,
    section: target.section,
    row,
    col,
    conditionField: conditionField || undefined,
    conditionOperator: conditionField ? draft.conditionOperator : undefined,
    conditionValue: conditionField ? draft.conditionValue : undefined,
    formatCode: draft.formatCode.trim() || undefined,
    style
  })
  cellStyleDialogVisible.value = false
}

function clearCellStyle() {
  const target = cellStyleTarget.value
  if (!target) return
  const scope = cellStyleDraft.value.scope
  const row = scope === 'column' ? undefined : target.row
  const col = scope === 'row' ? undefined : target.col

  form.value.styleRules = form.value.styleRules.filter(rule => {
    if (rule.scope !== scope) return true
    if (scope === 'column') {
      if (rule.section && rule.section !== target.section) return true
      return rule.col !== col
    }
    if ((rule.section || 'body') !== target.section) return true
    if (scope === 'row') return rule.row !== row
    return !(rule.row === row && rule.col === col)
  })
  cellStyleDialogVisible.value = false
}
function buildPropsFromForm(): Record<string, any> {
  const shape = ensureTableShape(form.value.headers, form.value.rows, form.value.columnWidths)
  const result: Record<string, any> = {
    headers: shape.headers,
    rows: shape.rows,
    showHeader: form.value.showHeader,
    headerBg: form.value.headerBg,
    headerColor: form.value.headerColor,
    headerBorderColor: form.value.headerBorderColor,
    headerFontWeight: form.value.headerFontWeight,
    borderColor: form.value.borderColor,
    borderWidth: form.value.borderWidth,
    borderStyle: form.value.borderStyle,
    cellPadding: form.value.cellPadding,
    cellHeight: form.value.cellHeight,
    cellBg: form.value.cellBg,
    showSideBorders: form.value.showSideBorders,
    columnWidthModes: form.value.columnWidthModes,
    columnFixedWidths: form.value.columnFixedWidths,
    headerTextAlign: form.value.headerTextAlign,
    cellTextAlign: form.value.cellTextAlign,
    merges: form.value.merges,
    styleRules: form.value.styleRules,
    columnWidths: shape.columnWidths
  }
  if (isDynamicTable.value) {
    // 动态表格的 headers/rows 来自数据解析，不能把弹窗预览写回成静态数据
    delete result.headers
    delete result.rows
    result.headerKey = form.value.dynamicHeaderKey
    result.headerTransformCode = form.value.dynamicHeaderTransformCode
    result.transformCode = form.value.dynamicTransformCode
    result.firstRowAsHeader = form.value.dynamicFirstRowAsHeader
    result.repeatHeader = form.value.dynamicRepeatHeader
    result.tableColumns = JSON.parse(JSON.stringify(form.value.dynamicColumns))
  }
  return result
}

function syncFormToElement() {
  const element = store.template.elements.find(item => item.id === originalElementId)
  if (!element || !['table', 'dynamicTable'].includes(element.type)) return
  Object.assign(element.props, buildPropsFromForm())
  if (!isDynamicTable.value && form.value.cellHeight > 0) {
    const rowCount = form.value.rows.length + (form.value.showHeader ? 1 : 0)
    const heightMm = (rowCount * form.value.cellHeight) / (96 / 25.4)
    element.height = Math.max(1, Math.round(heightMm * 100) / 100)
  } else if (originalHeight > 0) {
    element.height = originalHeight
  }
}

function restoreOriginal() {
  const element = store.template.elements.find(item => item.id === originalElementId)
  if (element && originalProps) {
    Object.assign(element.props, JSON.parse(JSON.stringify(originalProps)))
    if (originalHeight > 0) element.height = originalHeight
    element.key = originalKey
    element.binding.key = originalBindingKey
  }
}

function handleClosed() {
  if (!applied) restoreOriginal()
  if (dynamicPreviewTimer) {
    window.clearTimeout(dynamicPreviewTimer)
    dynamicPreviewTimer = undefined
  }
  dynamicPreviewError.value = ''
  originalProps = null
  originalElementId = ''
  originalHeight = 0
  applied = false
}

onBeforeUnmount(() => {
  if (dynamicPreviewTimer) window.clearTimeout(dynamicPreviewTimer)
})

watch(
  form,
  () => {
    if (visible.value && originalProps) syncFormToElement()
  },
  { deep: true }
)

function apply() {
  syncFormToElement()
  const element = store.template.elements.find(item => item.id === originalElementId)
  if (element && isDynamicTable.value) {
    element.key = form.value.dynamicSourceKey
    element.binding.key = form.value.dynamicSourceKey
  }
  store.commitHistory()
  applied = true
  visible.value = false
  ElMessage.success('表格配置已应用')
}
</script>

<style scoped lang="scss">
.dialog-content {
  max-height: 66vh;
  overflow-y: auto;
  padding-right: 4px;
}

.hint {
  margin: 6px 0;
  font-size: 12px;
  color: #909399;
}

.width-unit {
  font-size: 11px;
  color: #909399;
}

.dynamic-tip {
  margin-bottom: 10px;
}

.dynamic-error {
  margin-bottom: 10px;
}

.dynamic-config {
  margin-bottom: 8px;
  padding: 8px 10px;
  border: 1px solid #e4e7ed;
  border-radius: 6px;
  background: #fafcff;
}

.dynamic-source {
  font-family: Consolas, Monaco, monospace;
  font-size: 12px;
  color: #409eff;
}

.dynamic-columns {
  width: 100%;
}

.dynamic-column-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;

  :deep(.el-input) {
    flex: 1;
    min-width: 0;
  }
}

.cell-text {
  display: block;
  min-height: 24px;
  padding: 2px 4px;
  line-height: 20px;
  white-space: pre-wrap;
  word-break: break-word;
}

.merge-list,
.rule-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 8px;
}

.merge-item,
.rule-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 9px;
  border: 1px solid #ebeef5;
  border-radius: 5px;
  background: #fafafa;
  font-size: 12px;
  color: #606266;
}

.table-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}
.table-toolbar :deep(.el-button) {
  margin-left: 0;
}
.toolbar-tip {
  margin-left: auto;
  font-size: 12px;
  color: #909399;
}
.table-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;

  .hint {
    margin: 0;
  }
}
.table-scroll {
  max-height: 300px;
  overflow: auto;
  padding: 0;
}
.editor-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;

  th,
  td {
    padding: 0;
    border: none;
    vertical-align: middle;
    background: transparent;
  }

  :deep(.el-input__wrapper) {
    box-shadow: none !important;
    background: transparent !important;
    padding: 0;
  }

  :deep(.el-input__inner) {
    height: 24px;
    background: transparent !important;
    color: inherit;
    font-weight: inherit;
    text-align: inherit;
  }

  :deep(.table-cell-variable .variable-textarea-input) {
    height: 24px;
    min-height: 24px;
    padding: 0 28px 0 4px;
    border: 0;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    font-size: 12px;
    line-height: 22px;
  }

  :deep(.table-cell-variable .variable-textarea-input:focus) {
    border: 0;
    box-shadow: none;
  }

  :deep(.table-cell-variable .variable-trigger) {
    top: 3px;
    right: 2px;
    padding: 0 4px;
    border: 0;
    background: transparent;
    color: #909399;
  }

  :deep(.table-cell-variable .variable-trigger:hover) {
    color: #409eff;
    background: transparent;
  }

  .cell-selected {
    box-shadow: inset 0 0 0 2px rgba(64, 158, 255, 0.55);
  }
}
.width-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
}

.width-mode {
  width: 78px;
}
.width-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #606266;
}
.width-item :deep(.el-input-number) {
  width: 90px;
}
.grid-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.grid-2 :deep(.el-input-number) {
  width: 100%;
}
.color-input {
  width: 110px;
  margin-left: 8px;
}
</style>
