import type {
  ElementBinding,
  ElementProps,
  ElementStyle,
  ElementType,
  FieldDictionary,
  ReportTemplate,
  TableProps,
  TemplateElement,
  TemplateSettings
} from './types'
import { createDefaultSettings, createDefaultStyle, ELEMENT_LABELS, ELEMENT_PRESETS, TEMPLATE_VERSION } from './constants'

let seq = 0

export function uid(prefix = 'el'): string {
  seq += 1
  return `${prefix}_${Date.now().toString(36)}_${seq}`
}

export function createBinding(): ElementBinding {
  return { key: '', format: '', defaultValue: '', code: '' }
}

function createTableProps(): TableProps {
  return {
    headers: ['项目', '结果', '备注'],
    rows: [
      ['示例项目', '阴性', ''],
      ['示例项目', '阳性', '']
    ],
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
    columnWidths: [34, 33, 33]
  }
}

function createProps(type: ElementType): ElementProps {
  switch (type) {
    case 'text':
      return { text: '请输入文字，可插入 {{字段名}}' }
    case 'placeholder':
      return { label: '占位符' }
    case 'richtext':
      return { html: '<p>请输入富文本内容</p>' }
    case 'image':
      return { src: '', alt: '图片', objectFit: 'contain' }
    case 'imageList':
      return { images: [], columns: 2, gap: 2, objectFit: 'contain', showBackground: true }
    case 'table':
      return createTableProps()
    case 'dynamicTable':
      return {
        ...createTableProps(),
        headers: ['项目', '结果', '备注'],
        rows: [['', '', '']],
        tableColumns: [],
        transformCode: '',
        firstRowAsHeader: true,
        headerKey: '',
        headerTransformCode: '',
        repeatHeader: true
      }
    case 'divider':
      return { thickness: 1, color: '#000000' }
    case 'pageNumber':
      return { format: '第X页/共Y页', startPage: 1, hideSinglePage: false }
    case 'checkbox':
      return { text: '复选框' }
    case 'spacer':
    case 'pageBreak':
      return {}
    default:
      return {}
  }
}

export function createElement(type: ElementType, x = 10, y = 10, key = ''): TemplateElement {
  const preset = ELEMENT_PRESETS.find(item => item.type === type) ?? ELEMENT_PRESETS[0]
  return {
    id: uid(),
    type,
    name: ELEMENT_LABELS[type],
    key,
    x: round(x),
    y: round(y),
    width: preset.width,
    height: preset.height,
    z: 1,
    rotate: 0,
    hidden: false,
    locked: false,
    style: createDefaultStyle(),
    binding: { ...createBinding(), key },
    props: createProps(type)
  }
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

export function cloneElement(source: TemplateElement, offset = 5): TemplateElement {
  const clone = JSON.parse(JSON.stringify(source)) as TemplateElement
  clone.id = uid()
  clone.x = round(clone.x + offset)
  clone.y = round(clone.y + offset)
  clone.name = source.name
  clone.groupId = undefined
  return clone
}

export function createDefaultTemplate(settings?: Partial<TemplateSettings>): ReportTemplate {
  return {
    version: TEMPLATE_VERSION,
    settings: { ...createDefaultSettings(), ...settings },
    elements: [],
    groups: {},
    variables: []
  }
}

/** 生成一份可直接预览的示例模板（A4 纵向坐标） */
export function createExampleTemplate(dictionary: FieldDictionary): ReportTemplate {
  const base = createDefaultTemplate({
    name: '病理诊断报告示例',
    pageCount: 1,
    headerHeight: 28,
    footerHeight: 18
  })

  const add = (
    type: ElementType,
    x: number,
    y: number,
    width: number,
    height: number,
    props: ElementProps = {},
    style: Partial<ElementStyle> = {},
    key = ''
  ) => {
    const el = createElement(type, x, y, key)
    el.width = width
    el.height = height
    el.props = { ...el.props, ...props }
    el.style = { ...el.style, ...style }
    if (key) el.binding.key = key
    base.elements.push(el)
    return el
  }

  add('text', 10, 8, 60, 7, { text: '{{hospital_name}}' }, { fontSize: 12, textAlign: 'center' }, 'hospital_name')
  add('text', 70, 7, 70, 9, { text: '{{report_title}}' }, { fontSize: 18, fontWeight: 700, textAlign: 'center' }, 'report_title')
  add('divider', 10, 24, 190, 3, { thickness: 1, color: '#333333' })

  add('text', 10, 35, 45, 6, { text: '姓名：{{patient_name}}' })
  add('text', 60, 35, 60, 6, { text: '病理号：{{pathology_number}}' })
  add('text', 125, 35, 30, 6, { text: '性别：{{gender}}' })
  add('text', 160, 35, 40, 6, { text: '年龄：{{age_str}}' })
  add('text', 10, 43, 95, 6, { text: '送检医院：{{inspection_hospital}}' })
  add('text', 110, 43, 90, 6, { text: '标本名称：{{specimen_name}}' })

  add('text', 10, 55, 30, 6, { text: '临床诊断：' })
  add('placeholder', 42, 54, 158, 9, {}, {}, 'clinical_diagnosis')
  add('text', 10, 69, 30, 6, { text: '肉眼所见：' })
  add('placeholder', 42, 68, 158, 18, {}, {}, 'gigantic_inspection')
  add('text', 10, 91, 30, 6, { text: '镜下所见：' })
  add('placeholder', 42, 90, 158, 18, {}, {}, 'see_under_microscope')
  add('text', 10, 113, 30, 6, { text: '诊断意见：' })
  add('placeholder', 42, 112, 158, 24, {}, { fontWeight: 700 }, 'diagnostic_opinion')

  add('text', 10, 145, 90, 6, { text: '报告日期：{{report_date}}' })
  add('text', 105, 145, 60, 6, { text: '诊断医生：{{first_doctor_text}}' })

  add('pageNumber', 85, 284, 40, 6, { format: '第X页/共Y页', startPage: 1, hideSinglePage: false }, { textAlign: 'center' })

  if (dictionary.fields.length === 0) {
    base.elements = base.elements.filter(el => !el.key)
  }
  return base
}
