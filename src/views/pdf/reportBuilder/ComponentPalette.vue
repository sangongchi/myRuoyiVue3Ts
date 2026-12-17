<template>
  <div class="palette">
    <div class="palette-header">组件库</div>
    <div class="palette-scroll">
      <div v-for="group in groups" :key="group.name" class="palette-group">
        <div class="palette-group-title">{{ group.name }}</div>
        <div class="palette-grid">
          <div
            v-for="item in group.items"
            :key="item.type"
            class="palette-item"
            draggable="true"
            :title="'拖入画布添加' + item.label"
            @dragstart="onDragStart($event, item.type)"
            @dragend="onDragEnd"
          >
            <span class="palette-icon" v-html="item.icon"></span>
            <span class="palette-label">{{ item.label }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import type { CompType, PaletteItem } from './types'
import { PALETTE } from './utils'
import { useReportBuilderStore } from './store'

const store = useReportBuilderStore()

const groups = computed(() => {
  const map = new Map<string, PaletteItem[]>()
  for (const item of PALETTE) {
    if (!map.has(item.group)) map.set(item.group, [])
    map.get(item.group)!.push(item)
  }
  return Array.from(map.entries()).map(([name, items]) => ({ name, items }))
})

function onDragStart(evt: DragEvent, type: CompType) {
  store.setDragging(true)
  evt.dataTransfer!.effectAllowed = 'copy'
  evt.dataTransfer!.setData('text/plain', type)
}

function onDragEnd() {
  store.setDragging(false)
}
</script>

<style scoped>
.palette {
  width: 230px;
  background: var(--bg-sec);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  flex-shrink: 0;
}
.palette-header {
  padding: 14px 16px;
  font-weight: 600;
  font-size: 12px;
  color: var(--txt-sec);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  border-bottom: 1px solid var(--border);
}
.palette-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 8px 10px 14px;
}
.palette-group + .palette-group {
  margin-top: 12px;
}
.palette-group-title {
  margin: 4px 2px 6px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.5px;
  color: var(--txt-ter);
}
.palette-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.palette-item {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 7px;
  min-height: 30px;
  padding: 5px 7px;
  border-radius: var(--r-sm);
  background: var(--bg-pri);
  border: 1px solid var(--border);
  cursor: grab;
  transition: all 0.16s;
  user-select: none;
}
.palette-item:hover {
  border-color: var(--accent);
  background: var(--accent-lt);
  transform: translateY(-1px);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
}
.palette-item:active {
  cursor: grabbing;
  transform: scale(0.97);
}
.palette-icon {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  background: var(--bg-ter);
  color: var(--accent);
}
.palette-icon :deep(svg) {
  width: 14px;
  height: 14px;
}
.palette-label {
  font-size: 11px;
  font-weight: 500;
  color: var(--txt-sec);
  white-space: nowrap;
}
</style>
