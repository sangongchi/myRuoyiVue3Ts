<template>
  <aside class="palette p-8px">
    <div v-if="store.customComponents.length" class="palette-section custom-section">
      <div class="section-title">
        <span>自定义组件</span>
        <span class="section-tip">拖入画布 / 双击添加</span>
      </div>
      <div class="element-grid custom-grid">
        <div
          v-for="component in store.customComponents"
          :key="component.id"
          class="element-item custom-item"
          draggable="true"
          :title="`${component.name}：${component.elementCount} 个元素`"
          @dragstart="onCustomDragStart(component.id, $event)"
          @dblclick="store.addCustomComponent(component.id)"
        >
          <span class="element-label" :title="component.name">{{ component.name }}</span>
          <button
            class="custom-remove"
            type="button"
            title="删除自定义组件"
            @click.stop="onCustomRemove(component.id)"
            @dblclick.stop
          >
            ×
          </button>
        </div>
      </div>
    </div>

    <div class="palette-section">
      <div class="section-title">
        <span>元素</span>
        <span class="section-tip">拖入画布 / 双击添加</span>
      </div>
      <div class="element-groups">
        <div v-for="group in elementGroups" :key="group.key" class="element-group">
          <div class="element-group-title">{{ group.label }}</div>
          <div class="element-grid">
            <div
              v-for="preset in group.items"
              :key="preset.type"
              class="element-item"
              draggable="true"
              :title="
                preset.type === 'pageBreak'
                  ? '分页符：拖拽到需要分页的位置'
                  : `${preset.label}：拖拽到画布或双击添加`
              "
              @dragstart="onElementDragStart(preset.type, $event)"
              @dblclick="onElementAdd(preset.type)"
            >
              <span class="element-icon" v-html="preset.icon"></span>
              <span class="element-label">{{ preset.label }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <el-divider class="palette-divider" />

    <div class="palette-section field-section">
      <div class="section-title">
        <span>字段字典</span>
        <el-button link type="primary" size="small" @click="emit('open-dictionary')">管理</el-button>
      </div>
      <el-input v-model="keyword" size="small" clearable placeholder="搜索字段" />
      <div class="field-list">
        <div
          v-for="field in filteredFields"
          :key="field.key"
          class="field-item"
          draggable="true"
          :title="`${field.label}（${field.key}）`"
          @dragstart="onFieldDragStart(field.key, $event)"
          @dblclick="store.addFieldElement(field.key)"
        >
          <span class="field-label">{{ field.pathLabel || field.label }}</span>
          <span class="field-key">{{ field.key }}</span>
        </div>
        <el-empty v-if="filteredFields.length === 0" :image-size="48" description="暂无字段">
          <el-button size="small" @click="emit('open-dictionary')">导入 JSON 字典</el-button>
        </el-empty>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { ELEMENT_PRESETS } from '../core/constants'
import type { ElementType } from '../core/types'
import { useReportTemplateStore } from '../store'

const emit = defineEmits<{ (event: 'open-dictionary'): void }>()

const store = useReportTemplateStore()
const keyword = ref('')

const CONTENT_TYPES: ElementType[] = ['text', 'placeholder', 'richtext', 'image', 'imageList', 'table', 'dynamicTable', 'checkbox', 'pageNumber']
const LAYOUT_TYPES: ElementType[] = ['divider', 'spacer']

const elementGroups = computed(() => [
  {
    key: 'content',
    label: '内容',
    items: ELEMENT_PRESETS.filter(preset => CONTENT_TYPES.includes(preset.type))
  },
  {
    key: 'layout',
    label: '布局',
    items: ELEMENT_PRESETS.filter(preset => LAYOUT_TYPES.includes(preset.type))
  }
])

const filteredFields = computed(() => {
  const text = keyword.value.trim().toLowerCase()
  if (!text) return store.availableFields
  return store.availableFields.filter(field => field.label.toLowerCase().includes(text) || field.key.toLowerCase().includes(text))
})

function onElementDragStart(type: ElementType, event: DragEvent) {
  event.dataTransfer?.setData('text/plain', `element:${type}`)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

function onElementAdd(type: ElementType) {
  if (type === 'pageBreak') {
    store.insertPageBreak()
    return
  }
  store.addElement(type)
}

function onFieldDragStart(key: string, event: DragEvent) {
  event.dataTransfer?.setData('text/plain', `field:${key}`)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

function onCustomDragStart(id: string, event: DragEvent) {
  event.dataTransfer?.setData('text/plain', `custom:${id}`)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy'
}

async function onCustomRemove(id: string) {
  try {
    await ElMessageBox.confirm('删除后不会影响画布中已经插入的元素，是否继续？', '删除自定义组件', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消'
    })
    store.removeCustomComponent(id)
  } catch {
    // 用户取消
  }
}
</script>

<style scoped lang="scss">
.palette {
  width: 220px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: #fff;
  border-right: 1px solid #e4e7ed;
  overflow: hidden;

  .palette-section {
    padding: 6px;
  }

  .field-section {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;

    .field-list {
      flex: 1;
      min-height: 0;
      overflow: auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-right: 2px;

      .field-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 7px 9px;
        border: 1px solid #ebeef5;
        border-radius: 5px;
        cursor: grab;
        font-size: 12px;
        background: #fafafa;

        &:hover {
          border-color: #409eff;
          background: #ecf5ff;
        }

        .field-label {
          color: #303133;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .field-key {
          flex-shrink: 0;
          max-width: 92px;
          overflow: hidden;
          text-overflow: ellipsis;
          color: #a8abb2;
          font-family: Consolas, Monaco, monospace;
          font-size: 10px;
        }
      }
    }
  }

  .section-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 13px;
    font-weight: 600;
    color: #303133;
    margin-bottom: 10px;

    .section-tip {
      font-size: 11px;
      font-weight: 400;
      color: #a8abb2;
    }
  }

  .element-groups {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .element-group-title {
    margin: 0 0 6px 2px;
    color: #909399;
    font-size: 11px;
    line-height: 1;
  }

  .element-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;

    .element-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      height: 50px;
      padding: 4px 2px;
      border: 1px solid #e4e7ed;
      border-radius: 6px;
      cursor: grab;
      color: #606266;
      background: #fff;
      box-shadow: 0 1px 0 rgba(15, 23, 42, 0.02);
      transition: border-color 0.15s, color 0.15s, background-color 0.15s, box-shadow 0.15s, transform 0.15s;

      &:hover {
        border-color: #409eff;
        color: #409eff;
        background: #f5f9ff;
        box-shadow: 0 4px 10px rgba(64, 158, 255, 0.12);
        transform: translateY(-1px);
      }

      &:active {
        cursor: grabbing;
        transform: translateY(0);
      }

      .element-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 22px;
        border-radius: 6px;
        color: #409eff;
        background: #ecf5ff;

        :deep(svg) {
          width: 14px;
          height: 14px;
        }
      }

      .element-label {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 10px;
        font-weight: 500;
        line-height: 1.15;
      }
    }
  }

  .custom-section {
    padding-top: 0;

    .section-title {
      margin-bottom: 6px;
    }
  }

  .custom-grid {
    max-height: 92px;
    gap: 4px;
    overflow-y: auto;
    padding-right: 2px;
    padding-top: 4px;
  }

  .custom-grid .custom-item {
    position: relative;
    height: 28px;
    gap: 0;
    align-items: flex-start;
    justify-content: center;
    padding: 3px 16px 3px 6px;
    border-radius: 5px;

    .element-label {
      width: 100%;
      text-align: left;
      font-size: 10px;
      line-height: 1.1;
    }

    .custom-remove {
      position: absolute;
      top: 4px;
      right: 3px;
      width: 16px;
      height: 16px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      color: #909399;
      background: transparent;
      cursor: pointer;
      font-size: 13px;
      line-height: 16px;
      opacity: 0;
      transition: opacity 0.15s, color 0.15s, background-color 0.15s;
    }

    &:hover .custom-remove {
      opacity: 1;
    }

    .custom-remove:hover {
      color: #fff;
      background: #f56c6c;
    }
  }

  .palette-divider {
    margin: 0 12px;
    width: auto;
  }
}
</style>
