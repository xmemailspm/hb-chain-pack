<script setup lang="ts">
import { onMounted, ref } from 'vue'
import RedPacket from '@/components/RedPacket.vue'
import pageBackground from '@/assets/pagebgc.png'
import packetBackground from '@/assets/hbbgc.png'
import defaultAvatar from '@/assets/xlogo.jpg'
import { preloadImage } from '@/utils/preloadImage'

const backgroundReady = ref(false)

onMounted(async () => {
  window.Telegram?.WebApp?.enableVerticalSwipes?.()
  void preloadImage(pageBackground, 1400)
  void preloadImage(defaultAvatar, 1200)
  await preloadImage(packetBackground, 1400)
  backgroundReady.value = true
})
</script>

<template>
  <main class="screen">
    <RedPacket :background-ready="backgroundReady" />
  </main>
</template>

<style scoped>
.screen {
  position: relative;
  width: min(100%, 480px);
  height: 100vh;
  height: 100svh;
  margin: 0 auto;
  overflow: hidden;
  isolation: isolate;
  background: #d8e7ca url('@/assets/pagebgc.png') center / cover no-repeat;
}

@media (min-width: 481px) {
  .screen { box-shadow: 0 0 50px #182c2626; }
}
</style>
