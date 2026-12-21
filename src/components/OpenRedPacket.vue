<script setup lang="ts">
import CoinSpin from './CoinSpin.vue'
import PacketSender from './PacketSender.vue'

defineProps<{
  spinning: boolean
  disabled: boolean
  drawn: boolean
  statusText: string
  showDetailsLink: boolean
  senderNickname?: string | null
  senderAvatarUrl?: string | null
}>()

const emit = defineEmits<{
  open: []
  details: []
  spinComplete: []
}>()
</script>

<template>
  <div class="open-content">
    <div class="packet-copy">
      <PacketSender :nickname="senderNickname" :avatar-url="senderAvatarUrl" />
      <p class="greeting">恭喜发财，大吉大利</p>
    </div>

    <button class="open-button" :class="{ 'is-spinning': spinning }" type="button" :aria-label="drawn ? '查看领取详情' : '打开红包'" :disabled="disabled || spinning" @click="emit('open')">
      <CoinSpin v-if="spinning" @complete="emit('spinComplete')" />
      <img v-else src="@/assets/open.svg" alt="" />
    </button>

    <p v-if="statusText" class="draw-status" role="status">{{ statusText }}</p>
    <button v-else-if="showDetailsLink" class="details-link" type="button" :disabled="disabled || spinning" @click="emit('details')">
      查看领取详情<span aria-hidden="true" class="chevron"></span>
    </button>
  </div>
</template>

<style scoped>
.open-content {
  position: absolute;
  inset: 0;
  z-index: 1;
  color: #ffe8bf;
}

.packet-copy {
  position: absolute;
  top: 16%;
  width: 100%;
  text-align: center;
}

.greeting {
  margin: 18px 0 0;
  font-size: clamp(18px, 5.45vw, 27px);
  font-weight: 300;
  white-space: nowrap;
}

.open-button {
  position: absolute;
  top: 69.2%;
  left: 50%;
  display: block;
  width: min(33.1%, 11.8dvh, 96px);
  aspect-ratio: 1;
  transform: translateX(-50%);
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.open-button img {
  display: block;
  width: 100%;
  height: 100%;
}

.open-button:active {
  transform: translateX(-50%) scale(0.94);
}

.open-button:disabled { cursor: default; }
.open-button:disabled:not(.is-spinning) { opacity: 0.65; }
.open-button:disabled:active { transform: translateX(-50%); }

.details-link, .draw-status {
  position: absolute;
  bottom: 4.2%;
  left: 50%;
  display: flex;
  align-items: center;
  gap: 3px;
  transform: translateX(-50%);
  padding: 0;
  border: 0;
  color: #ffe8bf;
  background: transparent;
  font-size: 14px;
  font-weight: 300;
  white-space: nowrap;
  cursor: pointer;
}

.draw-status {
  width: 100%;
  justify-content: center;
  margin: 0;
  cursor: default;
}

.details-link:disabled { opacity: 0.7; cursor: default; }

.chevron {
  width: 8px;
  height: 8px;
  border-top: 1.5px solid currentColor;
  border-right: 1.5px solid currentColor;
  transform: rotate(45deg);
}

</style>
