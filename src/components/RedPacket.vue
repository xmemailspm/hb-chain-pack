<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showFailToast, showLoadingToast, showSuccessToast } from 'vant'
import 'vant/es/toast/style'
import PaymentPassword from './PaymentPassword.vue'
import OpenRedPacket from './OpenRedPacket.vue'
import { unlockPacket } from '@/api/unlock'
import { getPacketId } from '@/utils/packetId'

const emit = defineEmits<{ close: [] }>()
const route = useRoute()
const router = useRouter()
const isExpired = computed(() => route.query.status === 'expired')
const state = ref<'locked' | 'unlocked'>('locked')
const isClaimed = ref(false)
const showPassword = ref(false)
const isSpinning = ref(false)
const isUnlocking = ref(false)
const unlockError = ref('')
let unlockController: AbortController | undefined
let debounceTimer: number | undefined
let loadingToast: ReturnType<typeof showLoadingToast> | undefined
let finishTimer: number | undefined
let routeTimer: number | undefined

function stopUnlock() {
  window.clearTimeout(debounceTimer)
  debounceTimer = undefined
  unlockController?.abort()
  unlockController = undefined
  loadingToast?.close()
  loadingToast = undefined
  isUnlocking.value = false
}

onBeforeUnmount(() => {
  stopUnlock()
  window.clearTimeout(finishTimer)
  window.clearTimeout(routeTimer)
})

watch(() => route.fullPath, () => {
  stopUnlock()
  window.clearTimeout(finishTimer)
  window.clearTimeout(routeTimer)
  unlockError.value = ''
  showPassword.value = false
  state.value = 'locked'
  isClaimed.value = false
  isSpinning.value = false
})

function handleSealClick() {
  unlockError.value = ''
  showPassword.value = true
}

function handlePasswordComplete(pwd: string) {
  if (isUnlocking.value) return
  unlockError.value = ''
  const packId = getPacketId(route)
  if (!packId) {
    unlockError.value = '缺少红包 ID，请从红包入口重新进入'
    return
  }
  const initData = window.Telegram?.WebApp?.initData
  if (!initData) {
    unlockError.value = '请在 Telegram 中打开红包后重试'
    return
  }

  isUnlocking.value = true
  const controller = new AbortController()
  unlockController = controller
  loadingToast = showLoadingToast({ message: '解锁中...', duration: 0, forbidClick: true })
  debounceTimer = window.setTimeout(() => {
    debounceTimer = undefined
    void submitUnlock(packId, pwd, initData, controller)
  }, 300)
}

async function submitUnlock(packId: string, pwd: string, initData: string, controller: AbortController) {
  try {
    const message = await unlockPacket(packId, pwd, initData, controller.signal)
    if (!controller.signal.aborted) {
      loadingToast?.close()
      loadingToast = undefined
      showPassword.value = false
      state.value = 'unlocked'
      showSuccessToast({ message, duration: 1500 })
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      loadingToast?.close()
      loadingToast = undefined
      showFailToast({ message: error instanceof Error ? error.message : '解锁失败，请重试', duration: 1500 })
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
  unlockError.value = ''
  showPassword.value = false
}

function openDetails() {
  router.push({ name: 'packet-details', query: isClaimed.value ? { status: 'claimed' } : {} })
}

function openPacket() {
  if (isSpinning.value) return
  if (isClaimed.value) {
    openDetails()
    return
  }
  isSpinning.value = true
  finishTimer = window.setTimeout(finishSpin, 2200)
}

function finishSpin() {
  if (!isSpinning.value) return
  window.clearTimeout(finishTimer)
  isClaimed.value = true
  isSpinning.value = false
  routeTimer = window.setTimeout(openDetails, 350)
}

function closePacket() {
  const webApp = window.Telegram?.WebApp
  if (webApp && (webApp.initData || webApp.platform !== 'unknown')) {
    webApp.close()
    return
  }
  emit('close')
}
</script>

<template>
  <div class="packet-overlay">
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
            <button v-else-if="!showPassword" class="seal" type="button" aria-label="解锁红包" @click="handleSealClick">
              <img src="@/assets/jie.svg" alt="" />
            </button>
            <p v-if="isExpired || !showPassword" class="packet-count">{{ isExpired ? '已过期' : '10个红包共200U' }}</p>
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
        <PaymentPassword
          v-if="showPassword"
          :loading="isUnlocking"
          :error="unlockError"
          @close="closePassword"
          @change="unlockError = ''"
          @complete="handlePasswordComplete"
        />
      </section>

      <button class="close-button" type="button" aria-label="关闭红包" @click="closePacket">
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
  background:
    linear-gradient(120deg, transparent 30%, #f4efcd28),
    linear-gradient(180deg, #e6f7ea9e, #c2dfcb80 18%, #d8e8d682 48%, #edf0e19a 85%, #d9e9d99a);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
}

.packet-layout { display: flex; flex-direction: column; align-items: center; width: 100%; }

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
.payment-background-enter-active, .payment-background-leave-active { transition: opacity 280ms ease; }
.payment-background-enter-from, .payment-background-leave-to { opacity: 0; }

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
  transition: transform 180ms ease;
}

.seal img { display: block; width: 100%; height: 100%; }
.seal:active { transform: translateX(-50%) scale(0.94); }
.expired-seal { object-fit: contain; cursor: default; }
.packet-count { position: absolute; bottom: 4.4%; left: 0; width: 100%; margin: 0; font-size: 14px; font-weight: 300; text-align: center; }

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
  .packet-switch-enter-active, .packet-switch-leave-active { transition: none; }
}

@media (max-height: 640px) {
  .packet { min-height: 0; }
}
</style>
