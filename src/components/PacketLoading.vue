<script setup lang="ts">
import { Loading } from 'vant'
import 'vant/es/loading/style'

defineProps<{ text?: string }>()
</script>

<template>
  <div class="packet-loading" role="status" aria-live="polite">
    <Loading type="spinner" size="50px" color="#1989fa" />
    <span>{{ text || '加载中...' }}</span>
  </div>
</template>

<style scoped>
.packet-loading {
  position: fixed;
  top: 0;
  left: 50%;
  width: min(100%, 480px);
  height: 100vh;
  height: 100dvh;
  transform: translateX(-50%);
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  background: rgba(255, 255, 255, .94);
  color: #4d6d87;
  font-size: 14px;
}
</style>
