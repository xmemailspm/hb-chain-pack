<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import defaultAvatar from '@/assets/xlogo.jpg'

const props = defineProps<{
  nickname?: string | null
  avatarUrl?: string | null
  variant?: 'modal' | 'details'
}>()

const displayedName = ref('')
const displayedAvatar = ref(defaultAvatar)
const ready = ref(false)
let loadId = 0
let loadTimer: number | undefined

watch([() => props.nickname, () => props.avatarUrl], ([nickname, avatarUrl]) => {
  const current = ++loadId
  window.clearTimeout(loadTimer)
  const nextName = nickname?.trim() || '发包人'
  const url = avatarUrl?.trim()
  const commit = (source: string) => {
    if (current !== loadId) return
    window.clearTimeout(loadTimer)
    displayedName.value = nextName
    displayedAvatar.value = source
    ready.value = true
  }
  if (!url) {
    commit(defaultAvatar)
    return
  }
  const image = new Image()
  image.onload = () => commit(url)
  image.onerror = () => commit(defaultAvatar)
  image.src = url
  if (image.complete) commit(image.naturalWidth > 0 ? url : defaultAvatar)
  else loadTimer = window.setTimeout(() => commit(defaultAvatar), 5000)
}, { immediate: true })

onBeforeUnmount(() => { loadId++; window.clearTimeout(loadTimer) })
</script>

<template>
  <div class="sender" :class="{ 'sender-details': variant === 'details', 'sender-pending': !ready }">
    <img :src="displayedAvatar" alt="" class="avatar" @error="displayedAvatar = defaultAvatar" />
    <span class="sender-name" :title="`${displayedName} 的红包`">{{ displayedName }} 的红包</span>
  </div>
</template>

<style scoped>
.sender { display: flex; align-items: center; justify-content: center; gap: 7px; max-width: 100%; padding: 0 10px; font-size: 17px; font-weight: 500; white-space: nowrap; }
.sender-pending { visibility: hidden; }
.avatar { flex: none; width: 22px; height: 22px; border-radius: 2px; object-fit: cover; }
.sender-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.sender-details { color: #1d1d1d; font-weight: 600; }
</style>
