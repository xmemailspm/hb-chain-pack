<script setup lang="ts">
import { ref } from 'vue'
import RedPacket from '@/components/RedPacket.vue'

const isVisible = ref(true)
</script>

<template>
  <main class="screen">
    <div class="chat-background" aria-hidden="true"></div>
    <RedPacket v-if="isVisible" @close="isVisible = false" />
    <button v-else class="reopen-button" type="button" @click="isVisible = true">
      查看红包
    </button>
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
  z-index: -1;
  background: url('@/assets/bgcmodal.jpg') center center / calc(100% + 24px) calc(100% + 24px) no-repeat;
}

.reopen-button {
  position: absolute;
  left: 50%;
  bottom: 12%;
  transform: translateX(-50%);
  padding: 12px 24px;
  border: 0;
  border-radius: 24px;
  color: #fff7e8;
  background: #f45a4b;
  box-shadow: 0 4px 16px #393c3333;
  cursor: pointer;
}

@media (min-width: 481px) {
  .screen {
    box-shadow: 0 0 50px #182c2626;
  }
}
</style>
