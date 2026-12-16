<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showConfirmDialog, showFailToast, showLoadingToast } from 'vant'
import 'vant/es/dialog/style'
import 'vant/es/toast/style'
import PaymentPassword from './PaymentPassword.vue'
import OpenRedPacket from './OpenRedPacket.vue'
import PacketSender from './PacketSender.vue'
import { fetchPacketDetail, type PacketDetail, type PacketViewStatus } from '@/api/detail'
import { unlockPacket } from '@/api/unlock'
import { claimPacket, type ClaimResult } from '@/api/claim'
import { getPacketId, getPacketStart } from '@/utils/packetId'
import { getTelegramInitData, waitTelegramInitData } from '@/utils/telegramInitData'
import { preloadImage } from '@/utils/preloadImage'

const route = useRoute()
const router = useRouter()
const props = defineProps<{ backgroundReady: boolean }>()
const detail = ref<PacketDetail | null>(null)
const initialLoading = ref(true)
const entranceStarted = ref(false)
const entranceAnimationEnabled = ref(true)
const canAnimateSwitch = ref(false)
const loadError = ref('')
const showPassword = ref(false)
const isUnlocking = ref(false)
const isSpinning = ref(false)
const isClaiming = ref(false)
const spinFinished = ref(false)
const claimResult = ref<ClaimResult | null>(null)
const claimError = ref<string | null>(null)
const unlockConfirmed = ref(false)
const paymentForm = ref<InstanceType<typeof PaymentPassword> | null>(null)
const status = computed<PacketViewStatus>(() => detail.value?.viewStatus || 'UNAVAILABLE')
const canUnlock = computed(() => status.value === 'CAN_UNLOCK')
const canClaim = computed(() => status.value === 'CAN_CLAIM')
const canViewDetails = computed(() => detail.value?.isSender === true ||
  status.value === 'CLAIMED' || detail.value?.myAmount != null)
const canViewClaimDetails = computed(() => canClaim.value && detail.value?.isSender === true)
const hasDetails = computed(() => canViewDetails.value && ['CLAIMED', 'FINISHED'].includes(status.value))
const statusLabel = computed(() => ({
  WAITING_UNLOCK: '待发包人解锁', CAN_UNLOCK: '立即解锁', CAN_CLAIM: '抢红包',
  CLAIMED: '查看领取详情', WAITING_DRAW: '已领满，等待开奖', FINISHED: '已完结',
  EXPIRED: '已过期，退款可能仍在处理中', PROCESSING: '领取处理中，请稍后刷新',
  UNAVAILABLE: '当前不可操作'
})[status.value])

let detailController: AbortController | undefined
let unlockController: AbortController | undefined
let claimController: AbortController | undefined
let debounceTimer: number | undefined
let claimDebounceTimer: number | undefined
let finishTimer: number | undefined
let claimTimeout: number | undefined
let claimLoadingToast: ReturnType<typeof showLoadingToast> | undefined
let promptedWalletPackId: string | undefined
let pageActive = false
const handledShortcutPacks = new Set<string>()
let entranceTimer: number | undefined
let entranceFrame: number | undefined
let entranceStartFrame: number | undefined
let entranceRun = 0
let telegramReadyForActivation = false
let hasActivated = false
const entranceStorageKey = 'hbjl:packet-entrance-played'

function entrancePlayedInSession() {
  try { return window.sessionStorage.getItem(entranceStorageKey) === '1' } catch { return false }
}

function rememberEntrance() {
  try { window.sessionStorage.setItem(entranceStorageKey, '1') } catch { /* Storage may be disabled. */ }
}

function clearEntranceTimers() {
  window.clearTimeout(entranceTimer)
  window.cancelAnimationFrame(entranceFrame || 0)
  window.cancelAnimationFrame(entranceStartFrame || 0)
}

function restartEntrance() {
  if (!entranceAnimationEnabled.value || entranceStarted.value) return
  const run = ++entranceRun
  clearEntranceTimers()
  entranceStarted.value = false
  if (!pageActive || !props.backgroundReady || initialLoading.value) return
  const webApp = window.Telegram?.WebApp
  const inTelegram = Boolean(webApp && (getTelegramInitData() || webApp.platform !== 'unknown'))
  if (inTelegram && !telegramReadyForActivation) {
    webApp?.ready?.()
    telegramReadyForActivation = true
  }
  const delay = !inTelegram ? 0 : webApp?.isActive === false ? 150 : 80
  entranceTimer = window.setTimeout(() => {
    entranceStartFrame = window.requestAnimationFrame(() => {
      entranceFrame = window.requestAnimationFrame(() => {
        if (run !== entranceRun || !pageActive) return
        entranceStarted.value = true
        rememberEntrance()
      })
    })
  }, delay)
}

function onPageVisible() {
  if (document.hidden) {
    telegramReadyForActivation = false
    return
  }
  if (!document.hidden && pageActive && !showPassword.value && !isSpinning.value) restartEntrance()
}

function onPageShow(event: PageTransitionEvent) {
  if (event.persisted) onPageVisible()
}

function onTelegramActivated() {
  if (pageActive && !showPassword.value && !isSpinning.value) restartEntrance()
}

function onTelegramDeactivated() {
  telegramReadyForActivation = false
}

watch([() => props.backgroundReady, initialLoading], ([ready, loading]) => {
  if (!ready || loading || !pageActive) return
  if (entranceAnimationEnabled.value) restartEntrance()
  else entranceStarted.value = true
})

onMounted(() => {
  document.addEventListener('visibilitychange', onPageVisible)
  window.addEventListener('pageshow', onPageShow)
  window.Telegram?.WebApp?.onEvent?.('activated', onTelegramActivated)
  window.Telegram?.WebApp?.onEvent?.('deactivated', onTelegramDeactivated)
})

function fail(message: string) {
  showFailToast({ message, duration: 2500, className: 'unlock-toast--error' })
}

async function loadDetail() {
  detailController?.abort()
  const controller = new AbortController()
  detailController = controller
  initialLoading.value = true
  loadError.value = ''
  try {
    const initData = await waitTelegramInitData()
    if (controller.signal.aborted) return
    const packId = getPacketId(route)
    if (!packId) throw new Error('缺少红包 ID，请从红包入口重新进入')
    const result = await fetchPacketDetail(packId, initData, controller.signal)
    if (controller.signal.aborted) return
    if (result.senderAvatarUrl) {
      void preloadImage(result.senderAvatarUrl, 1200)
    }
    detail.value = unlockConfirmed.value && result.viewStatus === 'CAN_UNLOCK'
      ? { ...result, viewStatus: 'CAN_CLAIM' }
      : result
    if (!canAnimateSwitch.value) {
      await nextTick()
      if (controller.signal.aborted) return
      canAnimateSwitch.value = true
    }
    if (result.viewStatus !== 'CAN_UNLOCK') unlockConfirmed.value = false
    if (result.viewStatus !== 'CAN_UNLOCK') showPassword.value = false
    const start = getPacketStart(route)
    if (start?.destination === 'packet' && start.packId === packId && !handledShortcutPacks.has(packId) &&
      (result.viewStatus === 'CLAIMED' || result.viewStatus === 'FINISHED' || result.myAmount !== null)) {
      openDetails(true)
      return
    }
    if (result.viewStatus === 'UNAVAILABLE' && !result.walletBound && promptedWalletPackId !== packId) {
      promptedWalletPackId = packId
      void showConfirmDialog({
        title: '提示', message: '您暂未登录过钱包，请前往机器人注册！',
        confirmButtonText: '前往机器人', cancelButtonText: '取消', showCancelButton: true
      }).then(() => {
        const botUrl = 'https://t.me/hbjlg_bot'
        if (window.Telegram?.WebApp?.openTelegramLink) window.Telegram.WebApp.openTelegramLink(botUrl)
        else window.location.assign(botUrl)
      }).catch(() => {})
    }
  } catch (error) {
    if (controller.signal.aborted) return
    const message = error instanceof Error ? error.message : '查询红包失败，请重试'
    if (!unlockConfirmed.value || detail.value?.viewStatus !== 'CAN_CLAIM') loadError.value = message
    fail(message)
  } finally {
    if (detailController === controller) {
      initialLoading.value = false
      detailController = undefined
    }
  }
}

function stopUnlock() {
  window.clearTimeout(debounceTimer)
  debounceTimer = undefined
  unlockController?.abort()
  unlockController = undefined
  isUnlocking.value = false
}

function stopClaim() {
  window.clearTimeout(finishTimer)
  window.clearTimeout(claimDebounceTimer)
  window.clearTimeout(claimTimeout)
  finishTimer = undefined
  claimDebounceTimer = undefined
  claimTimeout = undefined
  claimController?.abort()
  claimController = undefined
  claimLoadingToast?.close()
  claimLoadingToast = undefined
  isClaiming.value = false
  isSpinning.value = false
  spinFinished.value = false
  claimError.value = null
}

onActivated(() => {
  pageActive = true
  telegramReadyForActivation = false
  const skipEntrance = window.history.state?.skipPacketEntrance === true
  if (skipEntrance) {
    const historyState = { ...window.history.state }
    delete historyState.skipPacketEntrance
    window.history.replaceState(historyState, '')
  }
  entranceAnimationEnabled.value = !hasActivated && !skipEntrance && !entrancePlayedInSession()
  if (!entranceAnimationEnabled.value) {
    entranceStarted.value = true
    window.Telegram?.WebApp?.ready?.()
    telegramReadyForActivation = true
  }
  hasActivated = true
  if (skipEntrance) rememberEntrance()
  void loadDetail()
  if (entranceAnimationEnabled.value) restartEntrance()
})
onDeactivated(() => {
  pageActive = false
  telegramReadyForActivation = false
  entranceRun++
  clearEntranceTimers()
  detailController?.abort()
  stopUnlock()
  stopClaim()
})
onBeforeUnmount(() => {
  pageActive = false
  entranceRun++
  clearEntranceTimers()
  document.removeEventListener('visibilitychange', onPageVisible)
  window.removeEventListener('pageshow', onPageShow)
  window.Telegram?.WebApp?.offEvent?.('activated', onTelegramActivated)
  window.Telegram?.WebApp?.offEvent?.('deactivated', onTelegramDeactivated)
  detailController?.abort()
  stopUnlock()
  stopClaim()
})
watch(() => getPacketId(route), (next, previous) => {
  if (route.name !== 'home' || next === previous) return
  stopUnlock()
  stopClaim()
  detail.value = null
  canAnimateSwitch.value = false
  entranceAnimationEnabled.value = false
  entranceStarted.value = true
  claimResult.value = null
  unlockConfirmed.value = false
  showPassword.value = false
  if (pageActive) {
    void loadDetail()
    restartEntrance()
  }
})

function handlePasswordComplete(pwd: string, googleCode?: string) {
  if (isUnlocking.value || !canUnlock.value || initialLoading.value) return
  const packId = getPacketId(route)
  const initData = getTelegramInitData()
  if (!packId || !initData) { fail('红包信息缺失，请重新进入'); return }
  isUnlocking.value = true
  const controller = new AbortController()
  unlockController = controller
  debounceTimer = window.setTimeout(() => {
    void (async () => {
      try {
        await unlockPacket(packId, pwd, initData, googleCode, controller.signal)
        if (controller.signal.aborted) return
        unlockConfirmed.value = true
        entranceAnimationEnabled.value = false
        if (detail.value) detail.value = { ...detail.value, viewStatus: 'CAN_CLAIM' }
        showPassword.value = false
        await loadDetail()
      } catch (error) {
        if (!controller.signal.aborted) fail(error instanceof Error ? error.message : '解锁失败，请重试')
      } finally {
        if (unlockController === controller) stopUnlock()
      }
    })()
  }, 300)
}

function openDetails(replace = false) {
  const packId = getPacketId(route)
  if (packId) handledShortcutPacks.add(packId)
  const lastClaim = claimResult.value && claimResult.value.totalCount &&
    claimResult.value.claimedCount === claimResult.value.totalCount
  const claimedAmount = claimResult.value?.amount ?? detail.value?.myAmount
  const state: Record<string, string> = {}
  if (lastClaim && packId) state.justClaimedFinalPackId = packId
  if (packId && claimedAmount !== null && claimedAmount !== undefined) {
    state.claimedPackId = packId
    state.claimedAmount = claimedAmount
    if (claimResult.value?.claimedCount) state.claimedCount = String(claimResult.value.claimedCount)
  }
  if (packId && detail.value?.packId === packId) {
    state.senderPackId = packId
    state.senderNickname = detail.value.senderNickname || ''
    state.senderAvatarUrl = detail.value.senderAvatarUrl || ''
  }
  if (claimResult.value?.receiveNo) state.claimReceiveNo = claimResult.value.receiveNo
  const location = {
    name: 'redpack',
    query: packId ? { packId } : {},
    state
  }
  if (replace) void router.replace(location)
  else void router.push(location)
}

function openPacket() {
  if (isSpinning.value || isClaiming.value || !canClaim.value || initialLoading.value) return
  const packId = getPacketId(route)
  const initData = getTelegramInitData()
  if (!packId || !initData) { fail('红包信息缺失，请重新进入'); return }
  isSpinning.value = true
  isClaiming.value = true
  spinFinished.value = false
  claimError.value = null
  claimResult.value = null
  const controller = new AbortController()
  claimController = controller
  finishTimer = window.setTimeout(finishSpin, 1350)
  claimDebounceTimer = window.setTimeout(() => {
    claimDebounceTimer = undefined
    void submitClaim(packId, initData, controller)
  }, 300)
}

function finishSpin() {
  if (!isSpinning.value || spinFinished.value) return
  window.clearTimeout(finishTimer)
  spinFinished.value = true
  settleClaim()
}

function settleClaim() {
  if (!spinFinished.value) return
  if (claimResult.value) {
    claimLoadingToast?.close()
    claimLoadingToast = undefined
    isClaiming.value = false
    if (detail.value) detail.value = { ...detail.value, viewStatus: 'CLAIMED', myAmount: claimResult.value.amount }
    openDetails()
  } else if (claimError.value) {
    claimLoadingToast?.close()
    claimLoadingToast = undefined
    isClaiming.value = false
    isSpinning.value = false
    fail(claimError.value)
    void loadDetail()
  } else if (!claimLoadingToast) {
    claimLoadingToast = showLoadingToast({ message: '领取中...', duration: 0, overlay: true, forbidClick: true })
  }
}

async function submitClaim(packId: string, initData: string, controller: AbortController) {
  let timedOut = false
  claimTimeout = window.setTimeout(() => { timedOut = true; controller.abort() }, 12000)
  try {
    const result = await claimPacket(packId, initData, controller.signal)
    if (claimController !== controller) return
    claimResult.value = result.data
    settleClaim()
  } catch (error) {
    if (claimController !== controller) return
    claimError.value = timedOut ? '领取超时，请重试' : error instanceof Error ? error.message : '领取失败，请重试'
    settleClaim()
  } finally {
    if (claimController === controller) {
      window.clearTimeout(claimTimeout)
      claimController = undefined
    }
  }
}

function closePacket() {
  if (isUnlocking.value || isClaiming.value) return
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  const webApp = window.Telegram?.WebApp
  if (webApp && (getTelegramInitData() || webApp.platform !== 'unknown')) webApp.close()
  else window.close()
}

function dismissPasswordKeyboard(event: MouseEvent) {
  if (!showPassword.value || isUnlocking.value) return
  if (event.target instanceof Element && event.target.closest('.password-controls')) return
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
}
</script>

<template>
  <div class="packet-overlay" @click="dismissPasswordKeyboard">
    <div class="packet-layout" :class="{ 'packet-layout-entered': entranceStarted, 'packet-layout-static': !entranceAnimationEnabled }">
      <section class="packet" aria-label="红包">
        <div class="packet-background" aria-hidden="true"></div>
        <Transition name="payment-background" :css="!unlockConfirmed"><div v-if="showPassword" class="payment-background" aria-hidden="true"></div></Transition>
        <div class="packet-body">
        <Transition :name="canAnimateSwitch ? 'packet-switch' : ''" mode="out-in">
          <div v-if="!canClaim || loadError" key="locked" class="locked-content">
            <template v-if="detail || loadError">
              <div class="packet-content"><PacketSender :nickname="detail?.senderNickname" :avatar-url="detail?.senderAvatarUrl" /><p class="greeting">恭喜发财，大吉大利</p></div>
              <img v-if="!canUnlock || loadError" class="seal expired-seal" src="@/assets/nopack.png" alt="" />
              <button v-else-if="canUnlock" class="seal" :class="{ 'is-releasing': showPassword }" type="button" aria-label="解锁红包" :disabled="showPassword" @click.stop="showPassword = true"><img src="@/assets/jie.svg" alt="" /></button>
              <button v-if="hasDetails && !loadError" class="packet-count packet-count-link" type="button" aria-label="查看领取详情" @click="openDetails()">{{ statusLabel }}<span v-if="status === 'CLAIMED'" class="details-chevron" aria-hidden="true"></span></button>
              <p v-else class="packet-count" :class="{ 'is-hidden': showPassword }">{{ loadError ? '查询失败，请稍后重试' : canUnlock && detail ? (detail.amount !== null ? `${detail.totalCount}个红包共${detail.amount}U` : statusLabel) : statusLabel }}</p>
            </template>
          </div>
          <OpenRedPacket v-else key="claim" :spinning="isSpinning" :show-details-link="canViewClaimDetails" :sender-nickname="detail?.senderNickname" :sender-avatar-url="detail?.senderAvatarUrl" @open="openPacket" @details="openDetails()" @spin-complete="finishSpin" />
        </Transition>
        </div>
        <Transition name="payment-controls" @after-enter="paymentForm?.focusInput()">
          <PaymentPassword v-if="showPassword" ref="paymentForm" :loading="isUnlocking" :google-enabled="detail?.googleEnabled === true" @close="showPassword = false" @invalid="fail" @complete="handlePasswordComplete" />
        </Transition>
      </section>
      <button class="close-button" type="button" aria-label="关闭红包" @click.stop="closePacket"><img src="@/assets/close.svg" alt="" /></button>
    </div>
  </div>
</template>

<style scoped>
.packet-overlay { position:absolute; inset:0; display:grid; place-items:center; padding-top:2.8svh; overflow-y:auto; overscroll-behavior:contain; background:linear-gradient(120deg,transparent 30%,#f4efcd28),linear-gradient(180deg,#e6f7ea9e,#c2dfcb80 18%,#d8e8d682 48%,#edf0e19a 85%,#d9e9d99a); backdrop-filter:blur(5px); -webkit-backdrop-filter:blur(5px); }
.packet-layout { display:flex; flex-direction:column; align-items:center; width:100%; margin:auto 0; flex-shrink:0; visibility:hidden; }
.packet-layout-entered { visibility:visible; }
.packet { position:relative; width:77.33%; height:min(59.1svh,560px); min-height:350px; overflow:hidden; border-radius:12px; color:#ffe8bf; opacity:0; transform:translateZ(0) scale(.28); transform-origin:center; }
.packet-layout-entered .packet { animation:packet-enter 600ms cubic-bezier(.18,.72,.22,1) both; }
.packet-layout-static .packet { animation:none; opacity:1; transform:none; }
@keyframes packet-enter { 0% { opacity:0; transform:translateZ(0) scale(.28); } 15% { opacity:.7; } 75% { opacity:1; transform:translateZ(0) scale(1.03); } 100% { opacity:1; transform:translateZ(0) scale(1); } }
.packet-background { position:absolute; inset:0; z-index:0; border-radius:inherit; background:url('@/assets/hbbgc.png') center / 100% 100% no-repeat; pointer-events:none; }
.packet-body { position:absolute; inset:0; z-index:1; }
.payment-background { position:absolute; inset:0; z-index:0; background:url('@/assets/paypackbgc.png') center / 100% 100% no-repeat; }.payment-background-enter-active { transition:opacity 390ms ease; }.payment-background-leave-active { transition:opacity 350ms ease; }.payment-background-enter-from,.payment-background-leave-to { opacity:0; }
.payment-controls-enter-active { transition:opacity 250ms ease 110ms,transform 340ms ease 90ms; }.payment-controls-leave-active { transition:opacity 150ms ease,transform 200ms ease; pointer-events:none; }.payment-controls-enter-from,.payment-controls-leave-to { opacity:0; transform:translateY(12px); }
.locked-content { position:absolute; inset:0; z-index:1; }.packet-switch-enter-active { transition:opacity 280ms ease; }.packet-switch-leave-active { transition:opacity 180ms ease; }.packet-switch-enter-from,.packet-switch-leave-to { opacity:0; }
.packet-content { position:absolute; top:16%; left:0; width:100%; text-align:center; }.greeting { margin:18px 0 0; font-size:clamp(18px,5.45vw,27px); font-weight:300; white-space:nowrap; }
.seal { position:absolute; top:69.2%; left:50%; z-index:2; display:grid; place-items:center; width:min(33.1%,11.8dvh,96px); aspect-ratio:1; transform:translateX(-50%); padding:0; border:0; background:transparent; cursor:pointer; transition:transform 390ms ease,opacity 290ms ease; }.seal img { display:block; width:100%; height:100%; }.seal:active { transform:translateX(-50%) scale(.94); }.seal.is-releasing { transform:translate3d(-50%,112px,0) scale(.88); opacity:0; }.expired-seal { object-fit:contain; cursor:default; }
.packet-count { position:absolute; bottom:4.4%; left:0; width:100%; margin:0; color:#ffe8bf; font-size:14px; font-weight:300; text-align:center; }.packet-count.is-hidden { opacity:0; }.packet-count-link { display:flex; align-items:center; justify-content:center; gap:4px; padding:0; border:0; background:transparent; cursor:pointer; }.details-chevron { width:8px; height:8px; border-top:1.5px solid currentColor; border-right:1.5px solid currentColor; transform:rotate(45deg); }
.close-button { width:37px; height:37px; margin-top:26px; padding:0; border:0; background:transparent; cursor:pointer; }.close-button img { display:block; width:100%; height:100%; }
@media (prefers-reduced-motion:reduce) { .packet-layout-entered .packet { animation:none; opacity:1; transform:none; } .packet-switch-enter-active,.packet-switch-leave-active,.payment-background-enter-active,.payment-background-leave-active,.payment-controls-enter-active,.payment-controls-leave-active,.seal { transition:none; } }
</style>
