import type {
  ElementPreset,
  ElementStyle,
  ElementType,
  FieldDictionary,
  FieldType,
  Orientation,
  PaperSize,
  PaperSpec,
  TemplateSettings
} from './types'

/** 1mm 对应的 CSS 像素（96dpi） */
export const MM_TO_PX = 96 / 25.4

export const STORAGE_KEY = 'report-template-designer:v1'

export const TEMPLATE_VERSION = 1

// 单位是mm
export const PAPER_SIZES: Record<PaperSize, PaperSpec & { label: string }> = {
  A3: { width: 297, height: 420, label: 'A3' },
  A4: { width: 210, height: 297, label: 'A4' },
  A5: { width: 148, height: 210, label: 'A5' }
}

export function getPaperSize(paper: PaperSize, orientation: Orientation): PaperSpec {
  const spec = PAPER_SIZES[paper] ?? PAPER_SIZES.A4
  return orientation === 'landscape' ? { width: spec.height, height: spec.width } : { width: spec.width, height: spec.height }
}

export const FONT_FAMILIES = [
  { label: '宋体', value: 'SimSun, 宋体, serif' },
  { label: '黑体', value: 'SimHei, 黑体, sans-serif' },
  { label: '微软雅黑', value: '"Microsoft YaHei", 微软雅黑, sans-serif' },
  { label: '仿宋', value: 'FangSong, 仿宋, serif' },
  { label: '楷体', value: 'KaiTi, 楷体, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", serif' },
  { label: 'Arial', value: 'Arial, sans-serif' }
]

export const ELEMENT_PRESETS: ElementPreset[] = [
  {
    type: 'text',
    label: '文字',
    width: 60,
    height: 8,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 5h16M12 5v14M8 19h8"/></svg>'
  },
  {
    type: 'placeholder',
    label: '占位符',
    width: 40,
    height: 8,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 10h2M14 10h2M8 14h8"/></svg>'
  },
  {
    type: 'richtext',
    label: '富文本',
    width: 100,
    height: 30,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 5h14M5 5v3M19 5v3M9 19h6M12 5v14"/></svg>'
  },
  {
    type: 'image',
    label: '图片',
    width: 50,
    height: 40,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>'
  },
  {
    type: 'imageList',
    label: '多图片',
    width: 100,
    height: 50,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 3h12a2 2 0 0 1 2 2v12"/><rect x="3" y="7" width="14" height="12" rx="2"/><circle cx="7" cy="11" r="1.2"/><path d="M3 16l4-3 3 3 3-2 4 3"/></svg>'
  },
  {
    type: 'table',
    label: '表格',
    width: 100,
    height: 22,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>'
  },
  {
    type: 'dynamicTable',
    label: '动态表格',
    width: 100,
    height: 36,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/><path d="M14 13l3 3 3-3M17 16v-6"/></svg>'
  },
  {
    type: 'divider',
    label: '分割线',
    width: 60,
    height: 4,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12h16"/></svg>'
  },
  {
    type: 'spacer',
    label: '间隔',
    width: 100,
    height: 8,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h16M4 16h16" stroke-dasharray="3 2"/></svg>'
  },
  {
    type: 'pageBreak',
    label: '分页符',
    width: 160,
    height: 6,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4v6M20 4v6M4 10h16M4 14h16M4 20v-6M20 20v-6"/></svg>'
  },
  {
    type: 'pageNumber',
    label: '页码',
    width: 40,
    height: 8,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 9h8M8 13h5"/></svg>'
  },
  {
    type: 'checkbox',
    label: '复选框',
    width: 40,
    height: 8,
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 12l3 3 7-7"/></svg>'
  }
]

export const ELEMENT_LABELS: Record<ElementType, string> = ELEMENT_PRESETS.reduce(
  (map, item) => ({ ...map, [item.type]: item.label }),
  {} as Record<ElementType, string>
)

/** 属性面板字段下拉按元素类型过滤 */
export const FIELD_FILTER: Record<ElementType, FieldType[]> = {
  text: ['text', 'multiline', 'date', 'number', 'boolean', 'list', 'object'],
  placeholder: ['text', 'multiline', 'date', 'number', 'boolean', 'list', 'object'],
  richtext: ['text', 'multiline', 'list', 'object'],
  image: ['image', 'imageList', 'text'],
  imageList: ['image', 'imageList', 'list', 'text'],
  table: ['text', 'multiline', 'date', 'number', 'list', 'object'],
  dynamicTable: ['list', 'object', 'text', 'multiline'],
  divider: [],
  pageNumber: [],
  checkbox: ['boolean', 'text'],
  spacer: [],
  pageBreak: []
}

export function createDefaultStyle(): ElementStyle {
  return {
    fontFamily: 'SimSun, 宋体, serif',
    fontSize: 14,
    fontWeight: 400,
    fontStyle: 'normal',
    color: '#000000',
    background: 'transparent',
    textAlign: 'left',
    lineHeight: 1.5,
    letterSpacing: 0,
    textDecoration: 'none',
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: '#000000',
    borderRadius: 0,
    padding: 0,
    opacity: 1
  }
}

export function createDefaultSettings(): TemplateSettings {
  return {
    name: '未命名报告模板',
    paper: 'A4',
    orientation: 'portrait',
    pageCount: 1,
    headerHeight: 25,
    footerHeight: 20,
    margin: { top: 10, right: 10, bottom: 10, left: 10 },
    backgroundColor: '#ffffff',
    defaultFontFamily: 'SimSun, 宋体, serif',
    defaultFontSize: 14,
    pageOverrides: {},
    cover: false,
    backCover: false,
    showHeaderOnCover: false,
    showFooterOnCover: false,
    showHeaderOnBackCover: false,
    showFooterOnBackCover: false,
    printBackground: true
  }
}

export const EMPTY_DICTIONARY: FieldDictionary = {
  fields: [],
  tree: [],
  sampleData: {}
}

/** 内置示例字段字典，可在字段弹窗中一键载入 */
export const EXAMPLE_DICTIONARY: FieldDictionary = {
  fields: [
    { key: 'hospital_name', label: '医院名称', type: 'text' },
    { key: 'report_title', label: '报告标题', type: 'text' },
    { key: 'patient_name', label: '患者姓名', type: 'text' },
    { key: 'pathology_number', label: '病理号', type: 'text' },
    { key: 'gender', label: '性别', type: 'text' },
    { key: 'age_str', label: '年龄', type: 'text' },
    { key: 'specimen_name', label: '标本名称', type: 'text' },
    { key: 'inspection_hospital', label: '送检医院', type: 'text' },
    { key: 'inspection_date', label: '采样时间', type: 'date' },
    { key: 'receive_at', label: '接收时间', type: 'date' },
    { key: 'clinical_diagnosis', label: '临床诊断', type: 'multiline' },
    { key: 'gigantic_inspection', label: '肉眼所见', type: 'multiline' },
    { key: 'see_under_microscope', label: '镜下所见', type: 'multiline' },
    { key: 'diagnostic_opinion', label: '诊断意见', type: 'multiline' },
    { key: 'report_date', label: '报告日期', type: 'date' },
    { key: 'first_doctor_text', label: '初诊医生', type: 'text' },
    { key: 'audit_doctor_text', label: '复诊医生', type: 'text' },
    { key: 'sign_doctor_text', label: '批准人', type: 'text' },
    { key: 'report_img_1', label: '报告附图1', type: 'image' },
    { key: 'report_img_desc_1', label: '报告附图备注1', type: 'text' },
    { key: 'is_consultation', label: '是否会诊', type: 'boolean' },
    {
      key: 'items',
      label: '检查项目',
      type: 'list',
      children: [
        { key: 'name', label: '项目名称', type: 'text' },
        { key: 'result', label: '结果', type: 'text' }
      ]
    }
  ],
  sampleData: {
    hospital_name: '示例医院',
    report_title: '病理诊断报告',
    patient_name: '张三',
    pathology_number: 'P2026000123',
    gender: '男',
    age_str: '45岁',
    specimen_name: '胃窦黏膜活检',
    inspection_hospital: '示例医院',
    inspection_date: '2026-11-01',
    receive_at: '2026-11-01',
    clinical_diagnosis: '胃部不适待查',
    gigantic_inspection: '送检灰白色组织 3 块，直径 0.3-0.5cm。',
    see_under_microscope: '黏膜慢性炎，局部腺体轻度不典型增生。',
    diagnostic_opinion: '（胃窦）黏膜慢性炎。',
    report_date: '2026-11-02',
    first_doctor_text: '李医生',
    audit_doctor_text: '王医生',
    sign_doctor_text: '赵医生',
    report_img_1: '',
    report_img_desc_1: '免疫组化结果',
    is_consultation: true,
    items: [
      { name: '免疫组化', result: '阳性' },
      { name: '特殊染色', result: '阴性' }
    ]
  }
}

/** 兼容格式示例：字段数组，支持 key/value/field 与 label/name/title */
export const EXAMPLE_FIELD_ARRAY: any[] = [
  { label: '患者姓名', value: 'patient_name', type: 'text' },
  { label: '病理号', value: 'pathology_number', type: 'text' },
  {
    label: '检查项目',
    value: 'items',
    type: 'list',
    children: [
      { label: '项目名称', value: 'name', type: 'text' },
      { label: '结果', value: 'result', type: 'text' }
    ]
  }
]

/** 简化格式示例：仅提供 sampleData，由系统自动推断字段 */
export const EXAMPLE_SAMPLE_DATA = {
  sampleData: EXAMPLE_DICTIONARY.sampleData
}