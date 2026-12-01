<script setup lang="ts">
import CoinSpin from './CoinSpin.vue'

defineProps<{ spinning: boolean }>()

const emit = defineEmits<{
  open: []
  details: []
  spinComplete: []
}>()
</script>

<template>
  <div class="open-content">
    <div class="packet-copy">
      <div class="sender">
        <img src="@/assets/alice-avatar.png" alt="" class="avatar" />
        <span>Alice 的红包</span>
      </div>
      <p class="greeting">恭喜发财，大吉大利</p>
    </div>

    <button class="open-button" :class="{ 'is-spinning': spinning }" type="button" aria-label="打开红包" :disabled="spinning" @click="emit('open')">
      <CoinSpin v-if="spinning" @complete="emit('spinComplete')" />
      <img v-else src="@/assets/open.svg" alt="" />
    </button>

    <button class="details-link" type="button" :disabled="spinning" @click="emit('details')">
      查看领取详情<span aria-hidden="true" class="chevron"></span>
    </button>
  </div>
</template>

<style scoped>
.open-content {
  position: absolute;
  inset: 0;
  color: #ffe8bf;
}

.packet-copy {
  position: absolute;
  top: 16%;
  width: 100%;
  text-align: center;
}

.sender {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  font-size: 17px;
  font-weight: 500;
  white-space: nowrap;
}

.avatar {
  width: 22px;
  height: 22px;
  border-radius: 2px;
  object-fit: cover;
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
  animation: seal-appear 520ms cubic-bezier(0.2, 1.3, 0.4, 1) both;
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
.open-button:disabled:active { transform: translateX(-50%); }
.open-button.is-spinning { animation: none; }

.details-link {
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

.details-link:disabled { opacity: 0.7; cursor: default; }

.chevron {
  width: 8px;
  height: 8px;
  border-top: 1.5px solid currentColor;
  border-right: 1.5px solid currentColor;
  transform: rotate(45deg);
}

@keyframes seal-appear {
  from { opacity: 0; transform: translateX(-50%) scale(0.76) rotate(-12deg); }
  to { opacity: 1; transform: translateX(-50%) scale(1) rotate(0); }
}

@media (prefers-reduced-motion: reduce) {
  .open-button { animation: none; }
}
</style>
