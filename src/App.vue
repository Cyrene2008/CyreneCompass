<template>
  <div ref="shellRef" class="app-shell" :class="[{ dark: settings.dark, light: !settings.dark, 'reduce-motion': settings.reduceMotion, transitioning, 'compass-motion': entering || folding, 'translucent-panel': settings.compassOpacity < 100 }, `${mode}-mode`]" :style="shellStyle" @contextmenu.prevent @pointermove="noteActivity" @pointerdown="noteActivity" @keydown="noteActivity">
    <div v-show="mode === 'ball' || folding" class="ball-wrap mode-surface" :class="{ 'ball-at-origin': folding, 'ball-awakening': opening }" :style="originStyle">
      <button class="floating-ball" :class="{ 'image-error': settings.ballStyle === 'image' && failedBallImage === settings.ballImage, 'image-ball': settings.ballStyle === 'image', 'text-ball': settings.ballStyle === 'text' }" :style="ballStyle" :aria-label="t('dialCenter')" @contextmenu.prevent @pointerdown.prevent="onBallDown" @pointermove.prevent="onBallMove" @pointerup.prevent="onBallUp" @pointercancel.prevent="onBallCancel" @lostpointercapture="onBallCancel" @click="keyboardActivate($event, openCompass)">
        <img v-if="settings.ballStyle === 'image' && failedBallImage !== settings.ballImage" ref="ballImageRef" :src="settings.ballImage" alt="" @error="failedBallImage = settings.ballImage" />
        <span v-else-if="settings.ballStyle === 'text'" class="ball-text"><span v-for="line in ballTextLines" :key="line">{{ line }}</span></span>
        <Icon v-else icon="fluent:compass-northwest-24-filled" />
      </button>
    </div>

    <div v-if="mode === 'compass'" class="compass-view mode-surface" :class="{ 'compass-unfold': entering, 'compass-fold': folding }" :style="originStyle" @animationend.self="entering = false" @animationcancel.self="entering = false">
      <header class="compass-titlebar" @pointerdown="onTitlebarPointerDown" @pointermove="onTitlebarPointerMove" @pointerup="onTitlebarPointerUp" @pointercancel="onTitlebarPointerCancel" @lostpointercapture="onTitlebarPointerCancel">
        <div class="brand"><img src="/cyrene-ui.png" alt="" /><strong>Cyreneの罗盘</strong></div>
        <button class="icon-btn" :title="t('settings')" @click="openSettings"><Icon icon="fluent:settings-24-regular" /></button>
      </header>
      <main class="compass-stage">
        <div ref="gridRef" class="compass-grid">
          <component :is="item.label ? 'button' : 'span'" v-for="item in compassItems" :key="item.id" class="compass-item" :class="{ empty: !item.label }" @click="item.label && selectItem(item)">
            <template v-if="item.label"><img v-if="item.iconMode === 'custom' && item.customIcon" class="system-icon custom-item-icon" :src="item.customIcon" alt="" />
            <img v-else-if="item.iconMode !== 'iconify' && item.systemIcon" class="system-icon" :src="item.systemIcon" alt="" />
            <Icon v-else class="item-icon" :icon="item.icon || 'fluent:app-generic-24-regular'" />
            <span class="item-label">{{ item.label }}</span>
            <Icon v-if="item.children?.length" class="item-chevron" icon="fluent:chevron-right-16-regular" /></template>
          </component>
          <button class="compass-center" :aria-label="t('backToBall')" @pointerdown.prevent="onCenterPointerDown" @pointermove.prevent="onCenterPointerMove" @pointerup.prevent="onCenterPointerUp" @pointercancel.prevent="onCenterPointerCancel" @lostpointercapture="onCenterPointerCancel" @click="keyboardActivate($event, activateCenter)"><Icon :icon="breadcrumb.length ? 'fluent:arrow-left-24-regular' : 'fluent:dismiss-24-regular'" /></button>
        </div>
      </main>
      <span class="version-badge">v{{ version }}</span>
    </div>

    <div v-else-if="mode === 'settings'" class="settings-view mode-surface">
      <header class="titlebar" @pointerdown="onTitlebarPointerDown" @pointermove="onTitlebarPointerMove" @pointerup="onTitlebarPointerUp" @pointercancel="onTitlebarPointerCancel"><div class="brand"><img src="/cyrene-ui.png" alt="" /><strong>Cyreneの罗盘</strong></div><button class="icon-btn close-window-btn" :title="t('backToBall')" @click="returnToBall"><Icon icon="fluent:dismiss-24-regular" /></button></header>
      <div class="settings-layout">
        <aside class="dock"><button v-for="item in dockItems" :key="item.id" class="dock-item" :class="{ active: section === item.id }" :aria-label="t(item.label)" :aria-current="section === item.id ? 'page' : undefined" @click="selectSection(item.id)"><Icon :icon="item.icon" /><label>{{ t(item.label) }}</label></button></aside>
        <main ref="settingsContentRef" class="settings-content">
          <section v-if="section === 'general'" key="general">
            <h1>{{ t('general') }}</h1><p class="lead">{{ t('generalLead') }}</p>
            <div class="setting-card"><h2>{{ t('theme') }}</h2><div class="segmented"><button :class="{ active: settings.theme === 'peach' }" @click="setTheme('peach')">{{ t('peach') }}</button><button :class="{ active: settings.theme === 'fluent' }" @click="setTheme('fluent')">Fluent</button><button :class="{ active: settings.theme === 'custom' }" @click="setTheme('custom')">{{ t('custom') }}</button></div><SettingSelect v-model="settings.language" :label="t('language')" :options="languageOptions" @change="persist" />
            <p class="tab-compass-hint">{{ t('onlineHint') }}</p>
            <div v-if="translationStatus" class="field" role="status"><small>{{ t(translationStatus) }}</small><button v-if="['translationOffline','translationFallback','translationUnsaved'].includes(translationStatus)" class="secondary-btn" @click="retryTranslation">{{ t('retryTranslation') }}</button></div><label v-if="settings.theme === 'custom'" class="field color-field"><span>{{ t('accent') }}</span><span><input v-model="settings.accent" type="color" @change="persist" /><code>{{ settings.accent }}</code></span></label><div class="field"><span>{{ t('dark') }}</span><FluentSwitch v-model="settings.dark" @change="persist" /></div></div>
            <div class="setting-card"><h2>{{ t('appearance') }}</h2><SettingSelect v-model="settings.ballStyle" :label="t('ballStyle')" :options="ballStyleOptions" @change="persist" /><template v-if="settings.ballStyle !== 'image'"><label class="field color-field"><span>{{ t('ballColor') }}</span><input v-model="settings.ballColor" type="color" @change="persist" /></label><label v-if="settings.ballStyle === 'text'" class="field"><span>{{ t('ballText') }}</span><input class="ball-text-input" :value="settings.ballText" :placeholder="t('ballTextPlaceholder')" maxlength="4" @input="setBallText" @change="persist" /></label></template><label v-else class="field"><span>{{ t('chooseBallImage') }}</span><button class="secondary-btn" @click="chooseBallImage"><Icon icon="fluent:image-add-24-regular" />{{ t('chooseBallImage') }}</button></label><label v-if="settings.ballStyle === 'text' || settings.ballStyle === 'image'" class="field radius-field"><span>{{ t('ballRadius') }}</span><span class="radius-control"><input v-model.number="settings.ballRadius" type="range" min="0" max="50" step="1" @input="persist" /><output>{{ settings.ballRadius }}%</output></span></label><NumberField v-model="settings.ballSize" :label="t('ballSize')" unit="px" :min="44" :max="160" @change="persist"/><NumberField v-model="settings.ballOpacity" :label="t('ballOpacity')" unit="%" :min="25" :max="100" @change="persist"/><NumberField v-model="settings.compassOpacity" :label="t('compassOpacity')" unit="%" :min="55" :max="100" @change="persist"/><NumberField v-model="settings.compassSize" :label="t('compassSize')" unit="px" :min="420" :max="820" :step="10" @change="persist"/><div class="field scale-field"><span>{{ t('uiScale') }}</span><div class="scale-apply"><FluentNumberInput v-model="uiScaleDraft" unit="%" :min="50" :max="150" :step="5"/><button class="primary-btn compact-btn" @click="applyUiScale">{{ t('apply') }}</button></div></div><NumberField v-model="settings.iconSize" :label="t('iconSize')" unit="px" :min="24" :max="72" @change="persist"/><NumberField v-model="settings.fontSize" :label="t('fontSize')" unit="px" :min="11" :max="26" @change="persist"/><SettingSelect v-model="settings.fontFamily" :label="t('fontFamily')" :options="fontOptions" @change="persist" /></div>
            <div class="setting-card"><h2>{{ t('behavior') }}</h2>
              <div class="field"><span>{{ t('reduceMotion') }}</span><FluentSwitch v-model="settings.reduceMotion" :aria-label="t('reduceMotion')" aria-describedby="motion-hint" @change="persist" /></div>
              <p id="motion-hint" class="tab-compass-hint">{{ t('reduceMotionHint') }}</p>
              <div class="field"><span>{{ t('autoHide') }}</span><FluentSwitch v-model="settings.autoHide" @change="persist" /></div><NumberField v-model="settings.autoHideSeconds" :label="t('autoHideSeconds')" :unit="t('seconds')" :min="3" :max="30" @change="persist"/><div class="field"><span>{{ t('tabCompass') }}</span><FluentSwitch v-model="settings.tabCompass" @change="persist" /></div><template v-if="settings.tabCompass"><NumberField v-model="settings.tabCompassHold" :label="t('tabCompassHold')" :unit="t('seconds')" :min="0.5" :max="2" :step="0.1" @change="persist"/><div class="field"><span>{{ t('tabCompassHijack') }}</span><FluentSwitch v-model="settings.tabCompassHijack" @change="persist" /></div><p v-if="settings.tabCompassHijack" class="tab-compass-hint">{{ t('tabCompassHijackHint') }}</p><p class="tab-compass-hint">{{ t('tabCompassHint') }}</p></template></div>
            <div class="setting-card"><h2>{{ t('startup') }}</h2><div class="field"><span>{{ t('scheduled') }}</span><FluentSwitch v-model="settings.autoStart" @change="toggleStartup('scheduled')" /></div><div class="field"><span>{{ t('registry') }}</span><FluentSwitch v-model="settings.registryStart" @change="toggleStartup('registry')" /></div></div>
            <div class="setting-card"><h2>{{ t('diagnostics') }}</h2><div class="field"><span>{{ t('diagnosticsTitle') }}</span><FluentSwitch v-model="settings.diagnosticsEnabled" @change="persist" /></div><p class="tab-compass-hint">{{ t('diagnosticsHint') }}</p></div>
          </section>
          <section v-else-if="section === 'actions'" key="actions">
            <h1>{{ t('actions') }}</h1><p class="hint-line">{{ t('editorHint') }}</p>
            <div class="editor-layout">
              <div class="editor-canvas">
                <div v-if="editBreadcrumb.length" class="edit-breadcrumb"><button @click="goEditLevel(-1)"><Icon icon="fluent:arrow-left-20-regular" />{{ t('actions') }}</button><template v-for="(menu, level) in editBreadcrumb" :key="menu.id"><span>/</span><button @click="goEditLevel(level)">{{ menu.label }}</button></template></div>
                <div ref="editorGridRef" class="editor-grid" @pointermove="onGridPointerMove" @pointerup="onGridPointerUp" @pointercancel="onGridPointerCancel">
                  <template v-for="(slot, index) in editorSlots" :key="slot.item ? slot.item.id : `empty-${index}`">
                    <button v-if="slot.item" :data-id="slot.item.id" :data-index="index" class="editor-tile" :class="{ selected: selectedId === slot.item.id, submenu: !!slot.item.children, dragging: draggingId === slot.item.id, 'drop-target': hoverIndex === index }" @pointerdown="onGridPointerDown($event, slot.item)" @click="onTileClick(slot.item)">
                      <img v-if="slot.item.iconMode === 'custom' && slot.item.customIcon" class="editor-tile-icon" :src="slot.item.customIcon" alt="" />
                      <img v-else-if="slot.item.iconMode !== 'iconify' && slot.item.systemIcon" class="editor-tile-icon" :src="slot.item.systemIcon" alt="" />
                      <Icon v-else class="editor-tile-icon" :icon="slot.item.icon || 'fluent:app-generic-24-regular'" />
                      <span class="editor-tile-label">{{ slot.item.label || t('emptyAction') }}</span>
                      <Icon v-if="slot.item.children" class="editor-tile-chevron" icon="fluent:chevron-right-16-regular" />
                    </button>
                    <button v-else :data-index="index" type="button" class="editor-slot" :class="{ 'drop-target': hoverIndex === index }" :title="t('addAction')" @click="addAtSlot(index)"><Icon icon="fluent:add-16-regular" /></button>
                  </template>
                  <button class="editor-center" @click="onEditorCenter"><Icon :icon="editBreadcrumb.length ? 'fluent:arrow-left-24-regular' : 'fluent:dismiss-24-regular'" /></button>
                </div>
                <div class="button-row editor-actions"><button class="primary-btn" @click="addEditorAction(false)"><Icon icon="fluent:add-20-regular" />{{ t('addAction') }}</button><button class="secondary-btn" @click="addEditorAction(true)"><Icon icon="fluent:folder-add-20-regular" />{{ t('addSubmenu') }}</button></div>
              </div>
              <aside class="editor-side">
                <button class="drop-zone" :class="{ dragging: dragActive }" @click="browsePath"><Icon :icon="dragActive ? 'fluent:arrow-download-24-regular' : 'fluent:document-arrow-up-24-regular'" /><strong>{{ dragActive ? t('releaseToAdd') : t('dropTitle') }}</strong><small>{{ t('dropHint') }}</small></button>
                <div class="editor-inspector">
                <template v-if="selectedItem">
                <div class="inspector-head"><button class="inspector-icon" :title="t('chooseIcon')" @click="openIconPicker(selectedItem)"><img v-if="selectedItem.iconMode === 'custom' && selectedItem.customIcon" :src="selectedItem.customIcon" alt="" /><img v-else-if="selectedItem.iconMode !== 'iconify' && selectedItem.systemIcon" :src="selectedItem.systemIcon" alt="" /><Icon v-else :icon="selectedItem.icon || 'fluent:app-generic-24-regular'" /></button><strong>{{ selectedItem.label || t('emptyAction') }}</strong></div>
                <label class="field"><span>{{ t('label') }}</span><input v-model="selectedItem.label" :placeholder="t('label')" @change="persist" /></label>
                <SettingSelect :model-value="editorKindOf(selectedItem)" :label="t('operation')" :options="kindOptions" @change="setItemKind($event, selectedItem)" />
                <label v-if="!selectedItem.children" class="field"><input v-model="selectedItem.target" :placeholder="t('target')" @change="persist" /><button v-if="canBrowseTarget" class="secondary-btn browse-btn" @click="browseTarget"><Icon icon="fluent:folder-open-24-regular" />{{ t('chooseFile') }}</button></label>
                <div v-if="!selectedItem.children" class="field"><span>{{ t('administrator') }}</span><FluentSwitch v-model="selectedItem.elevated" @change="persist" /></div>
                <div class="inspector-actions">
                  <button v-if="selectedItem.children && editBreadcrumb.at(-1) !== selectedItem" class="secondary-btn" @click="enterSubmenu"><Icon icon="fluent:folder-open-24-regular" />{{ t('enterSubmenu') }}</button>
                  <button class="secondary-btn" @click="openIconPicker(selectedItem)"><Icon icon="fluent:image-edit-24-regular" />{{ t('chooseIcon') }}</button>
                  <button class="danger-btn" @click="removeSelected"><Icon icon="fluent:delete-24-regular" />{{ t('delete') }}</button>
                </div>
                </template>
                <div v-else class="inspector-empty"><Icon icon="fluent:app-generic-24-regular" /><p>{{ t('inspectorEmpty') }}</p></div>
                </div>
              </aside>
            </div>
          </section>
          <section v-else key="about">
            <h1>{{ t('about') }}</h1>
            <div class="about-hero">
              <img src="/cyrene-ui.png" alt="Cyrene" />
              <div><h2>Cyreneの罗盘</h2><p>{{ t('aboutLead') }}</p><p class="muted">{{ t('version') }} {{ version }}</p></div>
            </div>
            <div class="about-details">
              <div><span>{{ t('author') }}</span><strong>Cyrene2008 (星海昔涟)</strong></div>
              <div><span>{{ t('copyright') }}</span><strong>Copyright (C) Cyrene2008 2026. All Rights Reserved.</strong></div>
              <div><span>{{ t('license') }}</span><button class="inline-link" @click="openExternal('https://www.gnu.org/licenses/gpl-3.0.html')">GNU GPLv3<Icon icon="fluent:open-24-regular" /></button></div>
            </div>
            <div class="about-actions"><button class="secondary-btn" @click="openExternal('https://github.com/Cyrene2008/CyreneCompass')"><Icon icon="fluent:code-24-regular" />{{ t('openRepository') }}</button></div>
            <div class="about-powered"><Icon icon="fluent:code-24-regular" /><div><button class="inline-link powered-name" @click="openExternal('https://fluent.cyrene.hk')">Powered by VueFluentWidgets<Icon icon="fluent:open-24-regular" /></button><small>Fluent Design System for Vue · MIT License</small></div></div>
            <div class="contributors-section"><h2>{{ t('contributors') }}</h2><div class="contributors-grid"><FluentCard v-for="person in contributors" :key="person.github" class="contributor-card" material="solid"><FluentPersonPicture :src="person.avatar" :display-name="person.name" :size="58" /><div><strong>{{ person.name }}</strong><span>{{ person.alias }}</span><small>{{ person.roles }}</small><button class="inline-link" @click="openExternal(`https://github.com/${person.github}`)"><Icon icon="fluent:code-24-regular" />GitHub</button></div></FluentCard></div></div>
            <div class="update-section">
              <div class="update-heading"><div><h2>{{ t('softwareUpdate') }}</h2><p>{{ updateStatusText }}</p></div><button class="secondary-btn" :disabled="updateState.checking || updateState.downloading" @click="checkForUpdates(false)"><Icon :icon="updateState.checking ? 'fluent:arrow-sync-24-regular' : 'fluent:arrow-clockwise-24-regular'" :class="{ spinning: updateState.checking }" />{{ updateState.checking ? t('checkingUpdate') : t('checkUpdate') }}</button></div>
              <template v-if="updateState.available">
                <div class="update-release"><strong>{{ t('newVersion') }} {{ updateState.version }}</strong><button v-if="updateState.releaseUrl" class="inline-link" @click="openExternal(updateState.releaseUrl)">{{ t('releaseNotes') }}<Icon icon="fluent:open-24-regular" /></button></div>
                <button class="primary-btn" :disabled="updateState.downloading || !updateState.url" @click="downloadUpdate"><Icon icon="fluent:arrow-download-24-regular" />{{ updateState.downloading ? t('installingUpdate') : t('downloadInstall') }}</button>
              </template>
              <div v-if="updateState.downloading" class="update-progress" role="progressbar" :aria-valuenow="Math.round(updateState.progress)" aria-valuemin="0" aria-valuemax="100"><span :style="{ width: `${updateState.progress}%` }"></span></div>
              <p v-if="updateState.downloading" class="update-progress-text">{{ t('downloadProgress') }} {{ Math.round(updateState.progress) }}%</p>
              <p v-if="updateState.errorKey || updateState.error" class="update-error">{{ t('updateFailed') }}：{{ updateState.errorKey ? t(updateState.errorKey) : updateState.error }}</p>
            </div>
            <button class="danger-btn" @click="beginExit"><Icon icon="fluent:power-24-regular" />{{ t('quit') }}</button>
          </section>
        </main>
      </div>
    </div>

    <IconPicker v-if="iconPickerItem" :t="t" @choose="chooseIcon" @custom="chooseCustomItemIcon" @restore="restoreSystemIcon" @close="iconPickerItem = null" />
    <div v-if="exitStage" class="modal-layer"><div class="modal confirm-modal"><Icon class="confirm-icon" icon="fluent:warning-24-filled" /><h2>{{ exitText }}</h2><div class="modal-actions"><button class="secondary-btn" @click="exitSecondary">{{ exitStage === 3 ? t('confirm') : t('cancel') }}</button><button class="primary-btn" @click="exitPrimary">{{ exitStage === 3 ? t('cancel') : t('confirm') }}</button></div></div></div>
    <div v-if="noticeKind" class="modal-layer"><div class="modal confirm-modal telemetry-notice-modal" role="dialog" aria-modal="true" aria-labelledby="telemetry-notice-title"><Icon class="confirm-icon" icon="fluent:info-24-regular" /><h2 id="telemetry-notice-title">{{ t(noticeKind === 'upgrade' ? 'diagnosticsUpgradeTitle' : 'diagnosticsFirstRunTitle') }}</h2><p>{{ t(noticeKind === 'upgrade' ? 'diagnosticsUpgradeBody' : 'diagnosticsFirstRunBody') }}</p><p class="telemetry-notice-hint">{{ t('diagnosticsHint') }}</p><div class="modal-actions"><button class="secondary-btn" @click="disableDiagnosticsFromNotice">{{ t('diagnosticsTurnOff') }}</button><button class="primary-btn" @click="dismissDiagnosticsNotice">{{ t('diagnosticsKeepOn') }}</button></div></div></div>
    <FloatingImageCropper v-if="cropSource" :source="cropSource" :title="t('cropBallImage')" :zoom-label="t('cropZoom')" :cancel-label="t('cancel')" :confirm-label="t('confirm')" @cancel="cropSource = ''" @confirm="saveCroppedBallImage" />
    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { Icon, ensureActionIcons } from './fluentIcons'
import IconPicker from './components/IconPicker.vue'
import { prefersReducedMotion } from './utils/motion'
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import './mainWindow.css'
import { FluentCard, FluentPersonPicture } from 'vue-fluent-widgets'
import { createThemeVariables, DEFAULT_ACCENT } from './theme'
import { useInterfaceLanguage } from './useInterfaceLanguage'
import { extraLanguages } from './utils/onlineLocale'
import FluentSwitch from './components/FluentSwitch.vue'
import FluentNumberInput from './components/FluentNumberInput.vue'
import NumberField from './components/SettingNumberField.vue'
import SettingSelect from './components/SettingSelect.vue'
import FloatingImageCropper from './components/FloatingImageCropper.vue'
import { createPointerMoveState, exceedsDragThreshold } from './utils/physicalDrag'
import { createWindowModeSwitch, waitForFold } from './utils/windowModeSwitch'
import { dataUrlByteLength, resolveBallRadius } from './utils/floatingBallStyle'
import { positionForRestore } from './utils/windowPosition'
import { CURRENT_VERSION, checkForUpdates, downloadUpdate, updateState } from './updater'
import { setDiagnosticsEnabled } from './utils/sentry'
import { reportError, setSensitiveValueProvider } from './utils/errorReporting'
import { getTelemetryNoticeKind, markTelemetryNoticeSeen } from './utils/telemetryNotice'

const version = CURRENT_VERSION; const mode = ref('ball'); const section = ref('general'); const breadcrumb = ref([]); const editBreadcrumb = ref([]); const toast = ref(''); const gridRef = ref(); const shellRef = ref(); const editorGridRef = ref(); const selectedId = ref(null); const hoverIndex = ref(-1); const draggingId = ref(null); const suppressNextClick = ref(false); const settingsContentRef = ref(); const reorder = ref(null); const iconPickerItem = ref(null); const exitStage = ref(0); const systemAccent = ref('#0078d4'); const cropSource = ref(''); const dragActive = ref(false); let idleTimer; const transitioning = ref(false); const cleanups = []
const contributors = [{github:'Cyrene2008',name:'Cyrene2008',alias:'星海昔涟',roles:'Main Idea · Code · Design',avatar:'/avatars/Cyrene2008.png'},{github:'LeafS825',name:'LeafS825',alias:'叶背影',roles:'Idea · Code · Design',avatar:'/avatars/LeafS825.png'}]
import { baseItems } from './utils/defaultItems'
import { readSettings, createSettingsPersistence } from './settingsPersistence'
function migrateLegacyDefaults(value){if(!value?.items)return value;const replacements=new Map([['1',['PowerPoint','fluent:slide-text-24-regular','powerpnt.exe','演示文稿','fluent:slide-text-24-regular','powerpnt.exe']],['2',['Browser','fluent:browser-24-regular','https://www.bing.com','浏览器','fluent:globe-24-regular','https://www.bing.com']],['3',['Files','fluent:folder-24-regular','','文件','fluent:folder-24-regular','explorer.exe']],['4',['Screenshot','fluent:camera-24-regular','snippingtool.exe','截图','fluent:screenshot-24-regular','snippingtool.exe']],['5',['PowerShell','fluent:code-24-regular','Get-Process | Select-Object -First 5','进程查看','fluent:code-24-regular','Get-Process | Select-Object -First 5']],['6',['Terminal','fluent:terminal-24-regular','wt.exe','终端','fluent:window-dev-tools-24-regular','wt.exe']],['7',['Calculator','fluent:calculator-24-regular','calc.exe','计算器','fluent:calculator-24-regular','calc.exe']],['8',['Tools','fluent:apps-24-regular','', '教学工具','fluent:toolbox-24-regular','']],['8-1',['Notepad','fluent:notepad-24-regular','notepad.exe','记事本','fluent:notepad-24-regular','notepad.exe']]]);const visit=items=>items?.forEach(item=>{if(!item)return;const rule=replacements.get(item.id);const oldTarget=item.target??'';if(rule&&item.label===rule[0]&&item.icon===rule[1]&&oldTarget===rule[2]){item.label=rule[3];item.icon=rule[4];if(!item.children)item.target=rule[5]}visit(item.children)});visit(value.items);return value}
function migrateSettings(saved){if(!saved)return saved;if(saved.settingsVersion!==6){const usesLegacyDefaultBall=(saved.ballStyle??'solid')==='solid'&&(saved.ballColor??DEFAULT_ACCENT).toLowerCase()===DEFAULT_ACCENT;const ballStyle=usesLegacyDefaultBall?'text':(saved.ballStyle??'text');saved={...saved,settingsVersion:6,uiScale:saved.uiScale??100,iconSize:saved.iconSize??42,fontSize:saved.fontSize??15,ballRadius:saved.ballRadius??(ballStyle==='image'?(saved.ballImageCrop?50:0):50),ballStyle,ballText:saved.ballText??'罗盘'}}const visitKinds=list=>list?.forEach(item=>{if(!item)return;if(!item.children){const k=item.kind;if(k==='script'){item.kind='app';item.script=true}else if(!['app','file','folder','url'].includes(k)){item.kind=(k==='action'||!k)&&/^https?:\/\//i.test(item.target||'')?'url':(k==='action'||!k?'app':'file')}}visitKinds(item.children)});visitKinds(saved.items);if(!saved.fontFamily)saved.fontFamily='MiSans';return saved}
const settings = ref({ settingsVersion:6,language:'zh',theme:'peach',accent:DEFAULT_ACCENT,dark:false,reduceMotion:false,ballStyle:'text',ballText:'罗盘',ballColor:DEFAULT_ACCENT,ballSize:72,ballOpacity:86,compassOpacity:100,compassSize:560,uiScale:100,iconSize:42,fontSize:15,fontFamily:'MiSans',ballImage:'/cyrene.png',ballRadius:50,autoHide:true,autoHideSeconds:10,tabCompass:true,tabCompassHold:1,tabCompassHijack:false,autoStart:false,registryStart:false,diagnosticsEnabled:true,items:baseItems() })
const uiScaleDraft = ref(settings.value.uiScale)
const persistence = createSettingsPersistence(() => settings.value, () => systemAccent.value)
onBeforeUnmount(persistence.close)
const noticeKind = ref(null)
async function loadPersistedSettings() {
  const { value, migrate } = await readSettings()
  noticeKind.value = getTelemetryNoticeKind({ hasExistingData: Boolean(value) })
  const oldVersion = value?.settingsVersion
  const saved = migrateSettings(migrateLegacyDefaults(value))
  if (saved) {
    settings.value = { ...settings.value, ...saved, settingsVersion: 6 }
    settings.value.diagnosticsEnabled = settings.value.diagnosticsEnabled !== false
    if (!Array.isArray(settings.value.items)) settings.value.items = baseItems()
    editableItems.value = settings.value.items.map(x => x ? { ...x } : x)
    uiScaleDraft.value = settings.value.uiScale
  }
  persistence.publish()
  setDiagnosticsEnabled(settings.value.diagnosticsEnabled !== false)
  if (saved && (migrate || oldVersion !== 6)) persistence.save()
}
const editableItems = ref(settings.value.items.map(x => ({...x})))
setSensitiveValueProvider(() => {
  const values = []
  const visit = list => {
    for (const item of list || []) {
      if (!item) continue
      for (const key of ['label', 'target', 'sourcePath', 'resolvedTarget']) {
        if (typeof item[key] === 'string') values.push(item[key])
      }
      visit(item.children)
    }
  }
  visit(settings.value.items)
  return values
})
const currentEditableItems = computed(() => editBreadcrumb.value.length ? editBreadcrumb.value.at(-1).children : editableItems.value)
const { t, status: translationStatus, retry: retryTranslation } = useInterfaceLanguage(() => settings.value.language)
const languageOptions = [['zh','简体中文'], ['en','English'], ['ja','日本語'], ...extraLanguages].map(([value, label]) => ({ value, label }))
const ballStyleOptions = computed(() => [['text','textBall'], ['solid','iconBall'], ['image','image']].map(([value, key]) => ({ value, label: t(key) })))
const fontOptions = ['MiSans','HarmonyOS','Segoe UI Variable','Microsoft YaHei UI'].map(value => ({ value, label: value === 'HarmonyOS' ? 'HarmonyOS Sans SC' : value }))
const dockItems = [{id:'general',icon:'fluent:settings-24-regular',label:'general'},{id:'actions',icon:'fluent:grid-24-regular',label:'actions'},{id:'about',icon:'fluent:info-24-regular',label:'about'}]
const compassItems = computed(() => Array.from({length:8},(_,i)=>(breadcrumb.value.length ? breadcrumb.value.at(-1).children : editableItems.value)[i] || {id:`empty-${i}`,label:''}))
const editorSlots = computed(() => Array.from({ length: 8 }, (_, i) => ({ item: currentEditableItems.value[i] || null })))
const ballTextLines = computed(() => {const chars=Array.from(settings.value.ballText || '罗盘').slice(0,4);return chars.length<=2?[chars.join('')]:[chars.slice(0,2).join(''),chars.slice(2).join('')]})
const shellStyle = computed(() => { const scale = mode.value === 'ball' ? 1 : settings.value.uiScale / 100; const accent = settings.value.theme === 'fluent' ? systemAccent.value : settings.value.theme === 'peach' ? DEFAULT_ACCENT : settings.value.accent; return {...createThemeVariables(accent, settings.value.dark, settings.value.theme === 'fluent'),'--ui-scale':scale,'--item-min':`${32/scale}px`,'--icon-size':`${settings.value.iconSize}px`,'--item-font-size':`${settings.value.fontSize}px`,'--font-ui':`'${settings.value.fontFamily}', 'MiSans', 'HarmonyOS', 'Segoe UI Variable', sans-serif`,'--panel-alpha':settings.value.compassOpacity/100} })
// FluentSelect teleports its list to body, outside the themed window surface.
watchEffect(() => {
  const root = document.documentElement
  for (const key of ['--font-ui','--bg-card-solid','--bg-hover','--text-primary','--accent','--accent-50','--border-default'])
    root.style.setProperty(key, shellStyle.value[key])
  root.classList.toggle('light', !settings.value.dark)
  root.classList.toggle('dark', settings.value.dark)
})
const ballStyle = computed(() => ({width:`${settings.value.ballSize}px`,height:`${settings.value.ballSize}px`,opacity:settings.value.ballOpacity/100,background:settings.value.ballStyle==='image'?'transparent':settings.value.ballColor,'--ball-radius':`${resolveBallRadius(settings.value.ballStyle,settings.value.ballRadius)}%`,'--ball-text-size':`${Math.max(12,settings.value.ballSize*(ballTextLines.value.length>1?.235:.285))}px`}))
const exitText = computed(() => t(exitStage.value === 1 ? 'quit1' : exitStage.value === 2 ? 'quit2' : 'quit3'))
const updateStatusText = computed(() => {if(updateState.value.checking)return t('checkingUpdate');if(updateState.value.available)return `${t('updateAvailable')} ${updateState.value.version}`;if(updateState.value.checked&&!updateState.value.errorKey&&!updateState.value.error)return t('latestVersion');return t('updateLead')})
function persist() {
  settings.value.items = editableItems.value
  settings.value.diagnosticsEnabled = settings.value.diagnosticsEnabled !== false
  setDiagnosticsEnabled(settings.value.diagnosticsEnabled)
  persistence.publish()
  persistence.save()
  noteActivity()
  applyCompassModeConfig()
}
let lastCompassConfig = ''
function applyCompassModeConfig() {
  const config = {enabled:!!settings.value.tabCompass,holdMs:Math.round((settings.value.tabCompassHold||1)*1000),hijack:!!settings.value.tabCompass&&!!settings.value.tabCompassHijack}
  const signature = JSON.stringify(config)
  if (signature === lastCompassConfig) return
  lastCompassConfig = signature
  invoke('set_compass_mode', config).catch(error => {
    reportError(error, { tags: { source: 'compass_mode_config' } })
    if (lastCompassConfig === signature) lastCompassConfig = ''
  })
}
async function setTheme(v){settings.value.theme=v;if(v==='peach')settings.value.accent=DEFAULT_ACCENT;if(v==='fluent')await refreshSystemAccent();persist()}
function showToast(v){toast.value=v;setTimeout(()=>toast.value='',2200)}
function dismissDiagnosticsNotice(){ markTelemetryNoticeSeen(); noticeKind.value=null }
function disableDiagnosticsFromNotice(){ settings.value.diagnosticsEnabled=false; persist(); markTelemetryNoticeSeen(); noticeKind.value=null }
const ballImageRef = ref(null)
const failedBallImage = ref(null)
const folding = ref(false)
const opening = ref(false)
const entering = ref(false)
const originStyle = ref({})
let ballScreenCenter = null
let viewGeneration = 0
function captureBallOrigin() {
  const rect = shellRef.value?.querySelector('.floating-ball')?.getBoundingClientRect()
  ballScreenCenter = rect ? { x: window.screenX + rect.left + rect.width / 2, y: window.screenY + rect.top + rect.height / 2 } : null
}
function updateFoldOrigin() {
  const scale = settings.value.uiScale / 100
  const x = ballScreenCenter ? Math.max(0, Math.min(window.innerWidth, ballScreenCenter.x - window.screenX)) : window.innerWidth / 2
  const y = ballScreenCenter ? Math.max(0, Math.min(window.innerHeight, ballScreenCenter.y - window.screenY)) : window.innerHeight / 2
  originStyle.value = { '--origin-x': `${x / scale}px`, '--origin-y': `${y / scale}px`, '--fold-scale': Math.max(.08, Math.min(.5, settings.value.ballSize / Math.max(window.innerWidth, window.innerHeight))) }
}
function resetModeMotion() { transitioning.value = false; opening.value = false; folding.value = false }
const windowModes = createWindowModeSwitch({
  initial: 'ball',
  async prepare(previous, next, signal) {
    resetModeMotion()
    transitioning.value = true
    signal.addEventListener('abort', resetModeMotion, { once: true })
    await dragFinished
    if (signal.aborted) return
    if (previous === 'ball' && next === 'compass') {
      captureBallOrigin()
      opening.value = !prefersReducedMotion(settings.value.reduceMotion)
    } else if (previous === 'compass' && next === 'ball' && !prefersReducedMotion(settings.value.reduceMotion)) {
      entering.value = false
      updateFoldOrigin()
      folding.value = true
      await waitForFold(110, signal)
    }
  },
  resize: applyWindowBounds,
  present(next, previous) {
    resetModeMotion()
    entering.value = next === 'compass' && previous === 'ball' && !prefersReducedMotion(settings.value.reduceMotion)
    if (entering.value) updateFoldOrigin()
    mode.value = next
    if (previous !== next) breadcrumb.value = []
    noteActivity()
  },
  failed(error) { resetModeMotion(); noteActivity(); showToast(String(error)) }
})
async function resizeWindow(next){
  if (next !== windowModes.desired) {
    cancelGesture()
    viewGeneration++
    clearTimeout(idleTimer)
  }
  return windowModes.request(next)
}
function applyWindowBounds(next) {
  const scale = next === 'ball' ? 1 : settings.value.uiScale / 100
  const base = next === 'compass' ? settings.value.compassSize : next === 'settings' ? 1460 : Math.max(88, settings.value.ballSize + 16)
  const width = base * scale
  const height = (next === 'compass' ? base + 70 : next === 'settings' ? 760 : base) * scale
  return invoke('set_window_mode', { mode: next, opacity: 1, width, height, animate:false })
}
function openCompass(){return resizeWindow('compass')}
function openSettings(){return resizeWindow('settings')}
function returnToBall(){return resizeWindow('ball')}
function keyboardActivate(e, action) { if (e.detail === 0) action() }
function pointerSample(e){if(e.pointerType==='touch')return{clientX:e.clientX,clientY:e.clientY,screenX:e.screenX,screenY:e.screenY};const events=typeof e.getCoalescedEvents==='function'?e.getCoalescedEvents():null;const latest=events?.length?events[events.length-1]:e;return{clientX:latest.clientX,clientY:latest.clientY,screenX:latest.screenX,screenY:latest.screenY}}
let gesture = null
let dragFinished = Promise.resolve()
let pageAnimation = null
function startPointer(e, source) {
  if (gesture || !e.isPrimary || e.button !== 0) return
  const sample = pointerSample(e)
  const target = e.currentTarget
  const pointer = createPointerMoveState({ id: e.pointerId, pointerType: e.pointerType, source, target,
    start: { x: sample.screenX, y: sample.screenY }, lastScreenX: sample.screenX, lastScreenY: sample.screenY,
    startClient: { x: sample.clientX, y: sample.clientY }, dragged: false })
  try { target.setPointerCapture(e.pointerId) } catch { return }
  gesture = pointer
  clearTimeout(idleTimer)
}
function releaseCapture(pointer) {
  if (pointer.target.hasPointerCapture?.(pointer.id)) pointer.target.releasePointerCapture(pointer.id)
}
async function saveDraggedPosition(source) {
  const win = getCurrentWindow()
  const pos = await win.outerPosition()
  if (source === 'ball') settings.value.ballPosition = { x: pos.x, y: pos.y }
  else {
    const [size, factor] = await Promise.all([win.outerSize(), win.scaleFactor()])
    const x = Math.round(pos.x + size.width / 2), y = Math.round(pos.y + size.height / 2)
    await invoke('set_ball_anchor', { x, y })
    ballScreenCenter = null
    const frame = Math.round(Math.max(88, settings.value.ballSize + 16) * factor)
    settings.value.ballPosition = { x: Math.round(x - frame / 2), y: Math.round(y - frame / 2) }
  }
  persist()
}
async function startManualDrag(pointer){const win=getCurrentWindow();const initial=await win.outerPosition();const factor=await win.scaleFactor();const grab={x:pointer.lastScreenX*factor-initial.x,y:pointer.lastScreenY*factor-initial.y};let applied=initial;let moving=false;let pending=null;const applyMove=async sample=>{const target={x:Math.round(sample.screenX*factor-grab.x),y:Math.round(sample.screenY*factor-grab.y)};if(target.x===applied.x&&target.y===applied.y)return;const moved=await invoke('move_window_clamped',target);applied={x:moved.x,y:moved.y}};return{move:async sample=>{pending=sample;if(moving)return;moving=true;try{while(pending){const s=pending;pending=null;await applyMove(s)}}finally{moving=false}},end:()=>saveDraggedPosition(pointer.source)}}
async function startContactDrag(pointer) {
  try {
    await invoke('begin_touch_drag', pointer.startClient)
  } catch { return startManualDrag(pointer) }
  return {
    move: s => invoke('update_touch_drag', { x: s.clientX, y: s.clientY }),
    async end() { await invoke('end_touch_drag'); await saveDraggedPosition(pointer.source) }
  }
}
function pointerMove(e, allowDrag = true) {
  const pointer = gesture
  if (!pointer || pointer.id !== e.pointerId || pointer.systemDrag) return
  if (pointer.pointerType === 'mouse' && (e.buttons & 1) === 0) { endPointer(e, true); return }
  const sample = pointerSample(e)
  if (!pointer.dragged) {
    if (!allowDrag || !exceedsDragThreshold(pointer.start, { x: sample.screenX, y: sample.screenY })) return
    pointer.dragged = true
    if (pointer.source === 'ball' && pointer.pointerType === 'mouse') {
      pointer.systemDrag = true
      releaseCapture(pointer)
      startSystemBallDrag(pointer, sample)
      return
    }
    attachDrag(pointer)
  }
  pointer.queue.push(sample)
}
function attachDrag(pointer) {
  pointer.drag = dragFinished.then(async () => {
    const controller = pointer.pointerType === 'mouse' ? await startManualDrag(pointer) : await startContactDrag(pointer)
    return { move: sample => Promise.resolve(controller.move(sample)).catch(() => {}), end: () => controller.end() }
  }).catch(error => { showToast(String(error)); return { move() {}, end() {} } })
}
async function startSystemBallDrag(pointer, sample) {
  const win = getCurrentWindow()
  try { await win.startDragging() } catch {
    if (gesture !== pointer) return
    pointer.systemDrag = false
    try { pointer.target.setPointerCapture(pointer.id) } catch { gesture = null; return }
    attachDrag(pointer)
    pointer.queue.push(sample)
    return
  }
  if (gesture === pointer) gesture = null
  if (mode.value !== 'ball' || windowModes.desired !== 'ball') return
  try {
    const pos = await win.outerPosition()
    await invoke('move_window_clamped', { x: pos.x, y: pos.y })
    await saveDraggedPosition('ball')
  } catch {}
  noteActivity()
}
function endPointer(e, cancelled = false) {
  const pointer = gesture
  if (!pointer || (e && pointer.id !== e.pointerId)) return false
  if (pointer.systemDrag && e?.type === 'lostpointercapture') return false
  gesture = null
  releaseCapture(pointer)
  if (pointer.dragged && !pointer.systemDrag) {
    if (e && !cancelled) pointer.queue.push(pointerSample(e))
    dragFinished = (async () => {
      try { await pointer.queue.flush(); await (await pointer.drag).end() }
      catch (error) { showToast(String(error)) }
      finally { pointer.queue.clear() }
    })()
  }
  noteActivity()
  return !cancelled && !pointer.dragged
}
function onCenterPointerDown(e) { startPointer(e, 'center') }
function onCenterPointerMove(e) { pointerMove(e, !breadcrumb.value.length) }
async function animateCompassPage(direction, change) {
  pageAnimation?.cancel()
  change()
  if (prefersReducedMotion(settings.value.reduceMotion)) return
  const generation = viewGeneration
  await nextTick()
  if (mode.value !== 'compass' || generation !== viewGeneration) return
  pageAnimation = gridRef.value?.animate([{ opacity: .78, transform: `translateX(${direction * 10}px)` }, { opacity: 1, transform: 'none' }], { duration: 115, easing: 'ease-out' })
}
function activateCenter() { if (breadcrumb.value.length) animateCompassPage(-1, () => breadcrumb.value.pop()); else returnToBall() }
function onCenterPointerUp(e) { if (endPointer(e)) activateCenter() }
function onCenterPointerCancel(e) { endPointer(e, true) }
function onTitlebarPointerDown(e) {
  if (e.target.closest('button,input,select,textarea,a')) return
  e.preventDefault(); startPointer(e, 'titlebar')
}
function onTitlebarPointerMove(e) { pointerMove(e) }
function onTitlebarPointerUp(e) { endPointer(e) }
function onTitlebarPointerCancel(e) { endPointer(e, true) }
let launching = false
async function selectItem(item) {
  if (!item.label || launching) return
  if (Array.isArray(item.children)) { await animateCompassPage(1, () => breadcrumb.value.push(item)); noteActivity(); return }
  const generation = viewGeneration
  launching = true
  try {
    await invoke('execute_action', { target: item.target || '', elevated: !!item.elevated, script: !!item.script })
    if (viewGeneration === generation && mode.value === 'compass') returnToBall()
  } catch (e) { showToast(String(e)) } finally { launching = false }
}
function noteActivity() {
  clearTimeout(idleTimer)
  if (gesture || mode.value !== 'compass' || windowModes.desired !== 'compass' || !settings.value.autoHide) return
  idleTimer = setTimeout(returnToBall, Math.max(3, Math.min(30, settings.value.autoHideSeconds)) * 1000)
}
async function ingestPaths(paths){for(const path of paths){const list=currentEditableItems.value;if(list.length>=8&&!list.some(x=>!x?.label)){showToast(t('menuFull'));break}try{const meta=await invoke('inspect_path',{path});const empty=list.findIndex(x=>!x?.label);const item={id:crypto.randomUUID(),label:meta.label,target:meta.target||meta.path,resolvedTarget:meta.resolved_target,sourcePath:meta.path,kind:meta.kind==='folder'?'folder':'file',systemIcon:meta.icon_data_url,iconMode:'system',icon:'fluent:app-generic-24-regular',elevated:false};if(empty>=0)list[empty]=item;else list.push(item)}catch(e){showToast(`${t('inspectFailed')}: ${e}`)}}persist()}
async function browsePath(){const paths=await open({multiple:true,directory:false});if(paths)ingestPaths(Array.isArray(paths)?paths:[paths])}
async function chooseBallImage(){const path=await open({multiple:false,filters:[{name:'Images',extensions:['png','jpg','jpeg','webp']} ]});if(!path)return;try{const source=await invoke('read_visual_data_url',{path});if(dataUrlByteLength(source)>12*1024*1024){showToast(t('imageTooLarge'));return}cropSource.value=source}catch(e){showToast(String(e))}}
function saveCroppedBallImage(source){settings.value.ballImage=source;settings.value.ballStyle='image';cropSource.value='';persist()}
function setBallText(e){settings.value.ballText=Array.from(e.target.value).slice(0,4).join('');e.target.value=settings.value.ballText}
function addAction(menu){const list=currentEditableItems.value;if(list.filter(x=>x?.label).length>=8){showToast(t('menuFull'));return}const item={id:crypto.randomUUID(),label:t(menu?'newMenu':'emptyAction'),icon:'fluent:app-generic-24-regular',iconMode:'iconify',target:'',kind:menu?'submenu':'file',children:menu?[]:undefined,elevated:false};const empty=list.findIndex(x=>!x?.label);if(empty>=0)list[empty]=item;else list.push(item);persist();return item.id}
function clearItem(i){currentEditableItems.value[i]=null;persist()};function openIconPicker(item){iconPickerItem.value=item};function chooseIcon(name){iconPickerItem.value.icon=name;iconPickerItem.value.iconMode='iconify';persist();iconPickerItem.value=null};async function chooseCustomItemIcon(){const path=await open({multiple:false,filters:[{name:'Images',extensions:['png','jpg','jpeg','webp','gif','bmp']} ]});if(!path)return;try{iconPickerItem.value.customIcon=await invoke('read_visual_data_url',{path});iconPickerItem.value.iconMode='custom';persist();iconPickerItem.value=null}catch(e){showToast(String(e))}}function restoreSystemIcon(){iconPickerItem.value.iconMode='system';persist();iconPickerItem.value=null}
function resetReorder(){const state=reorder.value;reorder.value=null;hoverIndex.value=-1;draggingId.value=null;clearTimeout(state?.timer);if(state?.active){const tileEl=state.rowEl;if(tileEl){tileEl.style.transform='';tileEl.style.zIndex='';tileEl.style.transition='';tileEl.classList.remove('dragging');if(tileEl.hasPointerCapture?.(state.pointerId))tileEl.releasePointerCapture(state.pointerId)}removeReorderScrollGuard()}}
function preventReorderScroll(e){if(reorder.value?.active)e.preventDefault()}
function addReorderScrollGuard(){document.addEventListener('touchmove',preventReorderScroll,{passive:false,capture:true})}
function removeReorderScrollGuard(){document.removeEventListener('touchmove',preventReorderScroll,{capture:true})}
function startGridReorder(){const state=reorder.value;if(!state||state.active)return;const tileEl=editorGridRef.value?.querySelector(`[data-id="${state.id}"]`);if(!tileEl){resetReorder();return}state.active=true;state.rowEl=tileEl;const rect=tileEl.getBoundingClientRect();state.startIndex=currentEditableItems.value.findIndex(x=>x&&x.id===state.id);state.grabX=state.lastClientX-rect.left;state.grabY=state.lastClientY-rect.top;state.offsetX=0;state.offsetY=0;draggingId.value=state.id;addReorderScrollGuard();tileEl.setPointerCapture?.(state.pointerId);tileEl.classList.add('dragging');tileEl.style.zIndex='40';tileEl.style.transition='none'}
function onGridPointerDown(e,item){if(section.value!=='actions'||transitioning.value)return;if(e.pointerType==='mouse'&&e.button!==0)return;clearTimeout(reorder.value?.timer);e.currentTarget.setPointerCapture?.(e.pointerId);reorder.value={id:item.id,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,lastClientX:e.clientX,lastClientY:e.clientY,kind:e.pointerType,armed:e.pointerType!=='touch',active:false,timer:null,armX:e.clientX,armY:e.clientY};if(e.pointerType==='touch')reorder.value.timer=setTimeout(()=>{if(reorder.value){reorder.value.armed=true;reorder.value.lastClientX=reorder.value.armX;reorder.value.lastClientY=reorder.value.armY;startGridReorder()}},320)}
function onGridPointerMove(e){const state=reorder.value;if(!state||e.pointerId!==state.pointerId)return;state.lastClientX=e.clientX;state.lastClientY=e.clientY;if(!state.active){const moved=Math.max(Math.abs(e.clientX-state.startX),Math.abs(e.clientY-state.startY));if(state.armed){if(moved>6)startGridReorder()}else if(moved>6){resetReorder();return}if(!state.active)return}const tileEl=state.rowEl;const rect=tileEl.getBoundingClientRect();const untransformedLeft=rect.left-(state.offsetX||0);const untransformedTop=rect.top-(state.offsetY||0);state.offsetX=e.clientX-(state.grabX+untransformedLeft);state.offsetY=e.clientY-(state.grabY+untransformedTop);tileEl.style.transform=`translate(${state.offsetX}px,${state.offsetY}px)`;const cells=[...editorGridRef.value.querySelectorAll('[data-index]')].filter(el=>!el.classList.contains('dragging'));let best=-1;let bestDist=Infinity;const consider=(cx,cy,index)=>{const d=(e.clientX-cx)**2+(e.clientY-cy)**2;if(d<bestDist){bestDist=d;return index}return best};for(const cell of cells){const r=cell.getBoundingClientRect();best=consider(r.left+r.width/2,r.top+r.height/2,Number(cell.dataset.index))}best=consider(untransformedLeft+rect.width/2,untransformedTop+rect.height/2,-1);if(hoverIndex.value!==best)hoverIndex.value=best;const container=settingsContentRef.value;if(container){const r=container.getBoundingClientRect();const zone=32;if(e.clientY>r.bottom-zone)container.scrollTop+=Math.min(18,e.clientY-r.bottom+zone+8);else if(e.clientY<r.top+zone)container.scrollTop-=Math.min(18,r.top+zone-e.clientY+8)}}
function finishGridReorder(e,cancelled=false){const state=reorder.value;if(!state)return;if(state.active){const tileEl=state.rowEl;if(tileEl){tileEl.style.transition='';tileEl.style.transform='';tileEl.style.zIndex='';tileEl.classList.remove('dragging');if(tileEl.hasPointerCapture?.(state.pointerId))tileEl.releasePointerCapture(state.pointerId)}const target=hoverIndex.value;if(!cancelled&&target>=0&&target!==state.startIndex&&state.startIndex>=0){const items=currentEditableItems.value;for(let k=items.length;k<=target;k++)items[k]=null;const moved=items[state.startIndex]??null;items[state.startIndex]=items[target]??null;items[target]=moved}hoverIndex.value=-1;draggingId.value=null;suppressNextClick.value=true;setTimeout(()=>{suppressNextClick.value=false},0);persist()}resetReorder()}
function onGridPointerUp(e){finishGridReorder(e)};function onGridPointerCancel(e){finishGridReorder(e,true)}
const selectedItem = computed(() => {const id=selectedId.value;if(!id)return null;const current=currentEditableItems.value.find(x => x && x.id === id);if(current)return current;const menu=editBreadcrumb.value.at(-1);return menu&&menu.id===id?menu:null})
  const kindOptions = computed(() => [{value:'app',label:t('appType')},{value:'file',label:t('fileType')},{value:'folder',label:t('folderType')},{value:'url',label:t('urlType')},{value:'submenu',label:t('submenuType')}])
  const canBrowseTarget = computed(() => {const item=selectedItem.value;return !!item&&!item.children&&['file','folder'].includes(editorKindOf(item))})
  async function browseTarget(){const item=selectedItem.value;if(!item)return;const kind=editorKindOf(item);const path=await open({multiple:false,directory:kind==='folder'});if(path){item.target=path;persist()}}
function editorKindOf(item){return item.children ? 'submenu' : (item.kind || 'file')}
function setItemKind(kind,item){if(kind==='submenu'){item.kind='submenu';item.children=item.children||[];item.target=''}else{item.kind=kind;delete item.children;delete item.script}persist()}
function onTileClick(item){if(suppressNextClick.value){suppressNextClick.value=false;return}if(item.children){editBreadcrumb.value.push(item);selectedId.value=item.id;return}selectedId.value=selectedId.value===item.id?null:item.id}
function enterSubmenu(){const item=selectedItem.value;if(!item||editBreadcrumb.value.at(-1)===item)return;editBreadcrumb.value.push(item)}
function removeSelected(){const item=selectedItem.value;if(!item)return;if(editBreadcrumb.value.at(-1)===item)goEditLevel(editBreadcrumb.value.length-2);const index=currentEditableItems.value.findIndex(x=>x&&x.id===item.id);if(index>=0)clearItem(index);selectedId.value=null}
function onEditorCenter(){if(editBreadcrumb.value.length)goEditLevel(editBreadcrumb.value.length-2);else returnToBall()}
function addEditorAction(menu){const id=addAction(menu);if(id)selectedId.value=id}
function addAtSlot(index,menu=false){const list=currentEditableItems.value;if(list.filter(x=>x?.label).length>=8){showToast(t('menuFull'));return}const item={id:crypto.randomUUID(),label:t(menu?'newMenu':'emptyAction'),icon:'fluent:app-generic-24-regular',iconMode:'iconify',target:'',kind:menu?'submenu':'file',children:menu?[]:undefined,elevated:false};for(let k=list.length;k<=index;k++)list[k]=null;list[index]=item;persist();selectedId.value=item.id}
async function toggleStartup(modeName){persist();try{await invoke('configure_startup',{enabled:modeName==='scheduled'?settings.value.autoStart:settings.value.registryStart,mode:modeName});showToast(t('startupUpdated'))}catch(e){showToast(String(e))}}
function beginExit(){exitStage.value=1};function exitSecondary(){if(exitStage.value===1){exitStage.value=0}else if(exitStage.value===2){exitStage.value=3}else{invoke('quit_app').catch(()=>window.close())}}function exitPrimary(){if(exitStage.value===1){exitStage.value=2}else{exitStage.value=0}}
function onBallDown(e) { startPointer(e, 'ball') }
function onBallMove(e) { pointerMove(e) }
function onBallUp(e) { if (endPointer(e)) openCompass() }
function onBallCancel(e) { endPointer(e, true) }
function goEditLevel(level){editBreadcrumb.value=level<0?[]:editBreadcrumb.value.slice(0,level+1);const menu=editBreadcrumb.value.at(-1);selectedId.value=menu?menu.id:null}
function selectSection(id) {
  if (id === section.value) return
  section.value = id
  if (settingsContentRef.value) settingsContentRef.value.scrollTop = 0
}
async function refreshSystemAccent(){try{systemAccent.value=await invoke('system_accent')}catch{systemAccent.value='#0078d4'}}
async function openExternal(url){try{await invoke('open_external',{url})}catch(e){showToast(String(e))}}
async function applyUiScale(){settings.value.uiScale=uiScaleDraft.value;persist();if(mode.value==='settings'){const scale=settings.value.uiScale/100;try{await invoke('set_window_mode',{mode:'settings',opacity:1,width:1460*scale,height:760*scale,animate:false})}catch{}}}
function preventGlobalShortcuts(e){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&!e.target?.isContentEditable&&!e.target?.closest?.('input, textarea'))e.preventDefault()}
function preventDrag(e){e.preventDefault()}
function preventContextMenu(e){e.preventDefault()}
let startupComplete = false
let waitingIntent = null
let intentNumber = 0
let disposed = false
async function handleIntent(kind, itemId) {
  if (!startupComplete) { waitingIntent = { kind, itemId }; return }
  const number = ++intentNumber
  if (kind === 'settings') { await openSettings(); return }
  if (!itemId && mode.value === 'settings' && windowModes.desired === 'settings') return
  await openCompass()
  if (number !== intentNumber || mode.value !== 'compass' || !itemId) return
  const item = editableItems.value.find(x => x?.id === itemId)
  if (item?.children) breadcrumb.value = [item]
}
async function keepListener(promise) {
  try { const unlisten = await promise; if (disposed) unlisten(); else cleanups.push(unlisten) } catch {}
}
async function prepareBallAssets() {
  await nextTick()
  const image = ballImageRef.value
  if (image) {
    try { await image.decode() } catch { failedBallImage.value = settings.value.ballImage }
  } else if (settings.value.ballStyle === 'text' && document.fonts) {
    const label = shellRef.value?.querySelector('.ball-text')
    if (label) {
      const style = getComputedStyle(label)
      await document.fonts.load(`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, label.textContent).catch(() => {})
    }
  }
  await nextTick()
}
function lostPointer(e) {
  if (gesture?.target === e.target) endPointer(e, true)
}
function cancelGesture() { endPointer(null, true) }
onMounted(async () => {
  document.addEventListener('keydown', preventGlobalShortcuts, true)
  document.addEventListener('dragstart', preventDrag, true)
  document.addEventListener('contextmenu', preventContextMenu, true)
  document.addEventListener('lostpointercapture', lostPointer, true)
  window.addEventListener('blur', cancelGesture)
  const listeners = Promise.all([
    keepListener(listen('compass-show-requested', e => handleIntent('compass', e.payload?.itemId))),
    keepListener(listen('compass-settings-requested', () => handleIntent('settings')))
  ])
  try {
    await loadPersistedSettings()
  } catch {}
  const assets = prepareBallAssets()
  try {
    await applyWindowBounds('ball')
    if (settings.value.ballPosition) {
      const restored = await invoke('restore_ball_position', positionForRestore(settings.value.ballPosition))
      if (restored?.reset) { settings.value.ballPosition = { x: restored.x, y: restored.y }; persist() }
    }
  } catch {}
  await Promise.allSettled([assets, listeners])
  if (disposed) return
  startupComplete = true
  if (waitingIntent) { const { kind, itemId } = waitingIntent; waitingIntent = null; handleIntent(kind, itemId) }
  // Hidden WebView2 windows need not produce animation frames. DOM, image, font
  // and native bounds are ready here without waiting for a hidden-window rAF.
  try { await invoke('main_window_ready') } catch {}
  ensureActionIcons(editableItems.value).catch(() => {})
  if (settings.value.theme === 'fluent') refreshSystemAccent().then(persistence.publish)
  applyCompassModeConfig()
  checkForUpdates(true)
  keepListener(getCurrentWindow().onDragDropEvent(e => {
    const accepts = mode.value === 'settings' && section.value === 'actions'
    dragActive.value = accepts && (e.payload.type === 'enter' || e.payload.type === 'over')
    if (e.payload.type === 'drop' && accepts) ingestPaths(e.payload.paths)
    if (e.payload.type === 'drop' || e.payload.type === 'leave') dragActive.value = false
  }))
})
onBeforeUnmount(() => {
  disposed = true
  cancelGesture()
  pageAnimation?.cancel()
  clearTimeout(idleTimer)
  document.removeEventListener('keydown', preventGlobalShortcuts, true)
  document.removeEventListener('dragstart', preventDrag, true)
  document.removeEventListener('contextmenu', preventContextMenu, true)
  document.removeEventListener('lostpointercapture', lostPointer, true)
  window.removeEventListener('blur', cancelGesture)
  cleanups.forEach(fn => fn())
})
</script>
