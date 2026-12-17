<template>
  <div class="element-box" :style="boxStyle" :data-type="element.type" :data-id="element.id">
    <template v-if="element.type === 'text'">
      <span class="text-content">{{ textContent }}</span>
    </template>

    <template v-else-if="element.type === 'placeholder'">
      <span class="text-content">{{ placeholderContent }}</span>
    </template>

    <template v-else-if="element.type === 'richtext'">
      <div class="rich-content" v-html="richContent"></div>
    </template>

    <template v-else-if="element.type === 'image'">
      <img v-if="imageSrc" class="image-content" :src="imageSrc" :alt="(element.props as any).alt || ''" :style="{ objectFit: (element.props as any).objectFit || 'contain' }" />
      <div v-else class="image-empty">
        <span>图片</span>
      </div>
    </template>

    <template v-else-if="element.type === 'imageList'">
      <div v-if="!imageListItems.length" class="image-empty">
        <span>多图片</span>
      </div>
      <div
        v-else
        class="image-list"
        :style="{
          gridTemplateColumns: `repeat(${Math.max(1, Number((element.props as any).columns) || 1)}, minmax(0, 1fr))`,
          gap: `${Math.max(0, Number((element.props as any).gap) || 0)}mm`
        }"
      >
        <div
          v-for="(item, index) in imageListItems"
          :key="index"
          class="image-list-item"
          :style="{ background: imageListShowBackground ? '#fafafa' : 'transparent' }"
        >
          <img
            v-if="item.src"
            :src="item.src"
            :alt="item.alt || ''"
            :style="{ objectFit: imageListFit }"
          />
          <span v-else class="image-list-empty">图片</span>
        </div>
      </div>
    </template>

    <template v-else-if="element.type === 'table' || element.type === 'dynamicTable'">
      <table class="table-content" :style="{ height: (element.props as any).cellHeight > 0 ? 'auto' : '100%' }">
        <colgroup>
          <col v-for="(width, index) in tableColumnWidths" :key="'col-' + index" :style="{ width: width + '%' }" />
        </colgroup>
        <thead v-if="(element.props as any).showHeader">
          <tr>
            <th
              v-for="cell in tableHeaderCells"
              :key="cell.rowIndex + '-' + cell.colIndex"
              :rowspan="cell.rowSpan"
              :colspan="cell.colSpan"
              :style="cell.style"
            >
              {{ previewText(cell.text) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, rowIndex) in tableBodyRows" :key="rowIndex">
            <td
              v-for="cell in row"
              :key="cell.colIndex"
              :rowspan="cell.rowSpan"
              :colspan="cell.colSpan"
              :style="cell.style"
            >
              {{ previewText(cell.text) }}
            </td>
          </tr>
        </tbody>
      </table>
    </template>

    <template v-else-if="element.type === 'divider'">
      <div
        class="divider-content"
        :style="{
          height: Math.max(1, Number((element.props as any).thickness) || 1) + 'px',
          background: (element.props as any).color || '#000000'
        }"
      ></div>
    </template>

    <template v-else-if="element.type === 'spacer'">
      <div class="spacer-content"><span>间隔</span></div>
    </template>

    <template v-else-if="element.type === 'pageBreak'">
      <div class="pagebreak-content"><span>分页符</span></div>
    </template>

    <template v-else-if="element.type === 'pageNumber'">
      <span class="text-content">{{ pageNumberText }}</span>
    </template>

    <template v-else-if="element.type === 'checkbox'">
      <span class="checkbox-content">
        <input type="checkbox" :checked="checkboxChecked" tabindex="-1" />
        <span>{{ previewText((element.props as any).text || '') }}</span>
      </span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type {
  PageNumberProps,
  PlaceholderProps,
  RuntimeTableData,
  TableRuleStyle,
  TemplateElement,
  TextProps
} from '../core/types'
import { elementBoxStyle, escapeHtml, formatBoundValue, getFieldValue, normalizeImageListValue, sanitizeRichText } from '../core/serializer'
import { getEffectiveSpan, getMergeAt, isCoveredByMerge, resolveCellFormat, resolveColumnWidths } from '../core/table'
import { resolveDynamicTable } from '../core/dynamicTable'
import type { DynamicTableProps } from '../core/types'

const props = defineProps<{
  element: TemplateElement
  sampleData: Record<string, any>
  totalPages: number
  /** 当前页页码（1 起），用于页码元素自动计算分页后的当前页码 */
  currentPage?: number
  /** 多页画布中当前页的纵向偏移（mm），用于把设计坐标换算为页内坐标 */
  offsetY?: number
  /** 组合框裁剪样式，超出组合框的部分隐藏 */
  clipStyle?: Record<string, string>
}>()

const VARIABLE_RE = /\{\{\s*([^{}\s]+)\s*\}\}/g

const boxStyle = computed(() => {
  const style = elementBoxStyle(props.element, props.element.y - (props.offsetY || 0))
  if (props.element.type === 'table' || props.element.type === 'dynamicTable') {
    style.padding = 0
    style.borderWidth = '0px'
    style.borderStyle = 'none'
    style.background = 'transparent'
  }
  if (props.element.hidden) {
    style.opacity = 0.25
  }
  if (props.clipStyle) {
    Object.assign(style, props.clipStyle)
  }
  return style
})

function previewText(value: string): string {
  if (!value) return ''
  return value.replace(VARIABLE_RE, (match, key: string) => {
    const fieldValue = getFieldValue(props.sampleData, key)
    if (fieldValue === undefined || fieldValue === null || fieldValue === '') return match
    return formatBoundValue(fieldValue, props.element.binding, props.sampleData, props.element)
  })
}

function previewUrl(value: string): string {
  const text = previewText(value)
  return text.includes('{{') ? '' : text
}

const textContent = computed(() => {
  const el = props.element
  const runtimeText = el.props.__runtimeText
  if (runtimeText !== undefined) return runtimeText
  const text = (el.props as TextProps).text || ''
  const key = el.key || el.binding.key
  if (!text && key) {
    const value = getFieldValue(props.sampleData, key)
    return value === undefined || value === null || value === ''
      ? `{{${key}}}`
      : formatBoundValue(value, el.binding, props.sampleData, el)
  }
  return previewText(text)
})

const placeholderContent = computed(() => {
  const el = props.element
  const runtimeText = el.props.__runtimeText
  if (runtimeText !== undefined) return runtimeText
  const key = el.key || el.binding.key
  if (!key) return (el.props as PlaceholderProps).label || '占位符'
  const value = getFieldValue(props.sampleData, key)
  return value === undefined || value === null || value === ''
    ? `{{${key}}}`
    : formatBoundValue(value, el.binding, props.sampleData, el)
})

const richContent = computed(() => {
  const html = (props.element.props as any).html || ''
  const replaced = html.replace(VARIABLE_RE, (match: string, key: string) => {
    const value = getFieldValue(props.sampleData, key)
    if (value === undefined || value === null || value === '') return match
    return escapeHtml(formatBoundValue(value, props.element.binding, props.sampleData, props.element))
  })
  return sanitizeRichText(replaced)
})

const imageSrc = computed(() => {
  const el = props.element
  const src = (el.props as any).src || ''
  if (src) return previewUrl(src)
  const key = el.key || el.binding.key
  if (!key) return ''
  const value = getFieldValue(props.sampleData, key)
  return value === undefined || value === null || value === ''
    ? ''
    : formatBoundValue(value, el.binding, props.sampleData, el)
})

const imageListItems = computed(() => {
  const el = props.element
  const key = el.key || el.binding.key
  const items = key ? normalizeImageListValue(getFieldValue(props.sampleData, key)) : (el.props as any).images || []
  return items
    .map((item: any) => ({ ...item, src: previewUrl(item.src || '') }))
    .filter((item: any) => Boolean(item.src))
})

const imageListFit = computed(() =>
  (props.element.props as any).objectFit === 'cover' ? 'cover' : 'contain'
)

const imageListShowBackground = computed(
  () => (props.element.props as any).showBackground !== false
)

const pageNumberText = computed(() => {
  const el = props.element
  const pageProps = el.props as PageNumberProps
  const total = Math.max(1, props.totalPages)
  if (pageProps.hideSinglePage && total <= 1) return ''
  const start = Math.max(1, Number(pageProps.startPage) || 1)
  const current = Math.max(1, Number(props.currentPage) || 1)
  const page = start + current - 1
  if (pageProps.format === 'X/Y') return `${page}/${total}`
  if (pageProps.format === '第X页') return `第${page}页`
  return `第${page}页/共${total}页`
})

const checkboxChecked = computed(() => {
  const el = props.element
  const key = el.key || el.binding.key
  if (!key) return false
  return Boolean(getFieldValue(props.sampleData, key))
})

interface RenderCell {
  text: string
  rowIndex: number
  colIndex: number
  rowSpan: number
  colSpan: number
  style: Record<string, any>
}

const runtimeTableResult = computed<RuntimeTableData | null>(() => {
  return (props.element.props.__runtimeTable as RuntimeTableData | undefined) || null
})

const dynamicTableResult = computed(() => {
  if (props.element.type !== 'dynamicTable') return null
  if (runtimeTableResult.value) return runtimeTableResult.value
  const el = props.element
  const key = el.key || el.binding.key
  return resolveDynamicTable(
    el.props as DynamicTableProps,
    key ? getFieldValue(props.sampleData, key) : undefined,
    props.sampleData,
    { fallbackToSample: true }
  )
})

const tableHeaders = computed(() => {
  if (runtimeTableResult.value) return runtimeTableResult.value.headers
  if (dynamicTableResult.value) return dynamicTableResult.value.headers
  const p = props.element.props as any
  const headers: string[] = p.headers || []
  const rows: string[][] = p.rows || []
  const count = Math.max(1, headers.length, ...rows.map(row => (row || []).length))
  return Array.from({ length: count }, (_, index) => headers[index] ?? '')
})

const tableRows = computed(() => {
  if (runtimeTableResult.value) return runtimeTableResult.value.rows
  if (dynamicTableResult.value) return dynamicTableResult.value.rows
  const p = props.element.props as any
  const count = tableHeaders.value.length
  return (p.rows || []).map((row: string[]) => Array.from({ length: count }, (_, index) => row?.[index] ?? ''))
})

const tableRowOffset = computed(() => Number(runtimeTableResult.value?.rowOffset) || 0)

const tableColumnCount = computed(() => tableHeaders.value.length)

const tableColumnWidths = computed(() => {
  const p = props.element.props as any
  return resolveColumnWidths(p, tableColumnCount.value, props.element.width)
})

function cellStyle(
  section: 'header' | 'body',
  rowIndex: number,
  colIndex: number,
  colSpan: number,
  ruleStyle: TableRuleStyle
): Record<string, any> {
  const p = props.element.props as any
  const isHeader = section === 'header'
  const columnCount = tableColumnCount.value
  const borderWidth = Math.max(0, Number(p.borderWidth ?? 1))
  const borderStyleValue = ['solid', 'dashed', 'dotted', 'none'].includes(p.borderStyle) ? p.borderStyle : 'solid'
  const borderColor = ruleStyle.borderColor || (isHeader ? p.headerBorderColor || p.borderColor : p.borderColor) || '#333333'
  const border = `${borderWidth}px ${borderStyleValue} ${borderColor}`
  const showSides = p.showSideBorders !== false
  const isLeftEdge = colIndex === 0
  const isRightEdge = colIndex + colSpan - 1 >= columnCount - 1

  return {
    borderTop: border,
    borderBottom: border,
    borderLeft: showSides || !isLeftEdge ? border : 'none',
    borderRight: showSides || !isRightEdge ? border : 'none',
    padding: `${p.cellPadding ?? 2}px`,
    height: p.cellHeight > 0 ? `${p.cellHeight}px` : undefined,
    textAlign: ruleStyle.textAlign || (isHeader ? p.headerTextAlign : p.cellTextAlign) || (isHeader ? 'center' : 'left'),
    fontWeight: ruleStyle.fontWeight ?? (isHeader ? Number(p.headerFontWeight ?? 700) : 400),
    background: ruleStyle.background || (isHeader ? p.headerBg || '#f2f3f5' : p.cellBg || 'transparent'),
    color: ruleStyle.color || (isHeader ? p.headerColor || '#000000' : 'inherit'),
    wordBreak: 'break-word' as const,
    whiteSpace: 'pre-wrap' as const
  }
}

function buildCells(section: 'header' | 'body', values: string[], rowIndex: number, maxRows: number): RenderCell[] {
  const p = props.element.props as any
  const columnCount = tableColumnCount.value
  const cells: RenderCell[] = []

  values.forEach((value, colIndex) => {
    if (isCoveredByMerge(p.merges, section, rowIndex, colIndex)) return
    const merge = getMergeAt(p.merges, section, rowIndex, colIndex)
    const span = merge ? getEffectiveSpan(merge, rowIndex, colIndex, maxRows, columnCount) : { rowSpan: 1, colSpan: 1 }
    const format = resolveCellFormat(p.styleRules, props.sampleData, section, rowIndex, colIndex, value)
    cells.push({
      text: format.text,
      rowIndex,
      colIndex,
      rowSpan: span.rowSpan,
      colSpan: span.colSpan,
      style: cellStyle(section, rowIndex, colIndex, span.colSpan, format.style)
    })
  })

  return cells
}

const tableHeaderCells = computed(() => buildCells('header', tableHeaders.value, 0, 1))
const tableBodyRows = computed(() =>
  tableRows.value.map((row, rowIndex) =>
    buildCells(
      'body',
      row,
      rowIndex + tableRowOffset.value,
      tableRowOffset.value + tableRows.value.length
    )
  )
)
</script>

<style scoped lang="scss">
.element-box {
  cursor: move;
  user-select: none;

  &[data-type='divider'] {
    display: flex;
    align-items: center;
  }

  .text-content {
    display: block;
    width: 100%;
    height: 100%;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .rich-content {
    width: 100%;
    height: 100%;
    white-space: pre-wrap;
    word-break: break-word;

    :deep(p) {
      margin: 0;
    }
  }

  .image-content {
    display: block;
    width: 100%;
    height: 100%;
  }

  .image-empty {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    border: 1px dashed #c0c4cc;
    color: #909399;
    font-size: 12px;
    background: #fafafa;
  }

  .image-list {
    display: grid;
    width: 100%;
    height: 100%;
    grid-auto-rows: minmax(0, 1fr);
  }

  .image-list-item {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: #fafafa;

    img {
      display: block;
      width: 100%;
      height: 100%;
    }
  }

  .image-list-empty {
    color: #909399;
    font-size: 12px;
  }

  .table-content {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: inherit;
    color: inherit;
    font-family: inherit;
  }

  .divider-content {
    width: 100%;
    min-height: 1px;
    flex-shrink: 0;
  }

  .spacer-content {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 1px dashed #c0c4cc;
    background: repeating-linear-gradient(
      45deg,
      rgba(144, 147, 153, 0.08) 0,
      rgba(144, 147, 153, 0.08) 4px,
      transparent 4px,
      transparent 8px
    );
    color: #a8abb2;
    font-size: 10px;
    user-select: none;
  }

  .pagebreak-content {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    gap: 6px;
    color: #e6a23c;
    font-size: 10px;
    user-select: none;

    &::before,
    &::after {
      content: '';
      flex: 1;
      border-top: 1px dashed currentColor;
    }

    span {
      flex-shrink: 0;
    }
  }

  .checkbox-content {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 100%;

    input {
      width: 12px;
      height: 12px;
      margin: 0;
    }
  }
}
</style>
