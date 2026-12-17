<template>
  <aside class="property-panel p-8px">
    <div class="panel-header">
      <span>{{ headerTitle }}</span>
      <div class="panel-header-right">
        <el-tag v-if="el" size="small" effect="plain">{{ typeLabel }}</el-tag>
        <el-button
          v-if="!el && store.panelView === 'page'"
          link
          type="primary"
          size="small"
          @click="store.showOverview()"
        >
          返回概览
        </el-button>
      </div>
    </div>

    <el-scrollbar class="panel-scroll">
      <!-- 未选中：单页设置 / 模板概览 + 全局页面设置 -->
      <PageSettingsPanel v-if="!el && store.panelView === 'page'" mode="page" :page-index="store.settingsPageIndex" />
      <div v-else-if="!el" class="panel-body">
        <el-form label-width="92px" label-position="left" size="small">
          <el-form-item label="模板名称">
            <el-input v-model="store.template.settings.name" @change="commit" />
          </el-form-item>
        </el-form>

        <el-divider content-position="left">全局页面设置</el-divider>
        <PageSettingsPanel mode="global" embedded />

        <el-divider />

        <div class="panel-actions">
          <el-button
            size="small"
            :type="store.autoPaginateEnabled ? 'warning' : 'primary'"
            plain
            @click="store.autoPaginate()"
          >
            {{ store.autoPaginateEnabled ? '关闭自动分页' : '自动分页' }}
          </el-button>
          <el-button size="small" @click="store.loadExample()">载入示例模板</el-button>
          <el-button size="small" @click="store.clearElements()">清空元素</el-button>
          <el-button size="small" type="danger" plain @click="store.clearLocalDraft()">清除本地草稿</el-button>
        </div>
        <div class="hint page-hint">
          自动分页只作用于预览和导出时的运行时快照，会按当前数据拆分长文本和表格；模板元素与绑定不会被改写，可再次关闭。
        </div>
      </div>

      <!-- 选中元素 -->
      <div v-else class="panel-body">
        <div v-if="!store.activeGroupId" class="element-head">
          <el-input v-model="el.name" size="small" @change="commit" />
          <div class="element-id-row">
            <span class="element-id-label">ID</span>
            <el-input
              v-model="elementIdDraft"
              size="small"
              placeholder="字母、数字、下划线或短横线"
              @change="onElementIdChange"
            />
          </div>
          <div class="element-head-actions">
            <el-tooltip content="锁定后不可拖动">
              <el-checkbox v-model="el.locked" size="small" @change="commit">锁定</el-checkbox>
            </el-tooltip>
            <el-checkbox v-model="el.hidden" size="small" @change="commit">隐藏</el-checkbox>
            <el-button link type="primary" size="small" @click="store.duplicateElement(el.id)">复制</el-button>
            <el-button link type="danger" size="small" @click="store.removeElement(el.id)">删除</el-button>
          </div>
        </div>

        <div
          v-if="store.activeGroupId || store.selectedElements.length > 1"
          class="group-panel"
        >
          <div class="group-panel-head">
            <span class="group-panel-title">
              {{
                store.activeGroupId
                  ? `组合（${groupPanelElements.length} 个元素）`
                  : store.selectedElements.length > 1
                    ? `已选 ${store.selectedElements.length} 个元素`
                    : `组合（${groupPanelElements.length} 个元素）`
              }}
            </span>
            <div v-if="hasGroupMembers" class="group-panel-actions">
              <el-button size="small" @click="store.ungroupSelected()">
                取消组合
              </el-button>
              <el-button
                v-if="store.activeGroupId"
                size="small"
                type="danger"
                plain
                @click="onRemoveGroup"
              >
                删除组合
              </el-button>
            </div>
          </div>
          <div class="group-member-list">
            <div
              v-for="item in groupPanelElements"
              :key="item.id"
              class="group-member"
              :class="{ active: item.id === el.id && !store.activeGroupId }"
              @click="onGroupMemberClick(item)"
            >
              <span class="group-member-name">{{ item.name || ELEMENT_LABELS[item.type] }}</span>
              <span class="group-member-type">{{ ELEMENT_LABELS[item.type] }}</span>
              <span v-if="item.groupId" class="group-member-tag">组</span>
            </div>
          </div>
          <div v-if="groupPanelElements.length > 1" class="group-layout">
            <div class="group-layout-title">内部布局</div>
            <div class="group-layout-grid">
              <el-button size="small" title="超出组合框高度时自动换列" @click="store.layoutGroup('alignLeft')">左对齐</el-button>
              <el-button size="small" title="超出组合框高度时自动换列" @click="store.layoutGroup('alignCenterX')">水平居中</el-button>
              <el-button size="small" title="超出组合框高度时自动换列" @click="store.layoutGroup('alignRight')">右对齐</el-button>
              <el-button size="small" title="超出组合框宽度时自动换行" @click="store.layoutGroup('alignTop')">顶对齐</el-button>
              <el-button size="small" title="超出组合框宽度时自动换行" @click="store.layoutGroup('alignCenterY')">垂直居中</el-button>
              <el-button size="small" title="超出组合框宽度时自动换行" @click="store.layoutGroup('alignBottom')">底对齐</el-button>
            </div>
            <div class="group-grid-config">
              <span>每行</span>
              <el-input-number v-model="gridColumns" :min="1" :max="12" size="small" controls-position="right" />
              <span>间距</span>
              <el-input-number v-model="gridGap" :min="0" :max="50" size="small" controls-position="right" />
              <el-button size="small" type="primary" plain @click="applyGridLayout">应用网格</el-button>
            </div>
          </div>
          <div class="group-size">
            <div class="group-size-title">组合尺寸（mm）</div>
            <div class="group-size-fields">
              <el-input-number
                :model-value="groupBounds.width"
                :min="1"
                :step="1"
                size="small"
                controls-position="right"
                @change="onGroupWidthChange"
              />
              <span>×</span>
              <el-input-number
                :model-value="groupBounds.height"
                :min="1"
                :step="1"
                size="small"
                controls-position="right"
                @change="onGroupHeightChange"
              />
            </div>
          </div>
        </div>

        <div
          v-if="!store.activeGroupId && ['table', 'dynamicTable'].includes(el.type)"
          class="table-quick-config"
        >
          <el-form label-width="68px" label-position="left" size="small">
            <el-form-item :label="el.type === 'dynamicTable' ? '动态表格' : '行列配置'">
              <el-button size="small" type="primary" plain @click="tableEditorVisible = true">编辑表格</el-button>
              <el-button
                size="small"
                :title="
                  el.type === 'dynamicTable'
                    ? '按当前样例行列恢复表格高度；实际绑定数据以数据源为准'
                    : '按当前行数、字号、行高和单元格高度恢复表格高度'
                "
                @click="resetTableSize"
              >
                取消缩放
              </el-button>
              <span class="hint pl-8px">
                {{ (el.props.headers || []).length }} 列 × {{ (el.props.rows || []).length }} 行
                <template v-if="el.type === 'dynamicTable'">（样例）</template>
              </span>
            </el-form-item>
          </el-form>
        </div>

        <el-collapse v-if="!store.activeGroupId" v-model="activeGroups">
          <!-- 数据绑定 -->
          <el-collapse-item
            v-if="!['pageNumber', 'divider', 'spacer', 'pageBreak', 'table', 'dynamicTable'].includes(el.type)"
            title="数据绑定"
            name="bind"
          >
            <el-form label-width="68px" label-position="left" size="small">
              <template v-if="el.type === 'text'">
                <el-form-item label="内容">
                  <VariableTextarea
                    v-model="el.props.text"
                    :rows="3"
                    :fields="variableFields"
                    placeholder="输入 {{ 后可选择变量"
                    @change="commit"
                  />
                </el-form-item>
              </template>

              <template v-else-if="el.type === 'richtext'">
                <el-form-item label="内容" class="rich-text-field">
                  <ReportRichTextEditor
                    v-model="el.props.html"
                    :fields="variableFields"
                    height="160px"
                    placeholder="请输入富文本内容"
                    @change="commit"
                  />
                </el-form-item>
                <el-alert type="warning" :closable="false" show-icon>
                  富文本会做白名单清洗；保留加粗、斜体、字号、有序/无序列表、颜色和清除格式。
                </el-alert>
              </template>

              <template v-else-if="el.type === 'checkbox'">
                <el-form-item label="显示文字">
                  <el-input v-model="el.props.text" @change="commit" />
                </el-form-item>
              </template>

              <template v-else-if="el.type === 'image'">
                <el-form-item label="图片地址">
                  <VariableTextarea
                    v-model="el.props.src"
                    :fields="variableFields"
                    :rows="1"
                    compact
                    placeholder="https://或base64...支持{{变量}}"
                    @change="commit"
                  />
                </el-form-item>
                <el-form-item label="上传">
                  <input ref="fileInputRef" type="file" accept="image/*" hidden @change="onImageFile" />
                  <el-button size="small" @click="fileInputRef?.click()">选择本地图片</el-button>
                  <span class="hint">建议 1.5MB 以内，过大请使用图片 URL</span>
                </el-form-item>
              </template>

              <template v-else-if="el.type === 'imageList'">
                <el-form-item label="图片列表">
                  <div class="image-list-config">
                    <div
                      v-for="(item, index) in el.props.images || []"
                      :key="index"
                      class="image-list-row"
                    >
                      <VariableTextarea
                        v-model="item.src"
                        :fields="variableFields"
                        :rows="1"
                        compact
                        placeholder="https:// 或 data:image/...，支持 {{变量}}"
                        @change="commit"
                      />
                      <el-button link type="danger" @click="removeImageItem(index)">删除</el-button>
                    </div>
                    <div class="image-list-actions">
                      <input
                        ref="imageListInputRef"
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        @change="onImageListFiles"
                      />
                      <el-button size="small" @click="addImageItem">添加图片</el-button>
                      <el-button size="small" @click="imageListInputRef?.click()">批量上传</el-button>
                    </div>
                    <div class="hint">可配置多张图片；图片地址为空时在画布中显示占位。</div>
                  </div>
                </el-form-item>
              </template>

              <el-form-item
                v-if="['placeholder', 'checkbox', 'dynamicTable'].includes(el.type)"
                :label="el.type === 'dynamicTable' ? '列表数据源' : '绑定字段'"
              >
                <el-tree-select
                  v-model="boundField"
                  :data="fieldTree"
                  :filter-node-method="filterFieldNode"
                  :fit-input-width="false"
                  check-strictly
                  filterable
                  clearable
                  default-expand-all
                  popper-class="report-field-popper"
                  placeholder="选择字段"
                  style="width: 100%"
                >
                  <template #default="{ data }">
                    <div class="field-select-node" :title="`${data.path}（${data.value}）`">
                      <span class="field-select-name">{{ data.name }}</span>
                    </div>
                  </template>
                </el-tree-select>
              </el-form-item>
              <el-form-item v-if="el.type === 'imageList'">
                <span class="hint">每个图片地址都支持变量，例如 https://example.com/{{图片字段}}。数组项也兼容 { url/src/path } 对象。</span>
              </el-form-item>
              <el-form-item v-if="!['image', 'imageList', 'dynamicTable'].includes(el.type)" label="格式化">
                <el-select v-model="el.binding.format" style="width: 100%" @change="commit">
                  <el-option label="不处理" value="" />
                  <el-option label="日期 YYYY-MM-DD" value="date" />
                  <el-option label="数字" value="number" />
                  <el-option label="布尔（是/否）" value="boolean" />
                  <el-option label="代码转换" value="code" />
                </el-select>
              </el-form-item>
              <el-form-item v-if="!['image', 'imageList', 'dynamicTable'].includes(el.type) && el.binding.format === 'code'" label="转换代码">
                <CodeEditor
                  v-model="el.binding.code"
                  height="140px"
                  placeholder="return String(value)"
                  @change="commit"
                />
              </el-form-item>
              <el-form-item v-if="!['image', 'imageList', 'dynamicTable'].includes(el.type) && el.binding.format === 'code'">
                <span class="hint">代码可用 value、data，返回值作为最终显示文本。</span>
              </el-form-item>
              <el-form-item v-if="!['image', 'imageList', 'dynamicTable'].includes(el.type)" label="默认值">
                <el-input v-model="el.binding.defaultValue" placeholder="字段为空时显示" @change="commit" />
              </el-form-item>
              <el-form-item v-if="el.type === 'table'" label="提示">
                <span class="hint">表格单元格内可直接写 &#123;&#123;字段key&#125;&#125; 进行插值</span>
              </el-form-item>
            </el-form>
          </el-collapse-item>

          <!-- 位置尺寸 -->
          <el-collapse-item title="位置与尺寸" name="geometry">
            <el-form label-width="60px" label-position="left" size="small">
              <div class="grid-2">
                <el-form-item label="X">
                  <el-input-number
                    v-model="el.x"
                    :step="1"
                    :precision="1"
                    controls-position="right"
                    @change="onGeometryChange"
                  />
                </el-form-item>
                <el-form-item label="Y">
                  <el-input-number
                    v-model="el.y"
                    :step="1"
                    :precision="1"
                    controls-position="right"
                    @change="onGeometryChange"
                  />
                </el-form-item>
                <el-form-item label="宽">
                  <el-input-number
                    v-model="el.width"
                    :min="3"
                    :step="1"
                    :precision="1"
                    controls-position="right"
                    @change="onGeometryChange"
                  />
                </el-form-item>
                <el-form-item label="高">
                  <el-input-number
                    v-model="el.height"
                    :min="1"
                    :step="1"
                    :precision="1"
                    controls-position="right"
                    @change="onGeometryChange"
                  />
                </el-form-item>
                <el-form-item label="层级">
                  <el-input-number
                    v-model="el.z"
                    :min="1"
                    :max="999"
                    :step="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
                <el-form-item label="旋转">
                  <el-input-number
                    v-model="el.rotate"
                    :min="-180"
                    :max="180"
                    :step="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
              </div>
            </el-form>
          </el-collapse-item>


          <!-- 文字样式 -->
          <el-collapse-item
            v-if="!['divider', 'image', 'imageList', 'spacer', 'pageBreak'].includes(el.type)"
            title="文字样式"
            name="text"
          >
            <el-form label-width="70px" label-position="left" size="small">
              <el-form-item label="字体">
                <el-select v-model="el.style.fontFamily" style="width: 100%" @change="commit">
                  <el-option v-for="font in FONT_FAMILIES" :key="font.value" :label="font.label" :value="font.value" />
                </el-select>
              </el-form-item>
              <div class="grid-2">
                <el-form-item label="字号">
                  <el-input-number
                    v-model="el.style.fontSize"
                    :min="6"
                    :max="200"
                    :step="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
                <el-form-item v-if="el.type !== 'table'" label="字重">
                  <el-select v-model="el.style.fontWeight" @change="commit">
                    <el-option label="常规" :value="400" />
                    <el-option label="中等" :value="500" />
                    <el-option label="半粗" :value="600" />
                    <el-option label="加粗" :value="700" />
                    <el-option label="特粗" :value="800" />
                  </el-select>
                </el-form-item>
                <el-form-item label="行高">
                  <el-input-number
                    v-model="el.style.lineHeight"
                    :min="1"
                    :max="5"
                    :step="0.1"
                    :precision="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
                <el-form-item label="字间距">
                  <el-input-number
                    v-model="el.style.letterSpacing"
                    :min="-5"
                    :max="20"
                    :step="0.5"
                    :precision="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
              </div>
              <el-form-item label="颜色">
                <el-color-picker v-model="el.style.color" @change="commit" />
                <el-input v-model="el.style.color" class="color-input" @change="commit" />
              </el-form-item>
              <el-form-item v-if="el.type !== 'table'" label="对齐">
                <el-radio-group v-model="el.style.textAlign" size="small" @change="commit">
                  <el-radio-button value="left">左</el-radio-button>
                  <el-radio-button value="center">中</el-radio-button>
                  <el-radio-button value="right">右</el-radio-button>
                  <el-radio-button value="justify">两端</el-radio-button>
                </el-radio-group>
              </el-form-item>
              <el-form-item label="装饰">
                <el-select v-model="el.style.textDecoration" @change="commit">
                  <el-option label="无" value="none" />
                  <el-option label="下划线" value="underline" />
                  <el-option label="删除线" value="line-through" />
                </el-select>
              </el-form-item>
            </el-form>
          </el-collapse-item>

          <!-- 边框背景 -->
          <el-collapse-item v-if="!['table', 'spacer', 'pageBreak'].includes(el.type)" title="边框与背景" name="box">
            <el-form label-width="70px" label-position="left" size="small">
              <el-form-item label="背景">
                <el-color-picker v-model="el.style.background" @change="commit" />
                <el-input
                  v-model="el.style.background"
                  class="color-input"
                  placeholder="transparent"
                  @change="commit"
                />
              </el-form-item>
              <template v-if="el.type !== 'divider'">
                <div class="grid-2">
                  <el-form-item label="边框">
                    <el-input-number
                      v-model="el.style.borderWidth"
                      :min="0"
                      :max="20"
                      :step="1"
                      controls-position="right"
                      @change="commit"
                    />
                  </el-form-item>
                  <el-form-item label="样式">
                    <el-select v-model="el.style.borderStyle" @change="commit">
                      <el-option label="实线" value="solid" />
                      <el-option label="虚线" value="dashed" />
                      <el-option label="点线" value="dotted" />
                      <el-option label="无" value="none" />
                    </el-select>
                  </el-form-item>
                </div>
                <el-form-item label="边框色">
                  <el-color-picker v-model="el.style.borderColor" @change="commit" />
                  <el-input v-model="el.style.borderColor" class="color-input" @change="commit" />
                </el-form-item>
              </template>
              <div class="grid-2">
                <el-form-item v-if="el.type !== 'divider'" label="圆角">
                  <el-input-number
                    v-model="el.style.borderRadius"
                    :min="0"
                    :max="50"
                    :step="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
                <el-form-item v-if="el.type !== 'divider'" label="内边距">
                  <el-input-number
                    v-model="el.style.padding"
                    :min="0"
                    :max="50"
                    :step="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
              </div>
              <el-form-item label="透明度">
                <el-slider v-model="el.style.opacity" :min="0.1" :max="1" :step="0.05" @change="commit" />
              </el-form-item>
              <template v-if="el.type === 'divider'">
                <el-form-item label="线条粗细">
                  <el-input-number
                    v-model="el.props.thickness"
                    :min="1"
                    :max="20"
                    :step="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
                <el-form-item label="线条颜色">
                  <el-color-picker v-model="el.props.color" @change="commit" />
                </el-form-item>
              </template>
            </el-form>
          </el-collapse-item>

          <!-- 类型设置 -->
          <el-collapse-item v-if="hasTypeSettings" title="类型设置" name="type">
            <el-form label-width="70px" label-position="left" size="small">
              <template v-if="el.type === 'placeholder'">
                <el-form-item label="提示文字">
                  <el-input v-model="el.props.label" @change="commit" />
                </el-form-item>
              </template>


              <template v-else-if="el.type === 'image'">

                <el-form-item label="填充">
                  <el-select v-model="el.props.objectFit" @change="commit">
                    <el-option label="等比完整显示" value="contain" />
                    <el-option label="等比填满裁剪" value="cover" />
                    <el-option label="拉伸填满" value="fill" />
                  </el-select>
                </el-form-item>
                <el-form-item label="替代文字">
                  <el-input v-model="el.props.alt" @change="commit" />
                </el-form-item>
              </template>


              <template v-else-if="el.type === 'imageList'">
                <el-form-item label="每行列数">
                  <el-input-number
                    v-model="el.props.columns"
                    :min="1"
                    :max="6"
                    :step="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
                <el-form-item label="图片间距">
                  <el-input-number
                    v-model="el.props.gap"
                    :min="0"
                    :max="20"
                    :step="0.5"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
                <el-form-item label="填充">
                  <el-select v-model="el.props.objectFit" @change="commit">
                    <el-option label="等比完整显示" value="contain" />
                    <el-option label="等比填满裁剪" value="cover" />
                  </el-select>
                </el-form-item>
                <el-form-item label="显示背景">
                  <el-switch v-model="el.props.showBackground" @change="commit" />
                </el-form-item>
              </template>


              <template v-else-if="el.type === 'pageNumber'">
                <el-form-item label="格式">
                  <el-select v-model="el.props.format" @change="commit">
                    <el-option label="第X页/共Y页" value="第X页/共Y页" />
                    <el-option label="X/Y" value="X/Y" />
                    <el-option label="第X页" value="第X页" />
                  </el-select>
                </el-form-item>
                <el-form-item label="起始页码">
                  <el-input-number
                    v-model="el.props.startPage"
                    :min="1"
                    :max="999"
                    :step="1"
                    controls-position="right"
                    @change="commit"
                  />
                </el-form-item>
                <el-form-item label="单页隐藏">
                  <el-switch v-model="el.props.hideSinglePage" @change="commit" />
                </el-form-item>
                <el-form-item>
                  <span class="hint">页码为全局元素，多页自动重复；移动位置会同步到所有页。</span>
                </el-form-item>
              </template>


            </el-form>
          </el-collapse-item>
        </el-collapse>
      </div>
    </el-scrollbar>

    <TableEditorDialog v-model="tableEditorVisible" />
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import type { FieldDefinition, TemplateElement } from '../core/types'
import { ELEMENT_LABELS, FONT_FAMILIES } from '../core/constants'
import { estimateTableHeightMm } from '../core/table'
import { useReportTemplateStore } from '../store'
import TableEditorDialog from './TableEditorDialog.vue'
import PageSettingsPanel from './PageSettingsPanel.vue'
import VariableTextarea from './VariableTextarea.vue'
import CodeEditor from './CodeEditor.vue'
import ReportRichTextEditor from './ReportRichTextEditor.vue'

const store = useReportTemplateStore()
const activeGroups = ref(['bind', 'geometry', 'type'])
const fileInputRef = ref<HTMLInputElement | null>(null)
const imageListInputRef = ref<HTMLInputElement | null>(null)
const tableEditorVisible = ref(false)
const elementIdDraft = ref('')

const el = computed(() => store.selectedElement)

watch(
  el,
  value => {
    elementIdDraft.value = value?.id || ''
  },
  { immediate: true }
)
const typeLabel = computed(() =>
  store.activeGroupId ? '组合' : el.value ? ELEMENT_LABELS[el.value.type] : ''
)
const headerTitle = computed(() => {
  if (store.activeGroupId) return '组合属性'
  if (el.value) return '元素属性'
  if (store.panelView === 'page') return `第 ${store.settingsPageIndex + 1} 页设置`
  return '模板概览'
})

const variableFields = computed(() => store.availableFields)
const hasTypeSettings = computed(() =>
  ['placeholder', 'image', 'imageList', 'pageNumber'].includes(el.value?.type || '')
)
const groupPanelElements = computed(() => {
  if (store.activeGroupId) {
    return store.template.elements.filter(item => item.groupId === store.activeGroupId)
  }
  return store.selectedElements.length > 1 ? store.selectedElements : []
})
const hasGroupMembers = computed(() => groupPanelElements.value.some(item => Boolean(item.groupId)))
const groupBounds = computed(() => {
  if (store.activeGroupId) {
    const frame = store.template.groups[store.activeGroupId]
    if (frame) return { width: frame.width, height: frame.height }
  }
  const members = groupPanelElements.value
  if (members.length === 0) return { width: 0, height: 0 }
  const minX = Math.min(...members.map(item => item.x))
  const minY = Math.min(...members.map(item => item.y))
  const maxX = Math.max(...members.map(item => item.x + item.width))
  const maxY = Math.max(...members.map(item => item.y + item.height))
  return {
    width: Math.round((maxX - minX) * 10) / 10,
    height: Math.round((maxY - minY) * 10) / 10
  }
})
const gridColumns = ref(2)
const gridGap = ref(2)

interface FieldTreeNode {
  value: string
  label: string
  name: string
  path: string
  type: FieldDefinition['type']
  children?: FieldTreeNode[]
}

function toFieldTree(nodes: FieldDefinition[]): FieldTreeNode[] {
  return nodes.map(node => ({
    value: node.key,
    label: node.pathLabel || node.label,
    name: node.label,
    path: node.pathLabel || node.label,
    type: node.type,
    children: node.children && node.children.length ? toFieldTree(node.children) : undefined
  }))
}

const fieldTree = computed(() => toFieldTree(store.availableFieldTree))

function filterFieldNode(keyword: string, data: FieldTreeNode) {
  const text = String(keyword || '').trim().toLowerCase()
  if (!text) return true
  return [data.name, data.path, data.value, data.type].some(value => String(value || '').toLowerCase().includes(text))
}

const boundField = computed({
  get: () => el.value?.binding.key || el.value?.key || '',
  set: (value: string) => {
    if (!el.value) return
    el.value.binding.key = value || ''
    el.value.key = value || ''
    commit()
  }
})

function commit() {
  store.commitHistory()
}

async function onRemoveGroup() {
  if (!store.activeGroupId) return
  try {
    await ElMessageBox.confirm(
      `将删除组合及其中的 ${groupPanelElements.value.length} 个元素，可通过撤销恢复。`,
      '删除组合',
      {
        type: 'warning',
        confirmButtonText: '删除',
        cancelButtonText: '取消'
      }
    )
    store.removeGroup(store.activeGroupId)
  } catch {
    // 用户取消
  }
}

function onGroupMemberClick(item: TemplateElement) {
  if (item.groupId) store.selectGroup(item.groupId)
  store.setPrimarySelected(item.id)
}

function onGroupWidthChange(value: number | undefined) {
  if (!value || groupBounds.value.height <= 0) return
  store.resizeGroup(Number(value), groupBounds.value.height)
}

function onGroupHeightChange(value: number | undefined) {
  if (!value || groupBounds.value.width <= 0) return
  store.resizeGroup(groupBounds.value.width, Number(value))
}

function applyGridLayout() {
  store.layoutGroupGrid(gridColumns.value, gridGap.value)
}

function resetTableSize() {
  const table = el.value
  if (!table || !['table', 'dynamicTable'].includes(table.type)) return
  const height = estimateTableHeightMm(table)
  table.height = height
  store.applyZoneConstraint(table.id)
  commit()
  ElMessage.success(`已按内容恢复表格高度 ${height}mm`)
}

function onElementIdChange(value: string) {
  const element = el.value
  if (!element) return
  const current = element.id
  const next = String(value || '').trim()
  if (next === current) return
  if (!next || !/^[A-Za-z0-9_-]+$/.test(next)) {
    elementIdDraft.value = current
    ElMessage.warning('元素 ID 只能包含字母、数字、下划线或短横线')
    return
  }
  if (store.template.elements.some(item => item.id === next)) {
    elementIdDraft.value = current
    ElMessage.warning(`元素 ID「${next}」已存在`)
    return
  }
  element.id = next
  store.selectedId = store.selectedId === current ? next : store.selectedId
  store.selectedIds = store.selectedIds.map(id => (id === current ? next : id))
  elementIdDraft.value = next
  commit()
}

function onGeometryChange() {
  if (!el.value) return
  store.applyZoneConstraint(el.value.id)
  commit()
}

function onImageFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file || !el.value) return
  if (file.size > 1.5 * 1024 * 1024) {
    ElMessage.warning('图片超过 1.5MB，可能占用较多本地存储，建议改用图片 URL')
  }
  const reader = new FileReader()
  reader.onload = () => {
    if (!el.value) return
    ;(el.value.props as any).src = String(reader.result || '')
    commit()
  }
  reader.readAsDataURL(file)
  input.value = ''
}

function addImageItem() {
  if (!el.value) return
  const props = el.value.props as any
  props.images = props.images || []
  props.images.push({ src: '', alt: '' })
  commit()
}

function removeImageItem(index: number) {
  if (!el.value) return
  const props = el.value.props as any
  props.images = props.images || []
  props.images.splice(index, 1)
  commit()
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise(resolve => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => resolve('')
    reader.readAsDataURL(file)
  })
}

async function onImageListFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  if (files.length === 0 || !el.value) return
  if (files.some(file => file.size > 1.5 * 1024 * 1024)) {
    ElMessage.warning('部分图片超过 1.5MB，可能占用较多本地存储，建议改用图片 URL')
  }
  const props = el.value.props as any
  props.images = props.images || []
  const sources = await Promise.all(files.map(readFileAsDataUrl))
  if (!el.value) return
  sources.filter(Boolean).forEach(src => props.images.push({ src, alt: '' }))
  commit()
  input.value = ''
}
</script>

<style scoped lang="scss">
.property-panel {
  width: 330px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: #fff;
  border-left: 1px solid #e4e7ed;
  overflow: hidden;

  .panel-header {
    height: 44px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 14px;
    border-bottom: 1px solid #e4e7ed;
    font-size: 13px;
    font-weight: 600;
    color: #303133;

    .panel-header-right {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 400;
    }
  }

  .panel-scroll {
    flex: 1;
    min-height: 0;
  }

  .panel-body {
    padding: 8px;
  }

  .field-select-node {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-width: 0;
    font-size: 12px;

    .field-select-name {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #303133;
    }

    .field-select-key {
      flex: 0 1 46%;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: #909399;
      font-family: Consolas, Monaco, monospace;
      font-size: 11px;
    }

    .field-select-type {
      flex: none;
      color: #409eff;
      font-size: 10px;
      line-height: 16px;
    }
  }

  .table-quick-config {
    margin-bottom: 10px;
  }

  .element-head {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 10px;

    .element-id-row {
      display: flex;
      align-items: center;
      gap: 6px;

      .element-id-label {
        flex: 0 0 auto;
        color: #909399;
        font-size: 11px;
      }

      :deep(.el-input) {
        flex: 1;
        min-width: 0;
      }
    }

    .element-head-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }
  }

  .group-panel {
    margin-bottom: 10px;
    padding: 8px;
    border: 1px solid #d9ecff;
    border-radius: 6px;
    background: #f5f9ff;
  }

  .group-panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .group-panel-title {
    color: #303133;
    font-size: 12px;
    font-weight: 600;
  }

  .group-panel-actions {
    display: flex;
    gap: 6px;
  }

  .group-member-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 150px;
    margin-top: 8px;
    overflow: auto;
  }

  .group-member {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
    border-radius: 4px;
    color: #606266;
    background: #fff;
    font-size: 12px;
    cursor: pointer;

    &:hover,
    &.active {
      color: #409eff;
      background: #ecf5ff;
    }

    .group-member-name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .group-member-type {
      flex-shrink: 0;
      color: #a8abb2;
      font-size: 10px;
    }

    .group-member-tag {
      flex-shrink: 0;
      padding: 0 4px;
      border-radius: 3px;
      color: #409eff;
      background: #ecf5ff;
      font-size: 10px;
    }
  }

  .group-layout {
    margin-top: 10px;
  }

  .group-layout-title {
    margin-bottom: 6px;
    color: #909399;
    font-size: 11px;
  }

  .group-layout-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;

    :deep(.el-button) {
      width: 100%;
      margin-left: 0;
      padding: 5px 2px;
      font-size: 11px;
    }
  }

  .group-size {
    margin-top: 10px;
  }

  .group-grid-config {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 8px;
    font-size: 11px;
    color: #909399;

    :deep(.el-input-number) {
      width: 72px;
    }

    :deep(.el-button) {
      margin-left: auto;
    }
  }

  .group-size-title {
    margin-bottom: 6px;
    color: #909399;
    font-size: 11px;
  }

  .group-size-fields {
    display: flex;
    align-items: center;
    gap: 6px;

    :deep(.el-input-number) {
      width: 100px;
    }
  }

  .inline-group {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;

    :deep(.el-input-number) {
      width: 110px;
    }
  }

  .unit {
    margin-left: 6px;
    color: #909399;
    font-size: 12px;
  }

  .grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 10px;

    :deep(.el-input-number) {
      width: 100%;
    }
  }

  .color-input {
    width: 100px;
  }

  .image-list-config {
    width: 100%;
  }

  .image-list-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;

    :deep(.el-input),
    :deep(.variable-textarea) {
      flex: 1;
      min-width: 0;
    }
  }

  .image-list-actions {
    display: flex;
    gap: 6px;
  }

  .rich-text-field {
    display: block;

    :deep(.el-form-item__label) {
      width: 100% !important;
      padding: 0 0 4px;
      text-align: left;
      line-height: 1.4;
    }

    :deep(.el-form-item__content) {
      width: 100%;
      height: 160px;
      margin-left: 0 !important;
      display: flex;
      align-items: stretch;
    }
  }

  .hint {
    font-size: 11px;
    color: #a8abb2;
    line-height: 1.5;
  }

  .page-hint {
    display: block;
    margin-top: 8px;
  }

  .panel-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;

    :deep(.el-button) {
      margin-left: 0;
    }
  }
}
</style>
