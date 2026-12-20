<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, ref } from 'vue'
import { useRoute } from 'vue-router'
import { showConfirmDialog, showFailToast, showSuccessToast } from 'vant'
import 'vant/es/dialog/style'
import 'vant/es/toast/style'
import { fetchSettings, stopAllAuto, updateAuto, updateGroupSync, updateNotify, type NotifySettings, type SettingsContext, type SettingsData } from '@/api/settings'
import { getSettingsStart } from '@/utils/packetId'
import { getTelegramInitData, waitTelegramInitData } from '@/utils/telegramInitData'

const route = useRoute()
const settings = ref<SettingsData | null>(null)
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const profit = ref('0')
const loss = ref('0')
const timing = ref<'system' | 'now' | 'preset' | 'custom'>('system')
const preset = ref(5)
const seconds = ref('')
// 只接受 0～30 秒，最多三位小数；非法输入不能回退为立即抢包。
const delayMs = computed(() => {
  if (timing.value === 'system') return null
  if (timing.value === 'now') return 0
  if (timing.value === 'preset') return preset.value * 1000
  if (!/^(0|[1-9]\d?)(\.\d{1,3})?$/.test(seconds.value) || Number(seconds.value) > 30) return -1
  return Math.round(Number(seconds.value) * 1000)
})
const autoChoice = ref<'enabled' | 'disabled'>('disabled')
let controller: AbortController | undefined

const groupId = computed(() => typeof route.query.groupId === 'string' ? route.query.groupId : getSettingsStart(route)?.groupId || '')
const robotId = computed(() => typeof route.query.robotId === 'string' ? route.query.robotId : getSettingsStart(route)?.robotId || '')
const hasContext = computed(() => Boolean(groupId.value && robotId.value))
const context = computed<SettingsContext>(() => ({ groupId: groupId.value, robotId: robotId.value, initData: getTelegramInitData() }))
const group = computed(() => settings.value?.group)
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
const canSaveAuto = computed(() => group.value?.canEnable === true && delayMs.value !== -1 && /^\d+(?:\.\d{1,8})?$/.test(profit.value) && /^\d+(?:\.\d{1,8})?$/.test(loss.value))
const netLabel = computed(() => {
  const value = group.value?.net || '0'
  return value.startsWith('-') ? value : `+${value}`
})

function syncForm() {
  if (!group.value) return
  const ms = rules.value?.delayMs
  timing.value = ms == null ? 'system' : ms === 0 ? 'now' : [5000, 10000, 20000, 30000].includes(ms) ? 'preset' : 'custom'
  preset.value = timing.value === 'preset' ? Number(ms) / 1000 : 5
  seconds.value = timing.value === 'custom' ? String(Number(ms) / 1000) : ''
  profit.value = group.value.profit
  loss.value = group.value.loss
  autoChoice.value = group.value.enabled === 1 ? 'enabled' : 'disabled'
}
function message(cause: unknown, fallback: string) {
  const text = cause instanceof Error ? cause.message : fallback
  showFailToast({ message: text, duration: 2500, className: 'unlock-toast--error' })
  return text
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
    settings.value = await fetchSettings({ ...context.value, initData }, current.signal)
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
      enabled: 1, ...(rules.value ? { delayMs: delayMs.value } : {}), profit: profit.value, loss: loss.value, version: settings.value.group.version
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
onActivated(() => { void load() })
onBeforeUnmount(() => controller?.abort())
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
      <section class="section"><div class="section-heading"><span>03</span><h2>自动抢包</h2><small>只影响本人在当前群的策略</small></div><div class="card">
        <div class="status-line"><span>当前状态</span><strong :class="{ active: group?.enabled === 1 }">{{ group?.enabled === 1 ? '运行中' : '已停止' }}</strong></div>
        <div class="metrics"><div><span>本轮净盈亏</span><strong :class="{ negative: netLabel.startsWith('-') }">{{ netLabel }} U</strong></div><div><span>止盈 / 止损</span><strong>{{ group?.profit }} / {{ group?.loss }} U</strong></div></div>
        <div class="auto-actions"><button class="secondary-button" type="button" :disabled="saving || group?.enabled !== 1" @click="stopCurrent">停止本群</button><button class="danger-button" type="button" :disabled="saving" @click="stopAll">一键停止所有群</button></div>
        <div v-if="group?.canEnable" class="thresholds">
          <div v-if="rules" class="timing">
            <label>抢包时机
              <select v-model="timing" :disabled="saving">
                <option value="system">跟随系统默认</option><option value="now">发包即抢（0 秒）</option>
                <option value="preset">延迟抢包</option><option value="custom">自定义时间</option>
              </select>
            </label>
            <div v-if="timing === 'preset'" class="presets">
              <button v-for="n in [5, 10, 20, 30]" :key="n" type="button" :disabled="saving" :aria-pressed="preset === n" @click="preset = n">{{ n }} 秒</button>
            </div>
            <label v-if="timing === 'custom'">延迟（秒）<input v-model.trim="seconds" :disabled="saving" inputmode="decimal" placeholder="0～30，如 0.01" /></label>
            <small v-if="delayMs === -1" class="negative">请输入 0～30 秒，最多三位小数</small>
            <small>{{ systemRule }}</small>
            <small v-if="rules.priority === 0 && rules.protectMs">手动保护期结束后，才开始计算自动抢包延迟。</small>
            <small>仅对新加入的抢包计划生效，实际执行受排队和限流影响。</small>
          </div>
          <div class="fields"><label>止盈 <span>U</span><input v-model.trim="profit" type="text" inputmode="decimal" /></label><label>止损 <span>U</span><input v-model.trim="loss" type="text" inputmode="decimal" /></label></div><button class="primary-button" type="button" :disabled="saving || !canSaveAuto" @click="saveAuto">开启并保存当前策略</button></div><p v-else class="muted condition">当前不满足开启自动抢包的条件，可停止已有策略。</p>
      </div></section>
      <section class="section"><div class="section-heading"><span>04</span><h2>当前群信息</h2></div><div class="card info-list"><div><span>群业务 ID</span><code>{{ group?.groupId }}</code></div><div><span>止盈止损版本</span><code>{{ group?.version }}</code></div><div><span>当前身份</span><strong>{{ isOwner ? '登记群主' : '普通成员' }}</strong></div></div></section>
      <p class="footer-hint">设置成功后页面会重新查询，以服务端返回状态为准。</p>
    </div>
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
.timing label { display: flex; align-items: center; justify-content: space-between; }
.timing select, .timing input { box-sizing: border-box; width: 63%; padding: 9px; border: 1px solid #edd9ce; border-radius: 8px; background: white; color: #583b34; font-size: 14px; }
.timing small { font-size: 12px; line-height: 1.5; }
.presets { display: flex; gap: 6px; }
.presets button { flex: 1; padding: 8px 0; background: #fff4ed; color: #a54d3c; border: 0; border-radius: 8px; }
.presets button[aria-pressed="true"] { background: #f26553; color: #fff; }
</style>
