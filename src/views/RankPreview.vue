<script setup lang="ts">
import { computed, ref } from 'vue'
import { Popup, showFailToast } from 'vant'
import fallback from '@/assets/xlogo.jpg'
import { fetchRank, type PreviewProfile } from '@/api/rank'
import { waitTelegramInitData } from '@/utils/telegramInitData'
import { splitExample } from './rankExample'

// entryGroupId 仅用于验签；initial 只决定打开时默认页签，不加载真人成绩。
const props = defineProps<{ entryGroupId: string; initial: 'PROFIT' | 'CLAIM_COUNT' }>()
const visible = ref(false)
const clicks = ref(false)
const profiles = ref<PreviewProfile[]>([])
const ratio = ref(0)
const loading = ref(false)

/** 只向接龙接口请求三组测试资料，旧服务未支持或开关已关闭时不展示旧样例。 */
async function refreshProfiles() {
  if (loading.value) return
  loading.value = true
  try {
    const result = await fetchRank({
      groupId: '0', entryGroupId: props.entryGroupId, type: 'PREVIEW', initData: await waitTelegramInitData()
    })
    if (result.previewRatio === null || result.previewProfiles.length !== 3) throw new Error('模拟预览暂不可用')
    profiles.value = result.previewProfiles
    ratio.value = result.previewRatio
    visible.value = true
  } catch (error) {
    visible.value = false
    showFailToast(error instanceof Error ? error.message : '模拟资料加载失败')
  } finally {
    loading.value = false
  }
}

/** 在独立弹窗展示三名示例用户，两个页签共用同组资料。 */
function open() {
  clicks.value = props.initial === 'CLAIM_COUNT'
  void refreshProfiles()
}
const rows = computed(() => {
  const total = Math.round(ratio.value * (clicks.value ? 10000 : 2000000))
  const parts = splitExample(total)
  return profiles.value.map((profile, index) => ({
    ...profile, value: clicks.value ? parts[index] + ' 次' : (parts[index] / 100).toFixed(2) + ' U'
  }))
})
</script>

<template>
  <button class="demo-link" type="button" :disabled="loading" @click="open">查看模拟榜 · 非真实数据</button>
  <Popup v-model:show="visible" position="bottom" round closeable safe-area-inset-bottom teleport="body">
    <section class="demo-panel">
      <h3>所有群 · 模拟预览</h3>
      <p>仅示例，不代表真实玩家、收益或领取记录。</p>
      <button type="button" :aria-pressed="!clicks" @click="clicks = false">模拟盈利榜</button>
      <button type="button" :aria-pressed="clicks" @click="clicks = true">模拟点包榜</button>
      <p>示例基数 {{ clicks ? '10,000 次' : '20,000 U' }} × {{ +(ratio * 100).toFixed(4) }}%</p>
      <div v-for="(row, i) in rows" :key="row.name">
        {{ i + 1 }}
        <img :src="row.avatar" referrerpolicy="no-referrer" loading="lazy" alt="" @error="($event.target as HTMLImageElement).src = fallback" />
        {{ row.name }} <strong>{{ row.value }}</strong>
      </div>
      <button type="button" :disabled="loading" @click="refreshProfiles">换一组测试账号</button>
      <p>图片：Lorem Picsum · Twemoji © Twitter 及贡献者
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>
      </p>
    </section>
  </Popup>
</template>

<style scoped>
.demo-link { color: #995219; background: #fff4e0; padding: 8px; border: none; width: 100%; }
.demo-panel { padding: 20px 16px; color: #38291f; font-size: 14px; }
.demo-panel p { color: #775b47; font-size: 13px; margin: 12px 0; }
.demo-panel button { padding: 9px 12px; margin: 6px 6px 6px 0; border: none; border-radius: 12px; }
.demo-panel button[aria-pressed="true"] { background: #b93620; color: white; }
.demo-panel div { display: flex; align-items: center; gap: 6px; padding: 10px 0; border-bottom: 1px solid #eee; }
.demo-panel img { width: 32px; height: 32px; border-radius: 50%; }
.demo-panel strong { margin-left: auto; }
</style>
