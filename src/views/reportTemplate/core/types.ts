/** 报告模板设计器类型定义 */

/** 支持的元素类型：内容元素 + 布局元素 */
export type ElementType =
  | 'text'
  | 'placeholder'
  | 'richtext'
  | 'image'
  | 'imageList'
  | 'table'
  | 'dynamicTable'
  | 'divider'
  | 'pageNumber'
  | 'checkbox'
  | 'spacer'
  | 'pageBreak'

export type PaperSize = 'A3' | 'A4' | 'A5'
export type Orientation = 'portrait' | 'landscape'
export type TextAlign = 'left' | 'center' | 'right' | 'justify'
export type ObjectFit = 'contain' | 'cover' | 'fill'

/** 字段类型，用于属性面板按元素类型过滤可选字段 */
export type FieldType = 'text' | 'multiline' | 'date' | 'number' | 'boolean' | 'image' | 'imageList' | 'list' | 'object'

export interface FieldDefinition {
  key: string
  label: string
  type: FieldType
  /** 字段选择器中展示的层级名称 */
  pathLabel?: string
  /** list/object 类型的子字段定义 */
  children?: FieldDefinition[]
}

export interface FieldDictionary {
  /** 扁平字段列表，包含完整变量路径 */
  fields: FieldDefinition[]
  /** 原始层级字段树，用于字段选择和字典预览 */
  tree?: FieldDefinition[]
  sampleData: Record<string, any>
}

export interface ElementStyle {
  fontFamily: string
  fontSize: number
  fontWeight: number
  fontStyle: 'normal' | 'italic'
  color: string
  background: string
  textAlign: TextAlign
  lineHeight: number
  letterSpacing: number
  textDecoration: string
  borderWidth: number
  borderStyle: string
  borderColor: string
  borderRadius: number
  padding: number
  opacity: number
}

export type FormatType = '' | 'date' | 'number' | 'boolean' | 'code'

export interface ElementBinding {
  key: string
  format: FormatType
  defaultValue: string
  /** format 为 code 时执行的转换代码 */
  code?: string
}

export interface TextProps {
  text: string
}

export interface PlaceholderProps {
  label: string
}

export interface RichTextProps {
  html: string
}

export interface ImageProps {
  src: string
  alt: string
  objectFit: ObjectFit
}

export interface ImageListItem {
  src: string
  alt?: string
}

export interface ImageListProps {
  images: ImageListItem[]
  columns: number
  gap: number
  objectFit: ObjectFit
  /** 是否显示图片单元格背景色 */
  showBackground: boolean
}

export type TableAlign = 'left' | 'center' | 'right'
export type TableColumnWidthMode = 'auto' | 'fixed' | 'percent'

export interface TableMerge {
  id: string
  section: 'header' | 'body'
  /** 起始行：表头固定 0，数据行从 0 开始 */
  row: number
  /** 起始列 */
  col: number
  rowSpan: number
  colSpan: number
}

export interface TableRuleStyle {
  background?: string
  color?: string
  fontWeight?: number
  textAlign?: TableAlign
  borderColor?: string
}

export interface TableStyleRule {
  id: string
  scope: 'cell' | 'row' | 'column'
  /** 指定作用区域，未设置时单元格/行规则仅作用于数据区 */
  section?: 'header' | 'body'
  row?: number
  col?: number
  /** 条件字段，为空表示始终应用 */
  conditionField?: string
  conditionOperator?: 'eq' | 'neq' | 'contains' | 'gt' | 'lt' | 'notEmpty'
  conditionValue?: string
  /** 自定义格式化代码：可用 value/sourceText/row/col/section/data，返回 { text, style } */
  formatCode?: string
  style: TableRuleStyle
}

export interface TableProps {
  headers: string[]
  rows: string[][]
  showHeader: boolean
  headerBg: string
  headerColor: string
  /** 表头边框颜色，空字符串表示跟随表格边框颜色 */
  headerBorderColor: string
  /** 表头字重 */
  headerFontWeight: number
  borderColor: string
  borderWidth: number
  borderStyle: string
  cellPadding: number
  /** 单元格高度（px），0 表示自动 */
  cellHeight: number
  /** 数据单元格背景色 */
  cellBg: string
  /** 是否显示表格最左、最右外边框 */
  showSideBorders: boolean
  /** 每列宽度模式：自动均分 / 固定 mm / 百分比 */
  columnWidthModes: TableColumnWidthMode[]
  /** 每列固定宽度（mm），0 表示自动均分剩余宽度 */
  columnFixedWidths: number[]
  /** 表头文字对齐 */
  headerTextAlign: TableAlign
  /** 数据单元格文字对齐 */
  cellTextAlign: TableAlign
  /** 合并单元格配置 */
  merges: TableMerge[]
  /** 单元格/行/列样式规则 */
  styleRules: TableStyleRule[]
  /** 每列宽度百分比，作为旧数据兼容字段 */
  columnWidths: number[]
}

/** 动态表格列定义；key 为数据对象字段，title 为表头文字 */
export interface DynamicTableColumn {
  key: string
  title: string
}

/** 动态表格：行列由绑定数据决定，可写代码转换原始数据 */
export interface DynamicTableProps extends TableProps {
  /** 仅动态表格使用；key 支持和普通绑定一样的路径 */
  tableColumns: DynamicTableColumn[]
  /** ctx = { raw, value, data }；返回二维数组、对象数组，或 { headers, rows } / { columns, rows } */
  transformCode: string
  /** 二维数组数据是否把首行作为表头 */
  firstRowAsHeader: boolean
  /** 单独绑定表头数据的字段 key；优先于数据字段自动推断的表头 */
  headerKey: string
  /** 表头数据转换代码；ctx = { raw, value, data }，返回表头数组或 { headers } */
  headerTransformCode: string
  /** 动态表格跨页时是否重复表头 */
  repeatHeader: boolean
}

/** 运行时表格片段，仅存在于编译或分页结果中 */
export interface RuntimeTableData {
  headers: string[]
  rows: string[][]
  rowOffset?: number
  totalRows?: number
}

/** 分页产生的运行时覆盖，不写回源模板 */
export interface RuntimeElementProps {
  __runtimeText?: string
  __runtimeTable?: RuntimeTableData
}

export interface DividerProps {
  thickness: number
  color: string
}

export type PageNumberFormat = '第X页/共Y页' | 'X/Y' | '第X页'

export interface PageNumberProps {
  format: PageNumberFormat
  startPage: number
  hideSinglePage: boolean
}

export interface CheckboxProps {
  text: string
}

export type ElementProps = Partial<
  TextProps &
    PlaceholderProps &
    RichTextProps &
    ImageProps &
    ImageListProps &
    TableProps &
    DynamicTableProps &
    DividerProps &
    PageNumberProps &
    CheckboxProps &
    RuntimeElementProps
>

export interface TemplateElement {
  id: string
  type: ElementType
  name: string
  /** 绑定字段 key，占位符/图片/复选框为单字段，文字以内联 {{key}} 为主 */
  key: string
  x: number
  y: number
  width: number
  height: number
  z: number
  rotate: number
  hidden: boolean
  locked: boolean
  /** 组合 id；同组元素可统一移动 */
  groupId?: string
  style: ElementStyle
  binding: ElementBinding
  props: ElementProps
}

export interface PageMargin {
  top: number
  right: number
  bottom: number
  left: number
}

/** 组合固定包围框，单位 mm，y 为跨页全局坐标 */
export interface GroupFrame {
  x: number
  y: number
  width: number
  height: number
}

/** 组合框拖拽缩放开始时的 frame 快照 */
export interface GroupResizeOrigin {
  frame: GroupFrame
}

/** 保存到元素面板的自定义组件；elements 坐标已归一化到组件左上角 */
export interface CustomElementTemplate {
  id: string
  name: string
  width: number
  height: number
  elementCount: number
  createdAt: string
  updatedAt: string
  elements: TemplateElement[]
}

/** 单页页眉/页脚高度覆盖，存在字段即表示该页已取消联动 */
export interface PageHeaderFooterOverride {
  headerHeight?: number
  footerHeight?: number
}

export interface TemplateSettings {
  name: string
  paper: PaperSize
  orientation: Orientation
  pageCount: number
  headerHeight: number
  footerHeight: number
  margin: PageMargin
  /** 页面背景色，默认白色 */
  backgroundColor: string
  /** 模板默认字体 */
  defaultFontFamily: string
  /** 模板默认字号（px） */
  defaultFontSize: number
  /** 键为页索引（从 0 开始），未配置的页使用全局页眉/页脚高度 */
  pageOverrides: Record<string, PageHeaderFooterOverride>
  cover: boolean
  backCover: boolean
  showHeaderOnCover: boolean
  showFooterOnCover: boolean
  showHeaderOnBackCover: boolean
  showFooterOnBackCover: boolean
  printBackground: boolean
}

export interface CustomVariable {
  id: string
  key: string
  label: string
  type: FieldType
  /** ctx = { data, raw, value }；返回变量值 */
  code: string
}

export interface ReportTemplate {
  version: number
  settings: TemplateSettings
  elements: TemplateElement[]
  groups: Record<string, GroupFrame>
  variables: CustomVariable[]
}

export interface PaperSpec {
  width: number
  height: number
}

export interface ElementPreset {
  type: ElementType
  label: string
  icon: string
  width: number
  height: number
}

export interface ValidationIssue {
  level: 'error' | 'warning'
  message: string
  elementId?: string
}

export interface RenderResult {
  html: string
  diagnostics: ValidationIssue[]
  pageCount?: number
}

export interface DraftPayload {
  kind: string
  version: number
  savedAt: string
  template: ReportTemplate
  dictionary: FieldDictionary
}
