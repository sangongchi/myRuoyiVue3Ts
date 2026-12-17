<template>
  <div class="page-settings-panel" :class="{ embedded }">
    <template v-if="mode === 'global'">
      <div class="settings-section">
        <div class="section-title">默认文字样式</div>
        <div class="field-row">
          <span>默认字体</span>
          <el-select
            :model-value="settings.defaultFontFamily"
            size="small"
            class="font-select"
            @change="onDefaultFontChange"
          >
            <el-option v-for="font in FONT_FAMILIES" :key="font.value" :label="font.label" :value="font.value" />
          </el-select>
        </div>
        <div class="field-row">
          <span>默认字号（px）</span>
          <el-input-number
            :model-value="settings.defaultFontSize"
            :min="6"
            :max="200"
            :step="1"
            size="small"
            @change="onDefaultFontSizeChange"
          />
        </div>
        <div class="hint">修改后会同步到当前模板的所有元素；之后新增的元素也会使用该默认值。</div>
      </div>

      <div class="settings-section">
        <div class="section-title">页面边距（mm）</div>
        <div class="margin-grid">
          <div class="field-row">
            <span>上边距</span>
            <el-input-number
              :model-value="settings.margin.top"
              :min="0"
              :max="pageHeight / 2"
              :step="1"
              size="small"
              @change="value => onMarginChange('top', value)"
            />
          </div>
          <div class="field-row">
            <span>下边距</span>
            <el-input-number
              :model-value="settings.margin.bottom"
              :min="0"
              :max="pageHeight / 2"
              :step="1"
              size="small"
              @change="value => onMarginChange('bottom', value)"
            />
          </div>
          <div class="field-row">
            <span>左边距</span>
            <el-input-number
              :model-value="settings.margin.left"
              :min="0"
              :max="pageWidth / 2"
              :step="1"
              size="small"
              @change="value => onMarginChange('left', value)"
            />
          </div>
          <div class="field-row">
            <span>右边距</span>
            <el-input-number
              :model-value="settings.margin.right"
              :min="0"
              :max="pageWidth / 2"
              :step="1"
              size="small"
              @change="value => onMarginChange('right', value)"
            />
          </div>
        </div>
      </div>

      <div class="settings-section">
        <div class="section-title">全局页眉 / 页脚高度（mm）</div>
        <div class="field-row">
          <span>页眉高度</span>
          <el-input-number
            :model-value="settings.headerHeight"
            :min="0"
            :max="pageHeight / 2"
            :step="1"
            size="small"
            @change="value => onGlobalHeightChange('headerHeight', value)"
          />
        </div>
        <div class="field-row">
          <span>页脚高度</span>
          <el-input-number
            :model-value="settings.footerHeight"
            :min="0"
            :max="pageHeight / 2"
            :step="1"
            size="small"
            @change="value => onGlobalHeightChange('footerHeight', value)"
          />
        </div>
      </div>

      <!-- <el-divider content-position="left">页面布局图示</el-divider>
      <div class="layout-preview">
        <div class="preview-page" :style="{ aspectRatio: `${pageWidth} / ${pageHeight}` }">
          <div class="preview-header" :style="{ height: percent(settings.headerHeight, pageHeight) }">
            <span>页眉</span>
          </div>
          <div class="preview-footer" :style="{ height: percent(settings.footerHeight, pageHeight) }">
            <span>页脚</span>
          </div>
          <div class="preview-margin" :style="{
            top: percent(settings.margin.top, pageHeight),
            bottom: percent(settings.margin.bottom, pageHeight),
            left: percent(settings.margin.left, pageWidth),
            right: percent(settings.margin.right, pageWidth)
          }">
            <span class="margin-label">页边距</span>
          </div>
        </div>
        <div class="preview-legend">
          <span><i class="legend-dot header"></i>页眉 {{ settings.headerHeight }}mm</span>
          <span><i class="legend-dot footer"></i>页脚 {{ settings.footerHeight }}mm</span>
          <span><i class="legend-dot margin"></i>左右边距 {{ settings.margin.left }} / {{ settings.margin.right }}mm</span>
        </div>
      </div> -->

      <div class="hint">元素不能超出左右页边距，正文元素不能超出上下边距；页眉/页脚区域不受上下边距限制。</div>

      <div class="field-row">
        <span>页面背景色</span>
        <div class="color-setting">
          <el-color-picker :model-value="settings.backgroundColor" @change="onBackgroundColorChange" />
          <el-input
            :model-value="settings.backgroundColor"
            class="page-bg-input"
            placeholder="#ffffff"
            @change="onBackgroundColorChange"
          />
        </div>
      </div>

      <div class="field-row">
        <span>打印背景色</span>
        <el-switch
          :model-value="settings.printBackground"
          @change="value => onSettingChange('printBackground', Boolean(value))"
        />
      </div>
    </template>

    <template v-else>
      <template v-if="isFirstPage">
        <div class="settings-section">
          <div class="field-row">
            <span class="section-title">是否设置首页为封面</span>
            <el-switch :model-value="settings.cover" @change="value => onSettingChange('cover', Boolean(value))" />
          </div>
          <template v-if="settings.cover">
            <div class="field-row">
              <span>封面显示页眉</span>
              <el-switch
                :model-value="settings.showHeaderOnCover"
                @change="value => onSettingChange('showHeaderOnCover', Boolean(value))"
              />
            </div>
            <div class="field-row">
              <span>封面显示页脚</span>
              <el-switch
                :model-value="settings.showFooterOnCover"
                @change="value => onSettingChange('showFooterOnCover', Boolean(value))"
              />
            </div>
          </template>
        </div>
      </template>

      <template v-if="isLastPage">
        <div class="settings-section">
          <div class="field-row">
            <span class="section-title">是否设置尾页为封尾</span>
            <el-switch
              :model-value="settings.backCover"
              @change="value => onSettingChange('backCover', Boolean(value))"
            />
          </div>
          <template v-if="settings.backCover">
            <div class="field-row">
              <span>封尾显示页眉</span>
              <el-switch
                :model-value="settings.showHeaderOnBackCover"
                @change="value => onSettingChange('showHeaderOnBackCover', Boolean(value))"
              />
            </div>
            <div class="field-row">
              <span>封尾显示页脚</span>
              <el-switch
                :model-value="settings.showFooterOnBackCover"
                @change="value => onSettingChange('showFooterOnBackCover', Boolean(value))"
              />
            </div>
          </template>
        </div>
      </template>
      <div class="settings-section">
        <div class="field-row">
          <span class="section-title">单独配置页眉</span>
          <el-switch
            :model-value="!isLinked(pageIndex, 'headerHeight')"
            @change="value => setSpecial(pageIndex, 'headerHeight', Boolean(value))"
          />
        </div>

        <div v-if="!isLinked(pageIndex, 'headerHeight')" class="field-row">
          <span>本页页眉高度</span>
          <el-input-number
            :model-value="pageHeaderHeight(pageIndex)"
            :min="0"
            :max="pageHeight / 2"
            :step="1"
            size="small"
            @change="value => onPageHeightChange(pageIndex, 'headerHeight', value)"
          />
        </div>
      </div>

      <div class="settings-section">
        <div class="field-row">
          <span class="section-title">单独配置页眉</span>
          <el-switch
            :model-value="!isLinked(pageIndex, 'footerHeight')"
            @change="value => setSpecial(pageIndex, 'footerHeight', Boolean(value))"
          />
        </div>
        <div v-if="!isLinked(pageIndex, 'footerHeight')" class="field-row">
          <span>本页页脚高度</span>
          <el-input-number
            :model-value="pageFooterHeight(pageIndex)"
            :min="0"
            :max="pageHeight / 2"
            :step="1"
            size="small"
            @change="value => onPageHeightChange(pageIndex, 'footerHeight', value)"
          />
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { PageHeaderFooterOverride, TemplateSettings } from '../core/types'
import { FONT_FAMILIES } from '../core/constants'
import { getPageFooterHeight, getPageHeaderHeight, getPageOverride } from '../core/pageLayout'
import { useReportTemplateStore } from '../store'

const props = withDefaults(
  defineProps<{
    mode?: 'global' | 'page'
    pageIndex?: number
    /** 嵌在其他面板中时去掉自身内边距 */
    embedded?: boolean
  }>(),
  {
    mode: 'global',
    pageIndex: 0
  }
)

const store = useReportTemplateStore()
const settings = computed(() => store.template.settings)
const pageHeight = computed(() => store.pageSpec.height)
const pageWidth = computed(() => store.pageSpec.width)
const isFirstPage = computed(() => props.pageIndex === 0)
const isLastPage = computed(() => props.pageIndex === settings.value.pageCount - 1)

function pageHeaderHeight(pageIndex: number): number {
  return getPageHeaderHeight(settings.value, pageIndex)
}

function pageFooterHeight(pageIndex: number): number {
  return getPageFooterHeight(settings.value, pageIndex)
}

function isLinked(pageIndex: number, field: keyof PageHeaderFooterOverride): boolean {
  const override = getPageOverride(settings.value, pageIndex)
  return !override || override[field] === undefined
}

function onDefaultFontChange(value: string) {
  store.setDefaultTextStyle('defaultFontFamily', value)
}

function onDefaultFontSizeChange(value: number | undefined) {
  store.setDefaultTextStyle('defaultFontSize', Math.max(1, Number(value) || 14))
}

function onMarginChange(field: 'top' | 'right' | 'bottom' | 'left', value: number | undefined) {
  store.updateMargin({ [field]: Math.max(0, Number(value) || 0) })
}

function onGlobalHeightChange(field: 'headerHeight' | 'footerHeight', value: number | undefined) {
  store.updateSettings({ [field]: Math.max(0, Number(value) || 0) })
}

function setSpecial(pageIndex: number, field: keyof PageHeaderFooterOverride, special: boolean) {
  store.setPageHeaderFooterLinked(pageIndex, field, !special)
}

function onPageHeightChange(pageIndex: number, field: keyof PageHeaderFooterOverride, value: number | undefined) {
  store.updatePageOverride(pageIndex, { [field]: Math.max(0, Number(value) || 0) })
}

function onBackgroundColorChange(value: string | null) {
  store.updateSettings({ backgroundColor: String(value || '').trim() || '#ffffff' })
}

type BooleanSettingKey =
  | 'cover'
  | 'backCover'
  | 'showHeaderOnCover'
  | 'showFooterOnCover'
  | 'showHeaderOnBackCover'
  | 'showFooterOnBackCover'
  | 'printBackground'

function onSettingChange(field: BooleanSettingKey, value: boolean) {
  store.updateSettings({ [field]: value } as Partial<TemplateSettings>)
}
</script>

<style scoped lang="scss">
.page-settings-panel {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;

  &.embedded {
    padding: 0;
  }

  .settings-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .section-title {
    font-size: 13px;
    font-weight: 600;
    color: #303133;
  }

  .margin-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 12px;
  }

  .font-select {
    width: 180px;
  }

  .color-setting {
    display: flex;
    align-items: center;
    gap: 6px;

    .page-bg-input {
      width: 110px;
    }
  }

  .field-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 12px;
    color: #606266;

    :deep(.el-input-number) {
      width: 96px;
    }
  }

  .hint {
    font-size: 11px;
    line-height: 1.6;
    color: #a8abb2;
  }

  .layout-preview {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 6px 0 2px;

    .preview-page {
      position: relative;
      width: 190px;
      background: #fff;
      border: 1px solid #dcdfe6;
      border-radius: 3px;
      overflow: hidden;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);

      .preview-header,
      .preview-footer {
        position: absolute;
        left: 0;
        right: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 10px;
        color: #409eff;
        background: rgba(64, 158, 255, 0.14);
        min-height: 2px;
      }

      .preview-header {
        top: 0;
        border-bottom: 1px dashed rgba(64, 158, 255, 0.4);
      }

      .preview-footer {
        bottom: 0;
        color: #b88230;
        background: rgba(230, 162, 60, 0.16);
        border-top: 1px dashed rgba(230, 162, 60, 0.45);
      }

      .preview-margin {
        position: absolute;
        border: 1px dashed rgba(64, 158, 255, 0.6);
        pointer-events: none;

        .margin-label {
          position: absolute;
          left: 4px;
          top: 2px;
          font-size: 9px;
          color: #409eff;
          background: #fff;
          padding: 0 2px;
        }
      }
    }

    .preview-legend {
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 11px;
      color: #909399;

      .legend-dot {
        display: inline-block;
        width: 8px;
        height: 8px;
        border-radius: 2px;
        margin-right: 5px;

        &.header {
          background: rgba(64, 158, 255, 0.35);
        }

        &.footer {
          background: rgba(230, 162, 60, 0.4);
        }

        &.margin {
          border: 1px dashed #409eff;
          background: transparent;
        }
      }
    }
  }
}
</style>
