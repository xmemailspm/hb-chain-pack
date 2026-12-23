<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showConfirmDialog, showFailToast } from 'vant'
import 'vant/es/dialog/style'
import 'vant/es/toast/style'
import PaymentPassword from './PaymentPassword.vue'
import OpenRedPacket from './OpenRedPacket.vue'
import PacketSender from './PacketSender.vue'
import { fetchPacketDetail, type PacketDetail, type PacketViewStatus } from '@/api/detail'
import { unlockPacket } from '@/api/unlock'
import { claimPacket } from '@/api/claim'
import { getPacketId } from '@/utils/packetId'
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
const claimedPackId = ref<string>()
const allClaimsTaken = ref(false)
const claimError = ref<string | null>(null)
const unlockConfirmed = ref(false)
const paymentForm = ref<InstanceType<typeof PaymentPassword> | null>(null)
const status = computed<PacketViewStatus>(() => detail.value?.viewStatus || 'UNAVAILABLE')
const claimedHere = computed(() => Boolean(claimedPackId.value && claimedPackId.value === getPacketId(route)))
const isDrawn = computed(() => status.value === 'FINISHED')
const isFullyClaimed = computed(() => Boolean(detail.value && detail.value.totalCount > 0 && detail.value.claimedCount >= detail.value.totalCount))
const hasClaimed = computed(() => detail.value?.claimed === true || (!isClaiming.value && claimedHere.value))
const waitingForDraw = computed(() => !isDrawn.value && status.value !== 'EXPIRED' && (
  allClaimsTaken.value || hasClaimed.value
))
const canUnlock = computed(() => status.value === 'CAN_UNLOCK')
const canClaim = computed(() => status.value === 'CAN_CLAIM' && !waitingForDraw.value)
// 本人金额由服务端决定；可查看自己的金额不代表已开奖，其他人的明细仍由详情接口控制。
const ownAmountVisible = computed(() => hasClaimed.value && status.value !== 'EXPIRED' && detail.value?.myAmount != null)
const canViewClaimDetails = computed(() => ownAmountVisible.value || (canClaim.value && detail.value?.isSender === true))
const showOpenPacket = computed(() => isSpinning.value || canClaim.value || waitingForDraw.value || isDrawn.value)
const drawStatus = computed(() => {
  if (isDrawn.value) return '已开奖，请点击查看红包结果'
  return waitingForDraw.value && !ownAmountVisible.value ? '待揭晓' : ''
})
const packetActionLabel = computed(() => {
  if (isDrawn.value || ownAmountVisible.value) return '查看领取详情'
  return waitingForDraw.value ? '待揭晓' : '打开红包'
})
const statusLabel = computed(() => ({
  WAITING_UNLOCK: '待发包人解锁', CAN_UNLOCK: '立即解锁', CAN_CLAIM: '抢红包',
  CLAIMED: '待揭晓', WAITING_DRAW: '待揭晓', FINISHED: '已开奖',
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
let packetPollTimer: number | undefined
let promptedWalletPackId: string | undefined
let pageActive = false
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
    stopPacketPolling()
    return
  }
  if (pageActive && !showPassword.value && !isSpinning.value) restartEntrance()
  refreshPacketStatus()
}

function onPageShow(event: PageTransitionEvent) {
  if (event.persisted) onPageVisible()
}

function onTelegramActivated() {
  if (pageActive && !showPassword.value && !isSpinning.value) restartEntrance()
  refreshPacketStatus()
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

function stopPacketPolling() {
  window.clearTimeout(packetPollTimer)
  packetPollTimer = undefined
}

function canRefreshPacketStatus() {
  return pageActive && route.name === 'home' && !document.hidden && !isClaiming.value && (canClaim.value || waitingForDraw.value)
}

function refreshPacketStatus() {
  if (canRefreshPacketStatus() && !detailController) void loadDetail({ silent: true })
}

async function loadDetail({ silent = false, showFeedback = true } = {}) {
  stopPacketPolling()
  detailController?.abort()
  const controller = new AbortController()
  detailController = controller
  if (!silent) {
    initialLoading.value = true
    loadError.value = ''
  }
  let failed = false
  const refreshTimeout = silent ? window.setTimeout(() => {
    failed = true
    controller.abort()
  }, 12000) : undefined
  try {
    const initData = await waitTelegramInitData()
    if (controller.signal.aborted) return
    const packId = getPacketId(route)
    if (!packId) throw new Error('缺少红包 ID，请从红包入口重新进入')
    const result = await fetchPacketDetail(packId, initData, controller.signal)
    if (controller.signal.aborted) return
    loadError.value = ''
    if (!silent && result.senderAvatarUrl) {
      void preloadImage(result.senderAvatarUrl, 1200)
    }
    detail.value = unlockConfirmed.value && result.viewStatus === 'CAN_UNLOCK'
      ? { ...result, viewStatus: 'CAN_CLAIM' }
      : result
    if (status.value === 'WAITING_DRAW' ||
      ((status.value === 'CAN_CLAIM' || status.value === 'PROCESSING') && isFullyClaimed.value)) {
      allClaimsTaken.value = true
    }
    if (!canAnimateSwitch.value) {
      await nextTick()
      if (controller.signal.aborted) return
      canAnimateSwitch.value = true
    }
    if (result.viewStatus !== 'CAN_UNLOCK') unlockConfirmed.value = false
    if (result.viewStatus !== 'CAN_UNLOCK') showPassword.value = false
    if (!silent && showFeedback && result.viewStatus === 'UNAVAILABLE' && !result.walletBound && promptedWalletPackId !== packId) {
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
    failed = true
    if (silent || !showFeedback) return
    const message = error instanceof Error ? error.message : '查询红包失败，请重试'
    if (!waitingForDraw.value && !isDrawn.value && (!unlockConfirmed.value || detail.value?.viewStatus !== 'CAN_CLAIM')) {
      loadError.value = message
    }
    fail(message)
  } finally {
    window.clearTimeout(refreshTimeout)
    if (detailController === controller) {
      detailController = undefined
      if (!silent) initialLoading.value = false
      if (canRefreshPacketStatus()) {
        const delay = canClaim.value ? 2500 : allClaimsTaken.value ? 1500 : 5000
        packetPollTimer = window.setTimeout(refreshPacketStatus, failed ? 5000 : delay)
      }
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
  isClaiming.value = false
  isSpinning.value = false
  spinFinished.value = false
  claimError.value = null
}

onActivated(() => {
  pageActive = true
  allClaimsTaken.value = false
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
  stopPacketPolling()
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
  stopPacketPolling()
  detailController?.abort()
  stopUnlock()
  stopClaim()
})
watch(() => getPacketId(route), (next, previous) => {
  if (route.name !== 'home' || next === previous) return
  stopUnlock()
  stopClaim()
  detail.value = null
  allClaimsTaken.value = false
  canAnimateSwitch.value = false
  entranceAnimationEnabled.value = false
  entranceStarted.value = true
  claimedPackId.value = undefined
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

function openDetails() {
  const packId = getPacketId(route)
  if (!packId || detail.value?.packId !== packId || initialLoading.value || isClaiming.value || !(isDrawn.value || canViewClaimDetails.value)) return
  const state: Record<string, string> = {}
  if (claimedHere.value || detail.value.claimed) {
    state.claimedPackId = packId
  }
  state.senderPackId = packId
  state.senderNickname = detail.value.senderNickname || ''
  state.senderAvatarUrl = detail.value.senderAvatarUrl || ''
  void router.push({ name: 'redpack', query: { packId }, state })
}

function handlePacketClick() {
  if (isSpinning.value || isClaiming.value || initialLoading.value) return
  if (ownAmountVisible.value && !isDrawn.value) openDetails()
  else if (isDrawn.value) startSpin()
  else openPacket()
}

function startSpin() {
  isSpinning.value = true
  spinFinished.value = false
  finishTimer = window.setTimeout(finishSpin, 1350)
}

function openPacket() {
  if (!canClaim.value) return
  const packId = getPacketId(route)
  const initData = getTelegramInitData()
  if (!packId || !initData) {
    claimError.value = '红包信息缺失，请重新进入'
    return
  }
  isClaiming.value = true
  stopPacketPolling()
  detailController?.abort()
  startSpin()
  claimError.value = null
  claimedPackId.value = undefined
  const controller = new AbortController()
  claimController = controller
  claimDebounceTimer = window.setTimeout(() => {
    claimDebounceTimer = undefined
    void submitClaim(packId, initData, controller)
  }, 300)
}

function finishSpin() {
  if (!isSpinning.value || spinFinished.value) return
  window.clearTimeout(finishTimer)
  spinFinished.value = true
  if (isClaiming.value) {
    settleClaim()
  } else {
    isSpinning.value = false
    openDetails()
  }
}

function settleClaim() {
  if (!spinFinished.value || (!claimedHere.value && !claimError.value)) return
  isClaiming.value = false
  isSpinning.value = false
  if (claimedHere.value) {
    // 领取与动画均完成后只跳转一次；隐藏金额时继续轮询并等待开奖。
    if (ownAmountVisible.value) openDetails()
    else refreshPacketStatus()
  } else {
    if (claimError.value === '红包已领取完' || claimError.value === '红包已领完') allClaimsTaken.value = true
    void loadDetail({ showFeedback: false })
  }
}

async function submitClaim(packId: string, initData: string, controller: AbortController) {
  let timedOut = false
  claimTimeout = window.setTimeout(() => { timedOut = true; controller.abort() }, 12000)
  try {
    const result = await claimPacket(packId, initData, controller.signal)
    if (claimController !== controller || getPacketId(route) !== packId || detail.value?.packId !== packId) return
    detail.value.myAmount = result.data.amount
    claimedPackId.value = packId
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
  if (isSpinning.value) stopClaim()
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
          <div v-if="!showOpenPacket || loadError" key="locked" class="locked-content">
            <template v-if="detail || loadError">
              <div class="packet-content"><PacketSender :nickname="detail?.senderNickname" :avatar-url="detail?.senderAvatarUrl" /><p class="greeting">恭喜发财，大吉大利</p></div>
              <img v-if="!canUnlock || loadError" class="seal expired-seal" src="@/assets/nopack.png" alt="" />
              <button v-else-if="canUnlock" class="seal" :class="{ 'is-releasing': showPassword }" type="button" aria-label="解锁红包" :disabled="showPassword" @click.stop="showPassword = true"><img src="@/assets/jie.svg" alt="" /></button>
              <p class="packet-count" :class="{ 'is-hidden': showPassword }">{{ loadError ? '查询失败，请稍后重试' : canUnlock && detail ? (detail.amount !== null ? `${detail.totalCount}个红包共${detail.amount}U` : statusLabel) : statusLabel }}</p>
            </template>
          </div>
          <OpenRedPacket
            v-else
            key="claim"
            :spinning="isSpinning"
            :disabled="initialLoading || (!canClaim && !isDrawn && !ownAmountVisible)"
            :action-label="packetActionLabel"
            :status-text="drawStatus || (!isClaiming && !initialLoading ? claimError || '' : '')"
            :drawn="isDrawn"
            :show-details-link="canViewClaimDetails"
            :sender-nickname="detail?.senderNickname"
            :sender-avatar-url="detail?.senderAvatarUrl"
            @open="handlePacketClick"
            @details="openDetails"
            @spin-complete="finishSpin"
          />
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
.packet-count { position:absolute; bottom:4.4%; left:0; width:100%; margin:0; color:#ffe8bf; font-size:14px; font-weight:300; text-align:center; }.packet-count.is-hidden { opacity:0; }
.close-button { width:37px; height:37px; margin-top:26px; padding:0; border:0; background:transparent; cursor:pointer; }.close-button img { display:block; width:100%; height:100%; }
@media (prefers-reduced-motion:reduce) { .packet-layout-entered .packet { animation:none; opacity:1; transform:none; } .packet-switch-enter-active,.packet-switch-leave-active,.payment-background-enter-active,.payment-background-leave-active,.payment-controls-enter-active,.payment-controls-leave-active,.seal { transition:none; } }
</style>
