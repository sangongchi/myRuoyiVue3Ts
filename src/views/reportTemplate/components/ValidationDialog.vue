<template>
  <el-dialog v-model="visible" :title="title" width="560px" append-to-body class="validation-dialog">
    <div class="validation-summary">
      <el-tag v-if="errorCount > 0" type="danger" size="small" effect="plain">{{ errorCount }} 个错误</el-tag>
      <el-tag v-if="warningCount > 0" type="warning" size="small" effect="plain">{{ warningCount }} 个警告</el-tag>
      <span v-if="issues.length === 0" class="empty-text">未发现问题</span>
    </div>

    <div v-if="issues.length > 0" class="issue-list">
      <div
        v-for="(issue, index) in issues"
        :key="index"
        class="issue-item"
        :class="issue.level"
        @click="selectIssue(issue)"
      >
        <el-icon class="issue-icon">
          <CircleClose v-if="issue.level === 'error'" />
          <Warning v-else />
        </el-icon>
        <div class="issue-content">
          <div class="issue-message">{{ issue.message }}</div>
          <div class="issue-level">{{ issue.level === 'error' ? '错误' : '警告' }}</div>
        </div>
      </div>
    </div>

    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { CircleClose, Warning } from '@element-plus/icons-vue'
import type { ValidationIssue } from '../core/types'

const props = defineProps<{
  modelValue: boolean
  title: string
  issues: ValidationIssue[]
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'select', issue: ValidationIssue): void
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value)
})

const errorCount = computed(() => props.issues.filter(issue => issue.level === 'error').length)
const warningCount = computed(() => props.issues.filter(issue => issue.level === 'warning').length)

function selectIssue(issue: ValidationIssue) {
  emit('select', issue)
  visible.value = false
}
</script>

<style scoped lang="scss">
.validation-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.empty-text {
  font-size: 12px;
  color: #909399;
}
.issue-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 52vh;
  overflow: auto;
}
.issue-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 6px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: border-color 0.15s;
}
.issue-item:hover {
  border-color: #c6e2ff;
}
.issue-item.error {
  background: #fef0f0;
  color: #c45656;
}
.issue-item.warning {
  background: #fdf6ec;
  color: #b88230;
}
.issue-icon {
  margin-top: 1px;
  flex-shrink: 0;
}
.issue-content {
  min-width: 0;
}
.issue-message {
  font-size: 13px;
  line-height: 1.5;
  word-break: break-word;
}
.issue-level {
  margin-top: 2px;
  font-size: 11px;
  opacity: 0.7;
}
</style>
