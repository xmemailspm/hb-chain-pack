<script setup lang="ts">
const emit = defineEmits<{ complete: [] }>()
</script>

<template>
  <span class="coin-spin" role="img" aria-label="金币旋转中">
    <img class="coin-face" src="@/assets/jbone.png" alt="" @animationend="emit('complete')" />
    <img class="coin-edge" src="@/assets/jbtow.png" alt="" />
  </span>
</template>

<style scoped>
.coin-spin {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  perspective: 280px;
}

.coin-spin img {
  position: absolute;
  top: 50%;
  left: 50%;
  display: block;
  object-fit: contain;
}

.coin-face {
  width: 100%;
  height: 100%;
  animation: coin-face-turn 600ms linear 1.75 forwards;
}

.coin-edge {
  width: 68%;
  height: 100%;
  animation: coin-edge-turn 600ms linear 1.75 forwards;
}

@keyframes coin-face-turn {
  0% { opacity: 1; transform: translate(-50%, -50%) rotateY(0deg); }
  15%, 35%, 65%, 85% { opacity: 1; }
  22%, 28%, 72%, 78% { opacity: 0; }
  25% { transform: translate(-50%, -50%) rotateY(90deg); }
  50% { opacity: 1; transform: translate(-50%, -50%) rotateY(180deg); }
  75% { transform: translate(-50%, -50%) rotateY(270deg); }
  100% { opacity: 1; transform: translate(-50%, -50%) rotateY(360deg); }
}

@keyframes coin-edge-turn {
  0%, 100% { opacity: 0; transform: translate(-50%, -50%) scaleX(0.55); }
  15%, 35%, 65%, 85% { opacity: 0; }
  22%, 28%, 72%, 78% { opacity: 1; }
  25%, 75% { transform: translate(-50%, -50%) scaleX(1); }
}

</style>
