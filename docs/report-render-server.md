# 报告渲染服务架构说明

本文说明拖拽报告模板在服务端生成 PDF、Word 以及合并 PDF 的完整方案。Java 与 Python 两个项目使用同一套接口契约和模板规则，具体实现分别基于 Spring Boot 与 FastAPI。

## 1. 总体链路

```mermaid
flowchart LR
    A[Vue 设计器] -->|模板 JSON + 数据| B[POST /api/v1/render]
    B --> C[模板归一化]
    C --> D[变量解析]
    D --> E[动态表格解析]
    E --> F[跨页布局]
    F --> G{输出格式}
    G -->|PDF| H[生成 HTML]
    H --> I[Playwright Chromium]
    I --> J[PDF 文件流]
    G -->|DOCX| K[原生 Word 构建]
    K --> L[DOCX 文件流]
    J --> M[下载/合并]
    L --> M
```

核心原则：

1. 模板仍然使用前端的绝对 mm 坐标。
2. 先在服务端完成变量、动态表格和跨页布局。
3. PDF 走 HTML + Chromium，尽量复现前端视觉。
4. Word 走原生 OOXML，使用浮动表格按页面坐标定位。
5. PDF 合并是独立能力，不依赖模板渲染。

## 2. 请求与响应

### 2.1 直接渲染

```http
POST /api/v1/render
Content-Type: application/json
```

```json
{
  "template": {
    "version": 1,
    "settings": {},
    "elements": [],
    "groups": {},
    "variables": []
  },
  "data": {},
  "format": "pdf",
  "options": {
    "fileName": "报告",
    "docxMode": "visual"
  }
}
```

- `format`：`pdf` 或 `docx`
- `options.fileName`：输出文件名，可省略
- `options.docxMode`：当前固定使用 `visual`

成功时直接返回文件流：

- PDF：`application/pdf`
- DOCX：`application/vnd.openxmlformats-officedocument.wordprocessingml.document`
- 响应头包含 `Content-Disposition`
- 存在警告时返回 `X-Report-Warnings`，内容为 Base64 编码的 JSON 诊断数组

### 2.2 模板持久化

```http
POST   /api/v1/templates
GET    /api/v1/templates
GET    /api/v1/templates/{id}
PUT    /api/v1/templates/{id}
DELETE /api/v1/templates/{id}
POST   /api/v1/templates/{id}/render
```

保存内容：

```json
{
  "name": "病理报告",
  "template": {},
  "sampleData": {},
  "dictionary": {}
}
```

- Java 使用 H2 文件数据库。
- Python 使用 SQLite。
- 模板 JSON 原样保存，渲染时重新解析。
- 生成记录、版本历史暂未实现。

### 2.3 预览与校验

```http
POST /api/v1/render/preview
POST /api/v1/render/validate
```

预览返回服务端生成的完整 HTML，便于排查字体、表格和布局问题。

### 2.4 PDF 合并

```http
POST /api/v1/merge-pdf
Content-Type: multipart/form-data
```

字段：

- `files`：多个 PDF，可重复
- `pageRanges`：可选，JSON 数组，例如 `["1-3", "", "5"]`
- `fileName`：可选输出文件名

合并结果按 `files` 顺序排列；空页码范围表示整份文件。

## 3. 模板预处理

### 3.1 页面与元素

服务端读取：

- 纸张：A3 / A4 / A5
- 方向：纵向 / 横向
- 页数：`settings.pageCount`
- 页边距：`settings.margin`
- 页眉/页脚高度
- 页面覆盖配置：`settings.pageOverrides`
- 封面 / 封底开关
- 元素、分组、全局变量

元素坐标仍使用 mm，服务端不做缩放。

### 3.2 全局变量

遍历 `template.variables`：

1. 没有代码的变量使用空字符串。
2. 有代码的变量在沙箱中执行。
3. 执行上下文：

```js
{
  data: { ... },
  raw: { ... },
  value: currentValue
}
```

4. 后定义的变量可以引用前面已经计算出的变量。
5. 代码异常会写入诊断，并继续渲染，不中断整个请求。

### 3.3 动态表格

动态表格处理与前端保持一致：

- 表头优先级：
  1. `headerTransformCode`
  2. `headerKey`
  3. 列表转换代码返回的 `headers`
  4. `tableColumns`
  5. 自动列名
- 列表数据来源：
  - `transformCode` 返回二维数组
  - 对象数组
  - `{ headers, rows }`
  - `{ columns, rows }`
  - `{ data }`
- 未绑定或空数据时使用 `props.rows` 样例。
- 支持 `styleRules` 和 `formatCode`。
- 支持合并单元格配置。

### 3.4 跨页布局

动态表格可能比一页正文高，因此需要服务端重新布局：

1. 计算表头高度和每一行高度。
2. 根据当前页正文可用高度决定本页能放多少行。
3. 把动态表格拆成多个页面片段。
4. 后续正文元素整体下移。
5. 必要时增加模板页数。
6. `repeatHeader=true` 时每页片段重复表头。

文字高度通过字体度量近似计算：

- Java：AWT `FontMetrics`
- Python：Pillow `ImageFont.getlength`

由于前端使用 Canvas 测量，服务端与前端可能存在少量行高差异。

### 3.5 分组可见性

元素必须完整落在组合框内才显示：

```text
x >= frame.x
y >= frame.y
x + width <= frame.x + frame.width
y + height <= frame.y + frame.height
```

超出组合框的元素整体隐藏，不做半截裁剪。

## 4. PDF 生成方案

### 4.1 生成 HTML

服务端根据模板生成完整 HTML：

- 每页一个固定尺寸的 `.rt-page`
- 元素使用绝对定位
- 页面尺寸通过 `@page` 控制
- 页眉、页脚、页码按页生成
- 表格转成 HTML table
- 富文本转成清洗后的 HTML
- 图片转成 `data:` URI
- 页面背景色写入 CSS

典型结构：

```html
<section class="rt-page" style="width:210mm;height:297mm">
  <div style="position:absolute;left:20mm;top:30mm;width:170mm;height:12mm">
    报告标题
  </div>
  <div style="position:absolute;left:20mm;top:50mm;width:170mm;height:80mm">
    <table>...</table>
  </div>
</section>
```

### 4.2 生成 PDF

使用 Playwright 打开 Chromium：

```text
page.set_content(html)
等待 networkidle、字体和图片
page.pdf(print_background=True, prefer_css_page_size=True)
```

优点：

- 复用前端 HTML/CSS 表达能力
- 支持背景色、表格边框、图片、富文本
- 分页由固定页面容器控制
- 对中文字体支持较好

浏览器选择：

- Java：`report.playwright.channel`
- Python：`REPORT_PLAYWRIGHT_CHANNEL`
- 可配置 `chrome` 或 `msedge`
- 留空时使用 Playwright Chromium
- Java 会依次尝试 Playwright Chromium、Chrome、Edge

### 4.3 图片处理

允许：

- `data:image/...;base64,...`
- `http://` / `https://`
- `/api/v1/assets/{id}` 本地资源

外链图片限制：

- 最大 20MB
- 连接/读取超时 10 秒
- 禁止 localhost、127/8、10/8、172.16/12、192.168/16、169.254/16、::1 等内网地址
- 仅接受 `image/*`
- 下载后转成 data URI，避免 Chromium 再次访问外网

## 5. Word 生成方案

### 5.1 生成策略

用户选择的是“版式优先（浮动框）”，因此 Word 不使用简单流式排版，也不使用图片版。

服务端按模板页数生成页面：

- 设置纸张尺寸
- 设置横纵向
- 页边距设为 0
- 每页之间插入分页
- 页眉/页脚元素按绝对坐标复制到每页
- 页码写入文本

### 5.2 浮动表格定位

普通元素使用单格浮动表格作为定位容器，表格元素直接使用真实表格。

定位属性：

```xml
<w:tblpPr
  w:horzAnchor="page"
  w:vertAnchor="page"
  w:tblpX="..."
  w:tblpY="..."
  w:tblpXSpec="left"
  w:tblpYSpec="top"/>
```

坐标转换：

```text
1 mm = 1440 / 25.4 twips
```

这样元素会按照模板中的 `x/y/width/height` 放到页面对应位置。

### 5.3 元素映射

| 模板元素 | Word 输出 |
|---|---|
| text | 段落 + run，保留字体、字号、颜色、粗斜体、对齐、行高 |
| richtext | 解析 HTML 后生成带样式的 run |
| image | 嵌入图片 |
| imageList | 按列/行嵌入多张图片 |
| table | 真实 Word 表格，支持列宽、边框、底色、合并 |
| dynamicTable | 使用与 PDF 相同的解析结果，支持重复表头 |
| divider | 段落底边框 |
| pageNumber | “第 X 页 / 共 Y 页”文本 |
| checkbox | `☑` / `☐` |
| header/footer | 每页按模板坐标复制 |
| spacer/pageBreak | 不生成可见内容 |

### 5.4 Java 与 Python 实现

Java：

- Apache POI `XWPFDocument`
- `XWPFTable`
- `CTTblPPr`
- `CTTcPr` 合并单元格
- `CTTrPr` 重复表头

Python：

- `python-docx`
- `lxml` 操作底层 OOXML
- `w:tblpPr` 绝对定位
- `cell.merge()` 处理合并
- `w:tblHeader` 处理重复表头

### 5.5 已知差异

Word 是流式文档，即使使用浮动表格，也不保证与 PDF 完全一致：

- Word 最终页数可能与 PDF 不同
- 浮动表格在 Word 中的换行、行高由 Word 自身计算
- 页眉/页脚是页面中的定位内容，不是 Word 原生页眉页脚对象
- 页码是文本，不是 Word `PAGE` 域
- 复杂合并单元格跨页时只能按普通行拆分

## 6. PDF 合并

Java：

- Apache PDFBox
- `PDFMergerUtility`
- 加密 PDF 直接拒绝

Python：

- pypdf
- `PdfWriter.add_page`
- 加密 PDF 直接拒绝

合并只处理页面，不保留书签、表单、签名。

## 7. 安全设计

### 7.1 模板 JS 沙箱

Java：

- Nashorn
- `--no-java`
- 拒绝所有类的 `ClassFilter`
- 执行超时

Python：

- QuickJS
- 内存限制
- 时间限制
- 只传入 `ctx`

限制：

- 不允许文件访问
- 不允许网络访问
- 不允许进程访问
- 代码异常只产生诊断

### 7.2 富文本清洗

允许标签：

```text
p br span strong b em i u s ul ol li div h1-h4 table thead tbody tr th td
```

允许样式：

```text
color font-size font-weight font-style font-family text-align
text-decoration line-height letter-spacing background-color
```

允许 Quill 字号 class：

```text
ql-size-small ql-size-large ql-size-huge
```

移除：

- script
- 事件属性
- 链接
- 图片
- iframe
- video
- 危险 CSS

### 7.3 上传与资源

- 图片单文件上限 20MB
- 仅允许 png/jpg/jpeg/webp/gif
- 资源 ID 做正则和路径校验
- 外链图片做 SSRF 防护

## 8. Java / Python 对照

| 能力 | Java | Python |
|---|---|---|
| Web | Spring Boot | FastAPI |
| 数据库 | H2 | SQLite |
| PDF | Playwright Java | Playwright Python |
| Word | Apache POI XWPF | python-docx + lxml |
| JS 沙箱 | Nashorn | QuickJS |
| PDF 合并 | PDFBox | pypdf |
| 图片 | Java HttpClient | httpx |
| 富文本清洗 | Jsoup | bleach + CSSSanitizer |
| 配置 | `application.yml` | 环境变量 |

关键文件：

Java：

```text
src/main/java/com/report/render/render/TemplateProcessor.java
src/main/java/com/report/render/render/HtmlRenderer.java
src/main/java/com/report/render/render/DocxRenderer.java
src/main/java/com/report/render/service/PlaywrightPdfService.java
src/main/java/com/report/render/service/PdfMergeService.java
src/main/java/com/report/render/render/NashornJsSandbox.java
src/main/java/com/report/render/service/ImageService.java
src/main/java/com/report/render/persistence/TemplateStore.java
```

Python：

```text
app/render/layout.py
app/render/html.py
app/render/pdf.py
app/render/docx.py
app/render/merge.py
app/render/sandbox.py
app/render/images.py
app/services.py
app/db.py
```

## 9. Vue 设计器接入

前端使用：

```text
src/api/reportRender.ts
src/views/reportTemplate/components/ServerTemplateDialog.vue
src/views/reportTemplate/components/MergePdfDialog.vue
src/views/reportTemplate/index.vue
```

设计器顶部“服务端”菜单提供：

- 保存到服务端
- 打开服务端模板
- 生成 PDF
- 生成 Word
- 合并 PDF

开发环境通过 Vite 代理：

```env
VITE_REPORT_API_BASE=/report-api
VITE_REPORT_API_TARGET=http://127.0.0.1:8081
```

切换到 Python 后端：

```env
VITE_REPORT_API_TARGET=http://127.0.0.1:8082
```

## 10. 测试

Java：

```powershell
mvn test
```

覆盖：

- DOCX 生成并可重新打开
- PDF 合并页数

Python：

```powershell
uv run pytest
```

覆盖：

- JS 沙箱
- HTML 预览
- DOCX 重新打开
- PDF 合并
- 模板 API 与 DOCX 渲染

建议后续增加：

- 同一 fixture 的 Java/Python HTML 文本一致性对比
- 动态表格跨页页数与元素位置对比
- PDF 文本抽取回归测试
- Word XML 结构校验
- 大模板性能测试

## 11. 部署建议

- 不要把模板 JS 当作可信代码。
- 生产环境限制请求体大小和并发。
- 为 Chromium 单独设置运行用户。
- 服务器安装中文字体，或将字体放入系统字体目录。
- PDF 生成建议设置请求超时和进程级内存限制。
- 如果模板量较大，后续可引入异步任务队列，避免长请求占用 Web 线程。
