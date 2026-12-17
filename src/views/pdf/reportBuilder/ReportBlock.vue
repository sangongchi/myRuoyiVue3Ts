<template>
  <div
    class="report-comp"
    :class="{ sel: selected && !measure, measure }"
    :data-id="comp.id"
    :data-measure-id="measure ? comp.id : undefined"
    @click.stop="!measure && emit('select', comp.id)"
  >
    <div v-if="!measure" class="comp-actions">
      <button @click.stop="emit('move-up')" :disabled="index === 0" title="上移">&#9650;</button>
      <button @click.stop="emit('move-down')" title="下移">&#9660;</button>
      <button @click.stop="emit('duplicate', comp.id)" title="复制">&#9112;</button>
      <button class="del" @click.stop="emit('delete', comp.id)" title="删除">&#10005;</button>
    </div>

    <div v-if="comp.type === 'heading'" class="ch" :style="compStyle(comp)">{{ renderTemplate((comp.props as any).text, dataContext) }}</div>

    <div v-else-if="comp.type === 'subheading'" class="csh" :style="compStyle(comp)">{{ renderTemplate((comp.props as any).text, dataContext) }}</div>

    <div v-else-if="comp.type === 'text'" class="ct" :style="compStyle(comp)">{{ renderTemplate((comp.props as any).text, dataContext) }}</div>

    <div v-else-if="comp.type === 'divider'" class="cd"><hr :style="dividerStyle(comp)" /></div>

    <div v-else-if="comp.type === 'image'" class="ci" :style="{ textAlign: (comp.style as any).align || 'center' }">
      <img
        v-if="renderTemplate((comp.props as any).src, dataContext)"
        :src="renderTemplate((comp.props as any).src, dataContext)"
        :alt="renderTemplate((comp.props as any).alt, dataContext)"
        :style="{ width: (comp.props as any).width + '%', borderRadius: ((comp.style as any).radius || 8) + 'px' }"
      />
      <div v-else class="ph">{{ renderTemplate((comp.props as any).alt || '图片', dataContext) }}</div>
    </div>

    <div v-else-if="comp.type === 'table'" class="ctable" :style="tableWrapStyle(comp)">
      <table :style="tableInlineStyle(comp)">
        <thead>
          <tr>
            <th v-for="(hdr, hi) in (comp.props as any).headers" :key="hi" :style="thStyle(comp)">
              {{ renderTemplate(hdr, dataContext) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, ri) in (comp.props as any).rows"
            :key="ri"
            :class="{ striped: (comp.style as any).striped !== false && ri % 2 === 1 }"
            :style="rowStyle(comp, ri)"
          >
            <td v-for="(cell, ci) in row" :key="ci" :style="tdStyle(comp)">
              {{ renderTemplate(cell, dataContext) }}
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="tableDsType(comp) === 'api'" class="ds-badge">
        <span class="ds-dot"></span> 接口数据
        <span v-if="(comp.props as any).dataSource?.loading" class="ds-loading">加载中...</span>
        <span v-else-if="(comp.props as any).dataSource?.error" class="ds-err-badge">错误</span>
      </div>
    </div>

    <div v-else-if="comp.type === 'chart'" class="cc" :style="chartWrapStyle(comp)">
      <div v-if="measure" class="ccont chart-measure" :style="{ height: chartHeight(comp) + 'px' }"></div>
      <div v-else class="ccont" :id="'chart-' + comp.id" :style="{ height: chartHeight(comp) + 'px' }"></div>
      <div v-if="chartDsType(comp) === 'api'" class="ds-badge">
        <span class="ds-dot"></span> 接口数据
      </div>
    </div>

    <div v-else-if="comp.type === 'pagebreak'" class="cpb">
      <div class="cpb-inner">--- 分页符 ---</div>
    </div>

    <div v-else-if="comp.type === 'blankpage'" class="cpb">
      <div class="cpb-inner">--- 空白页 ---</div>
    </div>

    <div v-else-if="comp.type === 'spacer'" class="csp">
      <div class="sp-block" :style="{ height: ((comp.props as any).height || 40) + 'px' }"></div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { DataContext, ReportComponent } from './types'
import { dividerStyle, layoutCss, renderTemplate, textStyle } from './utils'

withDefaults(
  defineProps<{
    comp: ReportComponent
    index: number
    selected?: boolean
    measure?: boolean
    dataContext?: DataContext
  }>(),
  {
    selected: false,
    measure: false,
    dataContext: () => ({}),
  }
)

const emit = defineEmits<{
  (e: 'select', id: string): void
  (e: 'delete', id: string): void
  (e: 'duplicate', id: string): void
  (e: 'move-up'): void
  (e: 'move-down'): void
}>()

function compStyle(comp: ReportComponent): Record<string, string> {
  const extra: Record<string, string> = {}
  const layout = layoutCss(comp.style as any)
  if (layout) {
    layout.split(';').forEach((pair) => {
      const [key, value] = pair.split(':').map((item) => item.trim())
      if (key && value) extra[key] = value
    })
  }
  return { ...textStyle(comp), ...extra }
}

function tableWrapStyle(comp: ReportComponent): Record<string, string> {
  const s = comp.style as any
  return {
    paddingTop: (s.paddingTop || 8) + 'px',
    paddingRight: (s.paddingRight || 24) + 'px',
    paddingBottom: (s.paddingBottom || 8) + 'px',
    paddingLeft: (s.paddingLeft || 24) + 'px',
    marginTop: (s.marginTop || 0) + 'px',
    marginBottom: (s.marginBottom || 0) + 'px',
    borderRadius: (s.borderRadius || 0) + 'px',
    overflow: 'hidden',
  }
}

function tableInlineStyle(comp: ReportComponent): Record<string, string> {
  const s = comp.style as any
  return { fontSize: (s.tableFontSize || 13) + 'px' }
}

function thStyle(comp: ReportComponent): Record<string, string> {
  const s = comp.style as any
  return {
    background: s.thBg || '#4f6ef7',
    color: s.thColor || '#ffffff',
    borderColor: s.borderColor || '#e2e5ec',
    textAlign: s.headerAlign || 'center',
    padding: s.cellPadding || '8px 12px',
  }
}

function tdStyle(comp: ReportComponent): Record<string, string> {
  const s = comp.style as any
  return {
    borderColor: s.borderColor || '#e2e5ec',
    textAlign: s.cellAlign || 'left',
    padding: s.cellPadding || '8px 12px',
  }
}

function rowStyle(comp: ReportComponent, rowIndex: number): Record<string, string> {
  const s = comp.style as any
  if (s.striped !== false && rowIndex % 2 === 1) {
    return { background: s.stripeBg || '#f8f9fb' }
  }
  return {}
}

function chartWrapStyle(comp: ReportComponent): Record<string, string> {
  const s = comp.style as any
  return {
    paddingTop: (s.paddingTop || 12) + 'px',
    paddingRight: (s.paddingRight || 24) + 'px',
    paddingBottom: (s.paddingBottom || 12) + 'px',
    paddingLeft: (s.paddingLeft || 24) + 'px',
    background: s.chartBg || '#ffffff',
    borderRadius: (s.borderRadius || 0) + 'px',
  }
}

function chartHeight(comp: ReportComponent): number {
  return Number((comp.style as any).chartHeight || 280)
}

function tableDsType(comp: ReportComponent): string {
  return (comp.props as any).dataSource?.type || 'manual'
}

function chartDsType(comp: ReportComponent): string {
  return (comp.props as any).dataSource?.type || 'manual'
}
</script>

<style scoped>
.report-comp {
  position: relative;
  display: flow-root;
  transition: all 0.15s;
  cursor: move;
  border: 1px solid transparent;
}
.report-comp:not(.measure):hover {
  border-color: var(--border);
}
.report-comp.sel {
  border-color: var(--accent) !important;
  background: var(--accent-lt);
}
.report-comp.measure {
  cursor: default;
  border-color: transparent !important;
  background: transparent !important;
}
.comp-actions {
  position: absolute;
  top: -13px;
  right: 6px;
  display: none;
  gap: 2px;
  background: var(--bg-pri);
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  padding: 2px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
  z-index: 10;
}
.report-comp:hover .comp-actions,
.report-comp.sel .comp-actions {
  display: flex;
}
.comp-actions button {
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  border-radius: 4px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--txt-sec);
  font-size: 12px;
}
.comp-actions button:hover {
  background: var(--bg-ter);
  color: var(--txt-pri);
}
.comp-actions .del:hover {
  background: rgba(239, 68, 68, 0.1);
  color: var(--err);
}

.ch { font-size: 22px; font-weight: 700; line-height: 1.4; }
.csh { font-size: 16px; font-weight: 600; line-height: 1.4; }
.ct { font-size: 14px; line-height: 1.8; }
.cd { padding: 8px 24px; }
.cd hr { border: none; background: var(--border); height: 1px; }
.ci { text-align: center; }
.ci img { max-width: 100%; border-radius: 8px; }
.ci .ph {
  width: 100%;
  height: 140px;
  background: var(--bg-ter);
  border: 1px dashed var(--border);
  border-radius: var(--r-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--txt-ter);
  font-size: 12px;
}
.ctable table { width: 100%; border-collapse: collapse; }
.ctable th, .ctable td { border: 1px solid var(--border); }
.ctable th { font-weight: 600; }
.ctable tr.striped { background: var(--bg-ter); }
.ctable tr:hover { background: var(--accent-lt); }
.cc .ccont { width: 100%; border-radius: var(--r-sm); }
.cc .chart-measure { background: var(--bg-ter); border: 1px dashed var(--border); }
.cpb { padding: 6px 24px; }
.cpb-inner {
  border: 1px dashed var(--accent);
  padding: 4px;
  text-align: center;
  font-size: 11px;
  color: var(--accent);
  border-radius: 4px;
}
.csp .sp-block {
  background: repeating-linear-gradient(45deg, transparent, transparent 5px, rgba(79, 110, 247, 0.05) 5px, rgba(79, 110, 247, 0.05) 10px);
  border: 1px dashed var(--border);
  border-radius: var(--r-sm);
}

.ds-badge {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  padding: 4px 10px;
  background: var(--accent-lt);
  border-radius: var(--r-sm);
  font-size: 11px;
  color: var(--accent);
}
.ds-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
  animation: pulse 2s infinite;
}
.ds-loading { color: var(--warn); }
.ds-err-badge { color: var(--err); font-weight: 600; }
@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}
</style>
