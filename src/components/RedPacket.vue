<script setup lang="ts">
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showFailToast, showLoadingToast, showSuccessToast } from 'vant'
import 'vant/es/toast/style'
import PaymentPassword from './PaymentPassword.vue'
import OpenRedPacket from './OpenRedPacket.vue'
import { unlockPacket } from '@/api/unlock'
import { claimPacket, type ClaimResult } from '@/api/claim'
import { getPacketId } from '@/utils/packetId'

const route = useRoute()
const router = useRouter()
const isExpired = computed(() => route.query.status === 'expired')
const state = ref<'locked' | 'unlocked'>('locked')
const isClaimed = ref(false)
const showPassword = ref(false)
const isSpinning = ref(false)
const isClaiming = ref(false)
const spinFinished = ref(false)
const claimResult = ref<ClaimResult | null>(null)
const claimMessage = ref('')
const claimError = ref<string | null>(null)
const isUnlocking = ref(false)
const paymentForm = ref<InstanceType<typeof PaymentPassword> | null>(null)
const MIN_LOADING_TIME = 700
let unlockController: AbortController | undefined
let debounceTimer: number | undefined
let loadingToast: ReturnType<typeof showLoadingToast> | undefined
let finishTimer: number | undefined
let claimDebounceTimer: number | undefined
let claimTimeout: number | undefined
let claimController: AbortController | undefined
let claimLoadingToast: ReturnType<typeof showLoadingToast> | undefined

function stopUnlock() {
  window.clearTimeout(debounceTimer)
  debounceTimer = undefined
  unlockController?.abort()
  unlockController = undefined
  loadingToast?.close()
  loadingToast = undefined
  isUnlocking.value = false
}

function stopClaim() {
  window.clearTimeout(finishTimer)
  window.clearTimeout(claimDebounceTimer)
  window.clearTimeout(claimTimeout)
  claimController?.abort()
  claimController = undefined
  claimLoadingToast?.close()
  claimLoadingToast = undefined
  isClaiming.value = false
  isSpinning.value = false
  spinFinished.value = false
  claimError.value = null
}

onBeforeUnmount(() => {
  stopUnlock()
  stopClaim()
})

onDeactivated(() => {
  stopClaim()
})

watch(() => route.fullPath, (_current, previous) => {
  if (route.name !== 'home') return
  if (previous.startsWith('/packet/details')) return
  stopUnlock()
  stopClaim()
  showPassword.value = false
  state.value = 'locked'
  isClaimed.value = false
  claimResult.value = null
})

function handleSealClick() {
  showPassword.value = true
}

function showUnlockError(message: string) {
  showFailToast({ message, duration: 1500, className: 'unlock-toast--error' })
}

function handlePasswordComplete(pwd: string) {
  if (isUnlocking.value) return
  const packId = getPacketId(route)
  if (!packId) {
    showUnlockError('缺少红包 ID，请从红包入口重新进入')
    return
  }
  const initData = window.Telegram?.WebApp?.initData
  if (!initData) {
    showUnlockError('请在 Telegram 中打开红包后重试')
    return
  }

  isUnlocking.value = true
  const controller = new AbortController()
  unlockController = controller
  const startedAt = performance.now()
  loadingToast = showLoadingToast({
    message: '正在解锁...',
    duration: 0,
    overlay: true,
    overlayStyle: { background: 'rgba(0, 0, 0, 0.18)' },
    forbidClick: true
  })
  debounceTimer = window.setTimeout(() => {
    debounceTimer = undefined
    void submitUnlock(packId, pwd, initData, controller, startedAt)
  }, 300)
}

async function waitForLoading(startedAt: number) {
  const remaining = MIN_LOADING_TIME - (performance.now() - startedAt)
  if (remaining > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, remaining))
}

async function submitUnlock(packId: string, pwd: string, initData: string, controller: AbortController, startedAt: number) {
  try {
    const message = await unlockPacket(packId, pwd, initData, controller.signal)
    await waitForLoading(startedAt)
    if (!controller.signal.aborted) {
      loadingToast?.close()
      loadingToast = undefined
      showPassword.value = false
      state.value = 'unlocked'
      showSuccessToast({ message, duration: 1500, className: 'unlock-toast--success' })
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      await waitForLoading(startedAt)
      loadingToast?.close()
      loadingToast = undefined
      showUnlockError(error instanceof Error ? error.message : '解锁失败，请重试')
    }
  } finally {
    if (unlockController === controller) {
      loadingToast?.close()
      loadingToast = undefined
      isUnlocking.value = false
      unlockController = undefined
    }
  }
}

function closePassword() {
  if (isUnlocking.value) return
  showPassword.value = false
}

function focusPasswordWhenReady() {
  if (window.matchMedia('(pointer: fine)').matches) paymentForm.value?.focusInput()
}

function openDetails() {
  const result = claimResult.value
  router.push({
    name: 'packet-details',
    query: isClaimed.value
      ? {
          status: 'claimed',
          amount: result?.amount,
          claimedCount: result?.claimedCount,
          totalCount: result?.totalCount
        }
      : {}
  })
}

function openPacket() {
  if (isSpinning.value || isClaiming.value) return
  if (isClaimed.value) {
    openDetails()
    return
  }
  const packId = getPacketId(route)
  if (!packId) {
    showUnlockError('缺少红包 ID，请从红包入口重新进入')
    return
  }
  const initData = window.Telegram?.WebApp?.initData
  if (!initData) {
    showUnlockError('请在 Telegram 中打开红包后重试')
    return
  }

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
    isClaimed.value = true
    showSuccessToast({ message: claimMessage.value, duration: 1500, className: 'unlock-toast--success' })
    openDetails()
  } else if (claimError.value) {
    claimLoadingToast?.close()
    claimLoadingToast = undefined
    isClaiming.value = false
    isSpinning.value = false
    showUnlockError(claimError.value)
  } else if (!claimLoadingToast) {
    claimLoadingToast = showLoadingToast({
      message: '领取中...',
      duration: 0,
      overlay: true,
      overlayStyle: { background: 'rgba(0, 0, 0, 0.18)' },
      forbidClick: true
    })
  }
}

async function submitClaim(packId: string, initData: string, controller: AbortController) {
  let timedOut = false
  claimTimeout = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, 12000)
  try {
    const result = await claimPacket(packId, initData, controller.signal)
    if (claimController !== controller) return
    claimResult.value = result.data
    claimMessage.value = result.message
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
  if (webApp && (webApp.initData || webApp.platform !== 'unknown')) {
    webApp.close()
    return
  }
  window.close()
}

</script>

<template>
  <div class="packet-overlay" @click.self="closePassword">
    <div class="packet-layout">
      <section class="packet" aria-label="Alice 的红包">
        <Transition name="payment-background">
          <div v-if="showPassword" class="payment-background" aria-hidden="true"></div>
        </Transition>
        <Transition name="packet-switch" mode="out-in">
          <div v-if="isExpired || state === 'locked'" :key="isExpired ? 'expired' : 'locked'" class="locked-content">
            <div class="packet-content">
              <div class="sender">
                <img src="@/assets/alice-avatar.png" alt="" class="avatar" />
                <span>Alice 的红包</span>
              </div>
              <p class="greeting">恭喜发财，大吉大利</p>
            </div>
            <img v-if="isExpired" class="seal expired-seal" src="@/assets/nopack.png" alt="" />
            <button
              v-else
              class="seal"
              :class="{ 'is-releasing': showPassword }"
              type="button"
              aria-label="解锁红包"
              :disabled="showPassword"
              @click.stop="handleSealClick"
            >
              <img src="@/assets/jie.svg" alt="" />
            </button>
            <p class="packet-count" :class="{ 'is-hidden': showPassword }">{{ isExpired ? '已过期' : '10个红包共200U' }}</p>
          </div>
          <OpenRedPacket
            v-else
            key="unlocked"
            :spinning="isSpinning"
            @open="openPacket"
            @details="openDetails"
            @spin-complete="finishSpin"
          />
        </Transition>
        <Transition name="payment-controls" @after-enter="focusPasswordWhenReady">
          <PaymentPassword
            v-if="showPassword"
            ref="paymentForm"
            :loading="isUnlocking"
            @close="closePassword"
            @invalid="showUnlockError('请输入6位支付密码')"
            @complete="handlePasswordComplete"
          />
        </Transition>
      </section>

      <button class="close-button" type="button" aria-label="关闭红包" @click.stop="closePacket">
        <img src="@/assets/close.svg" alt="" />
      </button>
    </div>

  </div>
</template>

<style scoped>
.packet-overlay {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding-top: 2.8svh;
  overflow-y: auto;
  overscroll-behavior: contain;
  background:
    linear-gradient(120deg, transparent 30%, #f4efcd28),
    linear-gradient(180deg, #e6f7ea9e, #c2dfcb80 18%, #d8e8d682 48%, #edf0e19a 85%, #d9e9d99a);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
}

.packet-layout { display: flex; flex-direction: column; align-items: center; width: 100%; margin: auto 0; flex-shrink: 0; }

.packet {
  position: relative;
  width: 77.33%;
  height: min(59.1vh, 560px);
  height: min(59.1svh, 560px);
  min-height: 350px;
  overflow: hidden;
  background: url('@/assets/hbbgc.png') center / 100% 100% no-repeat;
  color: #ffe8bf;
}

.payment-background {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: url('@/assets/paypackbgc.png') center / 100% 100% no-repeat;
}
.payment-background-enter-active { transition: opacity 390ms cubic-bezier(0.22, 0.75, 0.25, 1); }
.payment-background-leave-active { transition: opacity 350ms ease; }
.payment-background-enter-from, .payment-background-leave-to { opacity: 0; }

.payment-controls-enter-active { transition: opacity 250ms ease 110ms, transform 340ms cubic-bezier(0.22, 0.75, 0.25, 1) 90ms; }
.payment-controls-leave-active { transition: opacity 150ms ease, transform 200ms ease; pointer-events: none; }
.payment-controls-enter-from, .payment-controls-leave-to { opacity: 0; transform: translate3d(0, 12px, 0); }

.locked-content { position: absolute; inset: 0; z-index: 1; }
.packet-switch-enter-active { transition: opacity 280ms ease, transform 280ms ease; }
.packet-switch-leave-active { transition: opacity 180ms ease, transform 180ms ease; }
.packet-switch-enter-from { opacity: 0; transform: scale(0.94); }
.packet-switch-leave-to { opacity: 0; transform: scale(1.04); }

.packet-content { position: absolute; top: 16%; left: 0; width: 100%; text-align: center; }
.sender { display: flex; align-items: center; justify-content: center; gap: 7px; font-size: 17px; font-weight: 500; white-space: nowrap; }
.avatar { width: 22px; height: 22px; border-radius: 2px; object-fit: cover; }
.greeting { margin: 18px 0 0; font-size: clamp(18px, 5.45vw, 27px); font-weight: 300; white-space: nowrap; }

.seal {
  position: absolute;
  top: 69.2%;
  left: 50%;
  z-index: 2;
  display: grid;
  place-items: center;
  width: min(33.1%, 11.8dvh, 96px);
  aspect-ratio: 1;
  transform: translateX(-50%);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  transition: transform 390ms cubic-bezier(0.22, 0.75, 0.25, 1), opacity 290ms ease;
  will-change: transform, opacity;
}

.seal img { display: block; width: 100%; height: 100%; }
.seal:active { transform: translateX(-50%) scale(0.94); }
.seal.is-releasing, .seal.is-releasing:active { transform: translate3d(-50%, 112px, 0) scale(0.88); opacity: 0; }
.seal:disabled { cursor: default; }
.expired-seal { object-fit: contain; cursor: default; }
.packet-count { position: absolute; bottom: 4.4%; left: 0; width: 100%; margin: 0; font-size: 14px; font-weight: 300; text-align: center; transition: opacity 150ms ease; }
.packet-count.is-hidden { opacity: 0; }

.close-button {
  width: 37px;
  height: 37px;
  margin-top: 26px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.close-button img { display: block; width: 100%; height: 100%; }

@media (prefers-reduced-motion: reduce) {
  .packet-switch-enter-active, .packet-switch-leave-active,
  .payment-background-enter-active, .payment-background-leave-active,
  .payment-controls-enter-active, .payment-controls-leave-active,
  .seal, .packet-count { transition: none; }
}

</style>
