<script setup lang="ts">
import { onMounted, ref } from 'vue'
import RedPacket from '@/components/RedPacket.vue'
import chatBackground from '@/assets/bgcmodal.jpg'
import packetBackground from '@/assets/hbbgc.png'
import defaultAvatar from '@/assets/xlogo.jpg'
import { preloadImage } from '@/utils/preloadImage'

const backgroundReady = ref(false)

onMounted(async () => {
  window.Telegram?.WebApp?.enableVerticalSwipes?.()
  await Promise.all([
    preloadImage(packetBackground, 4000),
    preloadImage(chatBackground, 1200),
    preloadImage(defaultAvatar, 1200)
  ])
  backgroundReady.value = true
})
</script>

<template>
  <main class="screen">
    <div class="chat-background" aria-hidden="true"></div>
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
  background: #d8e7ca;
}

.chat-background {
  position: absolute;
  inset: 0;
  background: url('@/assets/bgcmodal.jpg') center center / calc(100% + 24px) calc(100% + 24px) no-repeat;
}

@media (min-width: 481px) {
  .screen { box-shadow: 0 0 50px #182c2626; }
}
</style>
