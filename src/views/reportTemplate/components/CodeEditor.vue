<template>
  <div ref="hostRef" class="code-editor" :style="{ height: resolvedHeight }"></div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { basicSetup } from 'codemirror'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, placeholder as placeholderExtension } from '@codemirror/view'
import { javascript } from '@codemirror/lang-javascript'

const props = withDefaults(
  defineProps<{
    modelValue: string
    height?: string | number
    readonly?: boolean
    placeholder?: string
  }>(),
  {
    height: '140px',
    readonly: false,
    placeholder: ''
  }
)
const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void
  (event: 'change'): void
}>()

const hostRef = ref<HTMLElement | null>(null)
const readonlyCompartment = new Compartment()
let view: EditorView | null = null

const resolvedHeight = computed(() =>
  typeof props.height === 'number' ? `${props.height}px` : props.height
)

const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    border: '1px solid #dcdfe6',
    borderRadius: '4px',
    backgroundColor: '#ffffff',
    fontSize: '12px'
  },
  '&.cm-focused': {
    outline: 'none',
    borderColor: '#409eff'
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'Consolas, Monaco, "Courier New", monospace',
    lineHeight: '1.5'
  },
  '.cm-gutters': {
    backgroundColor: '#f7f8fa',
    color: '#a8abb2',
    borderRight: '1px solid #ebeef5'
  },
  '.cm-activeLine': {
    backgroundColor: '#f5f9ff'
  },
  '.cm-activeLineGutter': {
    backgroundColor: '#ecf5ff'
  }
})

function buildExtensions() {
  return [
    basicSetup,
    javascript(),
    EditorView.lineWrapping,
    editorTheme,
    placeholderExtension(props.placeholder || ''),
    readonlyCompartment.of(EditorState.readOnly.of(props.readonly)),
    EditorView.updateListener.of(update => {
      if (update.docChanged) emit('update:modelValue', update.state.doc.toString())
    }),
    EditorView.domEventHandlers({
      blur: () => emit('change')
    })
  ]
}

onMounted(() => {
  if (!hostRef.value) return
  view = new EditorView({
    state: EditorState.create({
      doc: props.modelValue || '',
      extensions: buildExtensions()
    }),
    parent: hostRef.value
  })
})

watch(
  () => props.modelValue,
  value => {
    if (!view) return
    const current = view.state.doc.toString()
    if (current === (value || '')) return
    view.dispatch({
      changes: { from: 0, to: current.length, insert: value || '' }
    })
  }
)

watch(
  () => props.readonly,
  value => {
    view?.dispatch({
      effects: readonlyCompartment.reconfigure(EditorState.readOnly.of(value))
    })
  }
)

onBeforeUnmount(() => {
  view?.destroy()
  view = null
})
</script>

<style scoped lang="scss">
.code-editor {
  width: 100%;
  min-width: 0;
  overflow: hidden;

  :deep(.cm-editor) {
    height: 100%;
  }

  :deep(.cm-scroller) {
    min-height: 0;
  }
}
</style>
