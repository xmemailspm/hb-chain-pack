<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Icon, Popup, showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import 'vant/es/dialog/style'
import 'vant/es/icon/style'
import 'vant/es/popup/style'
import 'vant/es/toast/style'
import { exportGroupRecords, SettingsApiError, updateVisibility, type ClaimVisibility, fetchSettings, stopAllAuto, updateAuto, updateGroupSync, updateNotify, type ClaimDelay, type NotifySettings, type SettingsContext, type SettingsData } from '@/api/settings'
import { getSettingsStart } from '@/utils/packetId'
import { getTelegramInitData, waitTelegramInitData } from '@/utils/telegramInitData'

const route = useRoute()
const settings = ref<SettingsData | null>(null)
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const minAmount = ref('')
const maxAmount = ref('')
const profit = ref('0')
const loss = ref('0')
const useSystem = ref(true)
const preset = ref<Exclude<ClaimDelay, null>>(0)
// 滑块以秒展示，快捷档和保存接口共用同一毫秒值，拖动时不发请求。
const delaySeconds = computed({
  get: () => preset.value / 1000,
  set: (seconds: number) => { preset.value = seconds * 1000 }
})
const options = [{ ms: 0, label: '秒包' }, { ms: 15000, label: '15 秒' }, { ms: 30000, label: '30 秒' }] as const
const autoChoice = ref<'enabled' | 'disabled'>('disabled')
const showExport = ref(false)
const exporting = ref(false)
const savingExportFile = ref(false)
const preparedExport = shallowRef<{ file: File; url: string }>()
const exportSaveMessage = ref('')
const downloadRequested = ref(false)
type ExportFileHandle = {
  createWritable: () => Promise<{
    write: (file: Blob) => Promise<void>
    close: () => Promise<void>
    abort: () => Promise<void>
  }>
}
const browser = window as Window & { showSaveFilePicker?: (options: { suggestedName: string }) => Promise<ExportFileHandle> }
const isIOS = window.Telegram?.WebApp?.platform === 'ios' || /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isMobile = isIOS || /android/i.test(window.Telegram?.WebApp?.platform || '') || /Android/.test(navigator.userAgent)
const canChooseSaveLocation = !isMobile && typeof browser.showSaveFilePicker === 'function'
const canShareExport = computed(() => Boolean(isMobile && preparedExport.value && typeof navigator.share === 'function' &&
  navigator.canShare?.({ files: [preparedExport.value.file] })))
const exportSaveHelp = computed(() => {
  if (!isIOS) return '通常保存在「下载」文件夹，也可在下载记录中按文件名查找。'
  return canShareExport.value ? '在系统分享菜单中选择「存储到文件」。' : '打开 Excel 后，如显示预览，点分享并选择「存储到文件」。'
})
const exportDenied = ref(false)
const exportToday = ref('')
const startDate = ref('')
const endDate = ref('')
const beijingDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' })
let active = false
let controller: AbortController | undefined
let exportController: AbortController | undefined

const groupId = computed(() => typeof route.query.groupId === 'string' ? route.query.groupId : getSettingsStart(route)?.groupId || '')
const robotId = computed(() => typeof route.query.robotId === 'string' ? route.query.robotId : getSettingsStart(route)?.robotId || '')
const hasContext = computed(() => Boolean(groupId.value && robotId.value))
const context = computed<SettingsContext>(() => ({ groupId: groupId.value, robotId: robotId.value, initData: getTelegramInitData() }))
const group = computed(() => settings.value?.group)
const canExport = computed(() => !loading.value && !error.value && !exportDenied.value &&
  group.value?.groupId === groupId.value && group.value?.canExport === true)
const exportDateError = computed(() => {
  if (!startDate.value || !endDate.value) return '请选择开始和结束日期'
  const start = calendarDate(startDate.value)
  const end = calendarDate(endDate.value)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '请选择有效日期'
  if (startDate.value > exportToday.value || endDate.value > exportToday.value) return '不能选择未来日期'
  if (start > end) return '开始日期不能晚于结束日期'
  if ((end - start) / 86400000 >= 31) return '最多可导出 31 天，含开始和结束日期'
  return ''
})
const rules = computed(() => group.value?.timing)
const systemRule = computed(() => {
  const r = rules.value
  if (!r) return ''
  const mode = ['手动优先', '自动优先', '公平模式'][r.priority]
  const protection = r.priority === 2 || !r.protectMs ? '无保护期' : '保护 ' + r.protectMs / 1000 + ' 秒'
  const range = r.min === r.max ? '固定 ' + r.min / 1000 : '随机 ' + r.min / 1000 + '～' + r.max / 1000
  return mode + ' · ' + protection + ' · 系统延迟 ' + range + ' 秒'
})
const isOwner = computed(() => settings.value?.isOwner === true)
// 旧服务不回传范围，不能让玩家误以为已启用筛选。
const supportsRange = computed(() => group.value?.minAmount !== undefined && group.value?.maxAmount !== undefined)
const rangeError = computed(() => {
  if (useSystem.value || !supportsRange.value) return ''
  const min = minAmount.value
  const max = maxAmount.value
  if ([min, max].some(v => v && !/^(0|[1-9]\d{0,11})(\.\d{1,8})?$/.test(v))) return '请输入非负金额，最多 12 位整数、8 位小数'
  // 按固定精度比较，避免浮点数舍入导致边界误判。
  const key = (v: string) => {
    const [whole, fraction = ''] = v.split('.')
    return whole.padStart(12, '0') + fraction.padEnd(8, '0')
  }
  return min && max && key(min) > key(max) ? '最低金额不能大于最高金额' : ''
})
const canSaveAuto = computed(() => !rangeError.value && group.value?.canEnable === true && /^\d+(?:\.\d{1,8})?$/.test(profit.value) && /^\d+(?:\.\d{1,8})?$/.test(loss.value))
const netLabel = computed(() => {
  const value = group.value?.net || '0'
  return value.startsWith('-') ? value : `+${value}`
})

function syncForm() {
  if (!group.value) return
  const ms = rules.value?.delayMs
  useSystem.value = ms == null
  preset.value = ms ?? 0
  minAmount.value = group.value.minAmount ?? ''
  maxAmount.value = group.value.maxAmount ?? ''
  profit.value = group.value.profit
  loss.value = group.value.loss
  autoChoice.value = group.value.enabled === 1 ? 'enabled' : 'disabled'
}
function message(cause: unknown, fallback: string) {
  const text = cause instanceof Error ? cause.message : fallback
  showFailToast({ message: text, duration: 2500, className: 'unlock-toast--error' })
  return text
}

function calendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
  const timestamp = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? timestamp : NaN
}

function openExport() {
  if (!canExport.value || exporting.value) return
  exportToday.value = beijingDate.format(new Date())
  startDate.value = exportToday.value
  endDate.value = exportToday.value
  showExport.value = true
}

function cancelExport() {
  exportController?.abort()
  exportController = undefined
  exporting.value = false
  showExport.value = false
  if (preparedExport.value) {
    const { url } = preparedExport.value
    if (downloadRequested.value) window.setTimeout(() => URL.revokeObjectURL(url), 30000)
    else URL.revokeObjectURL(url)
  }
  preparedExport.value = undefined
  downloadRequested.value = false
  savingExportFile.value = false
  exportSaveMessage.value = ''
}

async function prepareExport() {
  exportToday.value = beijingDate.format(new Date())
  if (!canExport.value || !showExport.value || exporting.value || preparedExport.value || exportDateError.value) return
  const payload = { groupId: groupId.value, startDate: startDate.value, endDate: endDate.value }
  const current = new AbortController()
  exportController = current
  exporting.value = true
  try {
    const initData = await waitTelegramInitData()
    if (current.signal.aborted || !canExport.value) return
    const { file, extension } = await exportGroupRecords({ ...payload, initData }, current.signal)
    if (current.signal.aborted) return
    const name = `群红包明细_${payload.groupId}_${payload.startDate}_${payload.endDate}.${extension}`
    const workbook = new File([file], name, { type: file.type })
    preparedExport.value = { file: workbook, url: URL.createObjectURL(workbook) }
  } catch (cause) {
    if (current.signal.aborted) return
    if (cause instanceof SettingsApiError && cause.status === 403) {
      exportDenied.value = true
      showExport.value = false
      void load()
    }
    message(cause, '导出失败，请稍后重试')
  } finally {
    if (exportController === current) {
      exportController = undefined
      exporting.value = false
    }
  }
}

function markExportDownload() {
  downloadRequested.value = true
  exportSaveMessage.value = isIOS ? '如果打开了预览，请点分享，再选「存储到文件」。' : '已请求下载，可在下载记录中按文件名查找。'
}

async function saveExportFile() {
  const prepared = preparedExport.value
  if (!prepared || savingExportFile.value) return
  savingExportFile.value = true
  exportSaveMessage.value = ''
  try {
    if (canShareExport.value) {
      await navigator.share({ files: [prepared.file] })
    } else if (canChooseSaveLocation && browser.showSaveFilePicker) {
      const handle = await browser.showSaveFilePicker({ suggestedName: prepared.file.name })
      const writer = await handle.createWritable()
      try {
        await writer.write(prepared.file)
        await writer.close()
      } catch (cause) {
        await writer.abort().catch(() => undefined)
        throw cause
      }
      if (preparedExport.value === prepared) exportSaveMessage.value = '已保存到你选择的位置。'
    }
  } catch (cause) {
    if (preparedExport.value === prepared && !(cause instanceof DOMException && cause.name === 'AbortError')) {
      exportSaveMessage.value = isIOS ? '无法打开系统分享，可以点「打开 Excel」后从预览保存。' : '无法打开系统保存，请使用「下载 Excel」。'
    }
  } finally {
    if (preparedExport.value === prepared) savingExportFile.value = false
  }
}

async function load() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = ''
  try {
    const initData = await waitTelegramInitData()
    if (current.signal.aborted) return
    if (!hasContext.value) throw new Error('缺少群 ID 或机器人 ID，请从群内设置入口打开')
    const result = await fetchSettings({ ...context.value, initData }, current.signal)
    if (current.signal.aborted) return
    settings.value = result
    syncForm()
  } catch (cause) {
    if (!current.signal.aborted) error.value = message(cause, '设置加载失败，请重试')
  } finally {
    if (controller === current) { loading.value = false; controller = undefined }
  }
}
async function saveNotify(key: keyof NotifySettings, value: boolean) {
  if (!settings.value || saving.value) return
  const old = settings.value.notify[key]
  settings.value.notify[key] = value ? 1 : 0
  saving.value = true
  try {
    const initData = await waitTelegramInitData()
    const result = await updateNotify({ ...context.value, initData }, { [key]: value ? 1 : 0 })
    settings.value.notify = result
    showSuccessToast('通知偏好已更新')
  } catch (cause) {
    settings.value.notify[key] = old
    message(cause, '通知设置保存失败')
  } finally { saving.value = false }
}
const visibilityModes = [{ value: -1, label: '跟随系统' }, { value: 1, label: '显示' }, { value: 0, label: '隐藏' }] as const

/** 使用当前已加载群的授权状态，等待保存成功再更新；切群后的旧响应不覆盖新群。 */
async function saveVisibility(value: ClaimVisibility) {
  const current = group.value
  const target = context.value
  if (!current || current.claimVisibility === undefined || current.claimVisibility === value ||
      current.groupId !== target.groupId || saving.value) return
  saving.value = true
  try {
    const result = await updateVisibility({ ...target, initData: await waitTelegramInitData() }, value)
    if (group.value !== current) return
    current.claimVisibility = result
    showSuccessToast('本群金额显示设置已更新')
  } catch (cause) {
    message(cause, '本群金额显示设置保存失败')
  } finally { saving.value = false }
}
async function saveSync(value: boolean) {
  if (!settings.value?.group.canSync || saving.value) return
  const old = settings.value.group.sync
  settings.value.group.sync = value ? 1 : 0
  saving.value = true
  try {
    const initData = await waitTelegramInitData()
    const result = await updateGroupSync({ ...context.value, initData }, value ? 1 : 0)
    settings.value.group.sync = result.sync
    showSuccessToast('官方群同步设置已更新')
  } catch (cause) {
    settings.value.group.sync = old
    message(cause, '官方群同步设置保存失败')
  } finally { saving.value = false }
}
async function saveAuto() {
  if (!settings.value || !canSaveAuto.value || saving.value) return
  saving.value = true
  try {
    const initData = await waitTelegramInitData()
    await updateAuto({ ...context.value, initData }, {
      enabled: 1, ...(rules.value ? { delayMs: useSystem.value ? null : preset.value } : {}),
      ...(!useSystem.value && supportsRange.value ? { minAmount: minAmount.value, maxAmount: maxAmount.value } : {}),
      profit: profit.value, loss: loss.value, version: settings.value.group.version
    })
    showSuccessToast('自动抢包设置已更新')
    await load()
  } catch (cause) { message(cause, '自动抢包设置保存失败') } finally { saving.value = false }
}
async function stopCurrent() {
  if (saving.value) return
  saving.value = true
  try {
    const initData = await waitTelegramInitData()
    await updateAuto({ ...context.value, initData }, { enabled: 0 })
    showSuccessToast('已停止本群自动抢包')
    await load()
  } catch (cause) { message(cause, '停止自动抢包失败') } finally { saving.value = false }
}
async function stopAll() {
  if (saving.value) return
  try {
    await showConfirmDialog({ title: '停止所有群自动抢包？', message: '这会停止本人在所有群运行中的自动抢包，并停用止盈止损。', confirmButtonText: '确认停止', cancelButtonText: '取消', showCancelButton: true })
  } catch { return }
  saving.value = true
  try {
    const initData = await waitTelegramInitData()
    await stopAllAuto({ ...context.value, initData })
    showSuccessToast('已停止所有群自动抢包')
    await load()
  } catch (cause) { message(cause, '一键停止失败') } finally { saving.value = false }
}
watch([groupId, robotId], () => {
  if (!active || route.name !== 'settings') return
  cancelExport()
  exportDenied.value = false
  void load()
})
onActivated(() => {
  active = true
  exportDenied.value = false
  void load()
})
function deactivate() {
  active = false
  controller?.abort()
  cancelExport()
}
onDeactivated(deactivate)
onBeforeUnmount(deactivate)
</script>

<template>
  <main class="settings-page">
    <header class="page-header"><h1>个人设置</h1></header>
    <div v-if="loading" class="state-panel">正在加载当前群设置…</div>
    <div v-else-if="error" class="state-panel error-panel"><p>{{ error }}</p><button type="button" @click="load">重新加载</button></div>
    <div v-else-if="settings" class="content">
      <section class="group-banner"><div class="group-mark">群</div><div><strong>{{ group?.groupName }}</strong><p>当前群设置与本人运行状态</p></div><span class="status-dot" :class="{ on: group?.enabled === 1 }" /></section>
      <section class="section"><div class="section-heading"><span>01</span><h2>消息通知</h2><small>通知偏好对本人所有群生效</small></div><div class="card notify-grid">
        <label
          v-for="item in [
            { key: 'claim', title: '手动领取到账', visible: true }, { key: 'autoClaim', title: '自动抢包到账', visible: true }, { key: 'rebate', title: '首包反水到账', visible: true }, { key: 'groupFee', title: '群主分成到账', visible: isOwner }, { key: 'refund', title: '过期退款到账', visible: true }
          ]"
          v-show="item.visible"
          :key="item.key"
          class="notify-item"
        ><span>{{ item.title }}</span><span class="notify-toggle"><input type="checkbox" :checked="settings.notify[item.key as keyof NotifySettings] === 1" :disabled="saving" :aria-label="item.title" @change="saveNotify(item.key as keyof NotifySettings, ($event.target as HTMLInputElement).checked)" /><i aria-hidden="true" /></span></label>
      </div></section>
      <section class="section"><div class="section-heading"><span>02</span><h2>官方群同步</h2><small>修改后影响整个群</small></div><div class="card setting-line"><div><strong>同步到官方群</strong><p v-if="!group?.canSync" class="muted">当前没有修改权限</p></div><label v-if="group?.canSync" class="switch"><input type="checkbox" :checked="group.sync === 1" :disabled="saving" @change="saveSync(($event.target as HTMLInputElement).checked)" /><i /></label></div></section>
      <section v-if="group?.claimVisibility !== undefined" class="section card timing">
        <strong>本群金额显示（仅本人）</strong>
        <div class="presets" role="group" aria-label="本群金额显示">
          <button v-for="mode in visibilityModes" :key="mode.value" type="button" :disabled="saving"
            :aria-pressed="group.claimVisibility === mode.value" @click="saveVisibility(mode.value)">{{ mode.label }}</button>
        </div>
        <small>设置本群成员开奖前能否查看自己的领取金额。其他人的金额开奖后才显示。</small>
      </section>
      <section class="section"><div class="section-heading"><span>03</span><h2>自动抢包</h2><small>只影响本人在当前群的策略</small></div><div class="card">
        <div class="status-line"><span>当前状态</span><strong :class="{ active: group?.enabled === 1 }">{{ group?.enabled === 1 ? '运行中' : '已停止' }}</strong></div>
        <div class="metrics"><div><span>本轮净盈亏</span><strong :class="{ negative: netLabel.startsWith('-') }">{{ netLabel }} U</strong></div><div><span>止盈 / 止损</span><strong>{{ group?.profit }} / {{ group?.loss }} U</strong></div></div>
        <div class="auto-actions"><button class="secondary-button" type="button" :disabled="saving || group?.enabled !== 1" @click="stopCurrent">停止本群</button><button class="danger-button" type="button" :disabled="saving" @click="stopAll">一键停止所有群</button></div>
        <div v-if="group?.canEnable" class="thresholds">
          <div v-if="rules" class="timing">
            <strong>抢包时机</strong>
            <div class="timing-mode" role="group" aria-label="抢包时机">
              <button type="button" :disabled="saving" :aria-pressed="useSystem" @click="useSystem = true">跟随系统</button>
              <button type="button" :disabled="saving" :aria-pressed="!useSystem" @click="useSystem = false">自定义</button>
            </div>
            <small v-if="useSystem">{{ systemRule }}</small>
            <template v-else>
              <div class="presets" role="group" aria-label="延迟档位">
                <button v-for="item in options" :key="item.ms" type="button" :disabled="saving" :aria-pressed="preset === item.ms" @click="preset = item.ms">{{ item.label }}</button>
              </div>
              <label class="delay-slider">
                <span>0 秒</span>
                <input v-model.number="delaySeconds" type="range" min="0" max="30" step="1"
                  :disabled="saving" aria-label="抢包延迟秒数" :aria-valuetext="delaySeconds + ' 秒'" />
                <span>30 秒</span>
              </label>
              <small>{{ preset ? '延迟 ' + preset / 1000 + ' 秒参与' : '立即参与' }}，不受手动保护期影响。</small>
              <div class="fields">
                <label>最低金额 <span>U</span><input v-model.trim="minAmount" :disabled="!supportsRange || saving" type="text" inputmode="decimal" placeholder="不限" /></label>
                <label>最高金额 <span>U</span><input v-model.trim="maxAmount" :disabled="!supportsRange || saving" type="text" inputmode="decimal" placeholder="不限" /></label>
              </div>
              <small v-if="!supportsRange">当前服务暂不支持金额范围</small>
              <small v-else-if="rangeError" role="alert" class="negative">{{ rangeError }}</small>
              <small v-else>按红包总额筛选，含上下限，留空不限。</small>
            </template>
          </div>
          <div class="fields"><label>止盈 <span>U</span><input v-model.trim="profit" type="text" inputmode="decimal" /></label><label>止损 <span>U</span><input v-model.trim="loss" type="text" inputmode="decimal" /></label></div><button class="primary-button" type="button" :disabled="saving || !canSaveAuto" @click="saveAuto">开启并保存当前策略</button></div><p v-else class="muted condition">当前不满足开启自动抢包的条件，可停止已有策略。</p>
      </div></section>
      <section class="section">
        <div class="section-heading"><span>04</span><h2>当前群信息</h2></div>
        <div class="card info-list">
          <div><span>群业务 ID</span><code>{{ group?.groupId }}</code></div>
          <div><span>止盈止损版本</span><code>{{ group?.version }}</code></div>
          <div><span>当前身份</span><strong>{{ isOwner ? '登记群主' : '普通成员' }}</strong></div>
          <div v-if="canExport">
            <span>群红包明细</span>
            <button class="export-trigger secondary-button" type="button" :disabled="exporting" @click="openExport"><Icon name="down" aria-hidden="true" />导出 Excel</button>
          </div>
        </div>
      </section>
      <p class="footer-hint">设置成功后页面会重新查询，以服务端返回状态为准。</p>
    </div>
    <Popup
      v-if="canExport"
      class="export-popup"
      :show="showExport"
      position="bottom"
      round
      teleport="body"
      :close-on-click-overlay="!exporting && !savingExportFile"
      @update:show="visible => { if (!visible) cancelExport() }"
    >
      <section class="export-panel" aria-labelledby="export-heading" :aria-busy="exporting || savingExportFile">
        <div class="export-heading">
          <span class="export-heading-icon"><Icon name="description" aria-hidden="true" /></span>
          <h2 id="export-heading">导出群红包明细</h2>
          <button class="export-close" type="button" aria-label="关闭导出" :disabled="exporting || savingExportFile" @click="cancelExport"><Icon name="cross" aria-hidden="true" /></button>
        </div>
        <form v-if="!preparedExport" class="export-form" novalidate @submit.prevent="prepareExport">
          <p class="export-help">按北京时间选择起止日期，最多导出 31 天。</p>
          <div class="export-dates">
            <label class="export-date">
              <span>开始日期</span>
              <span class="export-date-field">
                <Icon name="calendar-o" aria-hidden="true" />
                <span aria-hidden="true">{{ startDate || '请选择' }}</span>
                <input v-model="startDate" type="date" aria-label="开始日期" :max="exportToday" :disabled="exporting" required />
              </span>
            </label>
            <label class="export-date">
              <span>结束日期</span>
              <span class="export-date-field">
                <Icon name="calendar-o" aria-hidden="true" />
                <span aria-hidden="true">{{ endDate || '请选择' }}</span>
                <input v-model="endDate" type="date" aria-label="结束日期" :max="exportToday" :disabled="exporting" required />
              </span>
            </label>
          </div>
          <p v-if="exportDateError" class="export-error" role="alert">{{ exportDateError }}</p>
          <button class="primary-button export-action" type="submit" :disabled="exporting || Boolean(exportDateError)">{{ exporting ? '正在生成…' : '生成 Excel' }}</button>
        </form>
        <div v-else class="export-result">
          <div class="export-file"><Icon name="description" aria-hidden="true" /><span>{{ preparedExport.file.name }}</span></div>
          <p class="export-help">{{ exportSaveHelp }}</p>
          <div class="export-actions">
            <button v-if="canShareExport || canChooseSaveLocation" class="primary-button export-action" type="button" :disabled="savingExportFile" @click="saveExportFile">
              <Icon :name="canShareExport ? 'share-o' : 'down'" aria-hidden="true" />{{ isIOS ? '保存到文件' : canShareExport ? '分享文件' : '选择保存位置' }}
            </button>
            <a
              class="export-action"
              :class="canShareExport || canChooseSaveLocation ? 'secondary-button' : 'primary-button'"
              :href="savingExportFile ? undefined : preparedExport.url"
              :download="preparedExport.file.name"
              :aria-disabled="savingExportFile"
              @click="markExportDownload"
            ><Icon name="down" aria-hidden="true" />{{ isIOS ? '打开 Excel' : '下载 Excel' }}</a>
          </div>
          <p v-if="exportSaveMessage" class="export-help" role="status">{{ exportSaveMessage }}</p>
        </div>
      </section>
    </Popup>
  </main>
</template>

<style scoped>
.settings-page { width: min(100%, 480px); height: 100vh; height: 100dvh; margin: 0 auto; padding-top: env(safe-area-inset-top, 0px); color: #322b29; background: #fff5ef; }
.page-header { display: grid; place-items: center; height: 52px; padding: 0 16px; color: #fff; background: #f26252; }.page-header h1 { margin: 0; font-size: 18px; font-weight: 600; }
.content { height: calc(100% - 52px); overflow-y: auto; padding: 18px 15px calc(28px + env(safe-area-inset-bottom, 0px)); overscroll-behavior: contain; }.group-banner { display: flex; align-items: center; gap: 12px; padding: 17px; border-radius: 16px; color: #fff; background: linear-gradient(135deg, #ff8170, #ee594a); box-shadow: 0 8px 20px #dc645028; }.group-mark { display: grid; flex: none; place-items: center; width: 42px; height: 42px; border-radius: 12px; background: #ffffff30; font-size: 15px; font-weight: 700; }.group-banner strong { display: block; overflow: hidden; max-width: 300px; font-size: 17px; text-overflow: ellipsis; white-space: nowrap; }.group-banner p { margin: 5px 0 0; font-size: 12px; opacity: .92; }.status-dot { width: 10px; height: 10px; margin-left: auto; border-radius: 50%; background: #ffd2c9; box-shadow: 0 0 0 4px #ffffff22; }.status-dot.on { background: #a9f2b2; }
.section { margin-top: 21px; }.section-heading { display: flex; align-items: baseline; gap: 9px; margin: 0 2px 10px; }.section-heading > span { color: #ee7968; font-size: 12px; font-weight: 700; }.section-heading h2 { margin: 0; color: #5a3931; font-size: 15px; }.section-heading small { margin-left: auto; color: #ae9288; font-size: 10px; }.card { padding: 4px 16px; border: 1px solid #f6e4db; border-radius: 14px; background: #fff; box-shadow: 0 4px 16px #ae72630c; }.notify-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; padding-block: 7px; }.notify-item { display: flex; align-items: center; justify-content: space-between; min-height: 49px; border-bottom: 1px solid #f7ebe7; color: #66514b; font-size: 13px; }.notify-item:nth-last-child(-n+2) { border-bottom: 0; }.notify-toggle { position: relative; display: block; flex: none; width: 20px; height: 20px; }
.notify-toggle input { position: absolute; inset: 0; z-index: 1; width: 20px; height: 20px; margin: 0; opacity: 0; cursor: pointer; }
.notify-toggle i { display: grid; place-items: center; width: 20px; height: 20px; border: 1.5px solid #d8bcb2; border-radius: 6px; background: #fff; pointer-events: none; }
.notify-toggle i::after { width: 5px; height: 9px; border-right: 2px solid #fff; border-bottom: 2px solid #fff; transform: rotate(45deg) translate(-1px, -1px); opacity: 0; content: ''; }
.notify-toggle input:checked + i { border-color: #f26553; background: #f26553; }
.notify-toggle input:checked + i::after { opacity: 1; }
.notify-toggle input:focus-visible + i { outline: 2px solid #f6a294; outline-offset: 2px; }
.notify-toggle input:disabled { cursor: default; }
.notify-toggle input:disabled + i { opacity: .55; }
.setting-line, .status-line, .info-list > div { display: flex; align-items: center; justify-content: space-between; min-height: 62px; }.setting-line strong { font-size: 14px; }.muted { margin: 5px 0 0; color: #aa958e; font-size: 11px; }.switch input { position: absolute; opacity: 0; }.switch i { display: block; position: relative; width: 46px; height: 27px; border-radius: 20px; background: #ddd; transition: .2s; cursor: pointer; }.switch i::after { position: absolute; top: 3px; left: 3px; width: 21px; height: 21px; border-radius: 50%; background: #fff; box-shadow: 0 2px 5px #0002; transition: .2s; content: ''; }.switch input:checked + i { background: #ef6755; }.switch input:checked + i::after { transform: translateX(19px); }
.status-line { min-height: 52px; color: #78645e; font-size: 13px; }.status-line strong { color: #9a8982; }.status-line strong.active { color: #39a866; }.metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }.metrics > div { padding: 11px; border-radius: 9px; background: #fff7f2; }.metrics span { display: block; color: #a18c84; font-size: 11px; }.metrics strong { display: block; margin-top: 5px; color: #5d4037; font-size: 14px; }.metrics strong.negative { color: #d9584c; }.auto-actions { display: flex; gap: 8px; margin: 13px 0 3px; }.auto-actions button, .primary-button { flex: 1; height: 39px; border: 0; border-radius: 9px; font-size: 12px; cursor: pointer; }.secondary-button { color: #e26654; background: #fff0e9; }.danger-button { color: #fff; background: #dc6254; }.thresholds { padding-top: 8px; border-top: 1px solid #f7ebe7; }.fields { display: flex; gap: 12px; padding: 13px 0; }.fields label { position: relative; flex: 1; color: #7e635c; font-size: 12px; }.fields label span { position: absolute; right: 10px; bottom: 10px; color: #a9958e; }.fields input { display: block; width: 100%; height: 38px; margin-top: 6px; padding: 0 25px 0 10px; border: 1px solid #f2dfd6; border-radius: 8px; outline: 0; color: #53382f; background: #fffaf7; font-size: 13px; }.fields input:focus { border-color: #ef7664; }.primary-button { width: 100%; color: #fff; background: #f26553; }.auto-actions button:disabled, .primary-button:disabled { cursor: default; opacity: .45; }.condition { padding: 8px 0 13px; }.info-list > div { min-height: 45px; border-bottom: 1px solid #f7ebe7; color: #866e66; font-size: 12px; }.info-list > div:last-child { border-bottom: 0; }.info-list code, .info-list strong { color: #5c4239; font-size: 12px; }.footer-hint, .state-panel { color: #967971; font-size: 12px; text-align: center; }.footer-hint { margin: 17px 0 3px; }.state-panel { display: grid; place-items: center; height: calc(100% - 52px); padding: 30px; line-height: 1.7; }.error-panel button { margin-top: 12px; padding: 8px 15px; border: 0; border-radius: 8px; color: #fff; background: #f26553; }.error-panel p { margin: 0; }
@media (max-width: 360px) { .content { padding-inline: 12px; }.card { padding-inline: 12px; }.section-heading small { font-size: 9px; }.notify-grid { gap: 0 8px; }.notify-item { font-size: 12px; } }
@media (min-width: 481px) { .settings-page { box-shadow: 0 0 50px #182c261a; } }
.timing { display: grid; gap: 9px; margin-bottom: 16px; color: #78645e; font-size: 13px; }
.timing strong { color: #563830; font-size: 14px; }
.timing small { font-size: 12px; line-height: 1.6; }
.timing-mode, .presets { display: flex; gap: 6px; }
.timing-mode { padding: 4px; background: #faf1eb; border-radius: 13px; }
.timing button { flex: 1; min-height: 40px; color: #795a50; font-size: 14px; border-radius: 10px; background: transparent; border: 1px solid transparent; }
.timing button[aria-pressed="true"] { color: #fff; background: #ed5945; font-weight: 600; }
.delay-slider { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 10px; font-size: 12px; }
.delay-slider input { width: 100%; margin: 0; height: 36px; accent-color: #ed5945; cursor: pointer; }
.presets button { border-color: #f2ded4; }
.presets button[aria-pressed="true"] { background: #fff2eb; border-color: #f26553; color: #c93624; }
.export-trigger { display: inline-flex; align-items: center; gap: 5px; min-height: 34px; padding: 0 12px; border: 0; border-radius: 9px; font-size: 12px; cursor: pointer; }
.export-popup { right: 0; width: min(100%, 480px); margin-inline: auto; }
.export-panel { padding: 20px 16px calc(18px + env(safe-area-inset-bottom, 0px)); }
.export-heading { display: flex; align-items: center; gap: 10px; }
.export-heading h2 { flex: 1; margin: 0; color: #5a3931; font-size: 17px; }
.export-heading-icon, .export-close { display: grid; flex: none; place-items: center; width: 36px; height: 36px; border: 0; border-radius: 10px; font-size: 18px; }
.export-heading-icon { color: #c74433; background: #fff0e9; }
.export-close { color: #78645e; background: #faf4f1; cursor: pointer; }
.export-help, .export-error { margin: 10px 0 0; font-size: 12px; line-height: 1.5; }
.export-help { color: #78645e; }
.export-error { color: #c93624; }
.export-dates { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 16px 0 12px; }
.export-date { display: grid; min-width: 0; gap: 6px; color: #78645e; font-size: 12px; }
.export-date-field { position: relative; display: flex; min-width: 0; min-height: 46px; align-items: center; gap: 6px; padding: 0 8px; border: 1px solid #f2dfd6; border-radius: 10px; color: #53382f; background: #fffaf7; font-size: 14px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.export-date-field .van-icon { flex: none; color: #c74433; font-size: 16px; }
.export-date-field:focus-within { border-color: #ef7664; }
.export-date-field input { position: absolute; inset: 0; width: 100%; min-width: 0; height: 100%; margin: 0; padding: 0; opacity: 0; font-size: 16px; cursor: pointer; }
.export-date-field input::-webkit-calendar-picker-indicator { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; cursor: pointer; }
.export-file { display: flex; align-items: center; gap: 8px; margin-top: 14px; padding: 12px; border-radius: 10px; color: #53382f; background: #fff7f2; font-size: 13px; overflow-wrap: anywhere; }
.export-file .van-icon { flex: none; color: #c74433; font-size: 18px; }
.export-actions { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; margin-top: 14px; }
.export-action { display: inline-flex; width: 100%; min-height: 44px; align-items: center; justify-content: center; gap: 5px; padding: 0 8px; border-radius: 10px; font-size: 13px; text-align: center; text-decoration: none; }
.export-form > .export-action { margin-top: 6px; }
.export-trigger:disabled, .export-close:disabled, .export-action[aria-disabled="true"] { cursor: default; opacity: .45; }
</style>
