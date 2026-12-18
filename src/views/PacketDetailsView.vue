<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Loading, showFailToast } from 'vant'
import 'vant/es/toast/style'
import 'vant/es/loading/style'
import PacketSender from '@/components/PacketSender.vue'
import { fetchPacketDetail, type PacketDetail } from '@/api/detail'
import { fetchPacketRecords, type PacketRecord } from '@/api/records'
import { fetchPackContext, type PackContext } from '@/api/packContext'
import { getPacketId } from '@/utils/packetId'
import { waitTelegramInitData } from '@/utils/telegramInitData'

const router = useRouter()
const route = useRoute()
const detail = ref<PacketDetail | null>(null)
const records = ref<PacketRecord[]>([])
const recordsError = ref('')
const brokenAvatars = ref<Record<string, boolean>>({})
const senderHint = ref<{ nickname: string | null; avatarUrl: string | null } | null>(null)
const loading = ref(true)
const error = ref('')
const packContext = ref<PackContext | null>(null)
const contextLoading = ref(false)
let contextRequest: AbortController | undefined
const detailsPage = ref<HTMLElement | null>(null)
const claimedAmountHint = ref<string | null>(null)
const claimReceiveNoHint = ref<string | null>(null)
const claimOrderHint = ref<number | null>(null)
const myUserId = ref<string | null>(null)
const myAvatarUrl = ref<string | null>(null)
const myNames = ref<string[]>([])
let controller: AbortController | undefined
let pollTimer: number | undefined
let pollAttempts = 0
let active = false
const POLL_INTERVAL_MS = 1500
const MAX_POLL_ATTEMPTS = 20
const myAmount = computed(() => detail.value?.myAmount ?? claimedAmountHint.value)
const isClaimed = computed(() => myAmount.value !== null)
const sender = computed(() => {
  const packId = getPacketId(route)
  const packet = detail.value
  return packet && packet.packId === packId
    ? { nickname: packet.senderNickname, avatarUrl: packet.senderAvatarUrl }
    : senderHint.value
})
const amountsRevealed = computed(() => {
  const packet = detail.value
  if (!packet || packet.totalCount < 1) return false
  const packId = getPacketId(route)
  const justClaimedLast = packId && window.history.state?.justClaimedFinalPackId === packId &&
    records.value.length >= packet.totalCount
  return packet.claimedCount >= packet.totalCount || Boolean(justClaimedLast)
})
function uniqueRecordIndex(matches: (record: PacketRecord) => boolean) {
  let found = -1
  for (const [index, record] of records.value.entries()) {
    if (!matches(record)) continue
    if (found !== -1) return -1
    found = index
  }
  return found
}
const myRecordIndex = computed(() => {
  if (myAmount.value === null) return -1
  const explicit = uniqueRecordIndex(record => record.isMine)
  if (explicit !== -1) return explicit
  if (claimReceiveNoHint.value) {
    const byReceiveNo = uniqueRecordIndex(record => record.receiveNo === claimReceiveNoHint.value)
    if (byReceiveNo !== -1) return byReceiveNo
  }
  if (myUserId.value) {
    const byUserId = uniqueRecordIndex(record => record.userId === myUserId.value)
    if (byUserId !== -1) return byUserId
  }
  const claimOrder = claimOrderHint.value
  if (claimOrder && records.value.length >= claimOrder) {
    const ordered = records.value.map((record, index) => ({ index, time: Date.parse(record.receiveTime) }))
    if (ordered.every(record => Number.isFinite(record.time))) {
      ordered.sort((a, b) => a.time - b.time)
      const target = ordered[claimOrder - 1]
      if (target && ordered[claimOrder - 2]?.time !== target.time && ordered[claimOrder]?.time !== target.time) {
        return target.index
      }
    }
  }
  if (myAvatarUrl.value) {
    const byAvatar = uniqueRecordIndex(record => record.avatarUrl === myAvatarUrl.value)
    if (byAvatar !== -1) return byAvatar
  }
  if (myNames.value.length) {
    const byName = uniqueRecordIndex(record => myNames.value.includes(record.nickname.trim().toLowerCase()))
    if (byName !== -1) return byName
  }
  return detail.value?.claimedCount === 1 && records.value.length === 1 ? 0 : -1
})
const visibleRecordAmounts = computed(() => records.value.map((record, index) => {
  if (index === myRecordIndex.value) return myAmount.value
  const amount = record.amount.trim()
  return amountsRevealed.value && /^\d+(?:\.\d+)?$/.test(amount) ? amount : null
}))
const recipientExtremes = computed(() => {
  const empty = { highest: -1 }
  if (!amountsRevealed.value || error.value || recordsError.value || records.value.length !== detail.value?.totalCount) return empty
  let maximum: bigint | null = null
  let highest = -1
  for (const [index, recordAmount] of visibleRecordAmounts.value.entries()) {
    const match = /^(\d+)(?:\.(\d{1,8}))?$/.exec(recordAmount?.trim() || '')
    if (!match) return empty
    const amount = BigInt(match[1]) * 100000000n + BigInt((match[2] || '').padEnd(8, '0'))
    if (maximum === null || amount > maximum) {
      maximum = amount
      highest = index
    }
  }
  return { highest }
})
const claimDurationMinutes = computed(() => {
  if (error.value || recordsError.value || !detail.value ||
    records.value.length !== detail.value.totalCount || records.value.length === 0) return null
  const times = records.value.map(record => Date.parse(record.receiveTime))
  if (times.some(time => !Number.isFinite(time))) return null
  return Math.max(1, Math.ceil((Math.max(...times) - Math.min(...times)) / 60000))
})
const claimSummary = computed(() => {
  const packet = detail.value
  if (!packet) return ''
  if (amountsRevealed.value) {
    return packet.amount === null
      ? `${packet.totalCount}个红包已领完`
      : `${packet.totalCount}个红包共${formatListAmount(packet.amount)}U，${claimDurationMinutes.value === null ? '已领完' : `${claimDurationMinutes.value}分钟被抢完`}`
  }
  const amount = packet.amount === null ? '' : `，共${formatListAmount(packet.amount)}U`
  return `已领取${packet.claimedCount}/${packet.totalCount}个红包${amount}`
})

function shouldPollForAmounts() {
  const packet = detail.value
  if (packet?.viewStatus === 'CLAIMED' && myAmount.value === null) return true
  if (myAmount.value !== null && myRecordIndex.value === -1) return true
  const packId = getPacketId(route)
  const finalClaimHint = Boolean(packId && window.history.state?.justClaimedFinalPackId === packId)
  const fullPacket = Boolean(packet && packet.totalCount > 0 && packet.claimedCount >= packet.totalCount)
  if (!finalClaimHint && !fullPacket) return false
  if (!packet) return true
  return records.value.length < packet.totalCount || visibleRecordAmounts.value.some(amount => amount === null)
}

function readClaimHints() {
  const packId = getPacketId(route)
  const state = window.history.state
  const matchingClaim = Boolean(packId && state?.claimedPackId === packId)
  claimedAmountHint.value = matchingClaim && typeof state.claimedAmount === 'string' ? state.claimedAmount : null
  claimReceiveNoHint.value = matchingClaim && typeof state.claimReceiveNo === 'string' ? state.claimReceiveNo : null
  const claimedCount = Number(state?.claimedCount)
  claimOrderHint.value = matchingClaim && Number.isSafeInteger(claimedCount) && claimedCount > 0 ? claimedCount : null
  const matchingSender = Boolean(packId && state?.senderPackId === packId)
  senderHint.value = matchingSender
    ? {
        nickname: typeof state.senderNickname === 'string' ? state.senderNickname : null,
        avatarUrl: typeof state.senderAvatarUrl === 'string' ? state.senderAvatarUrl : null
      }
    : null
}

readClaimHints()

function readMyIdentity(initData: string) {
  try {
    const rawUser = new URLSearchParams(initData).get('user')
    const user = rawUser ? JSON.parse(rawUser) as Record<string, unknown> : null
    myUserId.value = user?.id == null ? null : String(user.id)
    myAvatarUrl.value = typeof user?.photo_url === 'string' && user.photo_url.trim() ? user.photo_url.trim() : null
    const first = typeof user?.first_name === 'string' ? user.first_name.trim() : ''
    const last = typeof user?.last_name === 'string' ? user.last_name.trim() : ''
    const username = typeof user?.username === 'string' ? user.username.trim() : ''
    myNames.value = [first, [first, last].filter(Boolean).join(' '), username, username && `@${username}`]
      .filter(Boolean).map(name => name.toLowerCase())
  } catch {
    myUserId.value = null
    myAvatarUrl.value = null
    myNames.value = []
  }
}

function stopPolling() {
  window.clearTimeout(pollTimer)
  pollTimer = undefined
}

async function refresh(silent = false) {
  if (!silent) {
    stopPolling()
    pollAttempts = 0
  }
  controller?.abort()
  const current = new AbortController()
  controller = current
  if (!silent) {
    loading.value = true
    resetContext()
    if (detailsPage.value) detailsPage.value.scrollTop = 0
  }
  try {
    const initData = await waitTelegramInitData()
    if (current.signal.aborted) return
    readMyIdentity(initData)
    const packId = getPacketId(route)
    if (!packId) throw new Error('缺少红包 ID，请从红包入口重新进入')
    const [detailResult, recordsResult] = await Promise.allSettled([
      fetchPacketDetail(packId, initData, current.signal),
      fetchPacketRecords(packId, initData, current.signal)
    ])
    if (current.signal.aborted) return
    if (detailResult.status === 'fulfilled') {
      detail.value = detailResult.value
      error.value = ''
    }
    else error.value = detailResult.reason instanceof Error ? detailResult.reason.message : '查询红包失败，请重试'
    if (recordsResult.status === 'fulfilled') {
      records.value = recordsResult.value
      recordsError.value = ''
    } else {
      recordsError.value = recordsResult.reason instanceof Error ? recordsResult.reason.message : '领取记录查询失败，请重试'
    }
    if (!silent && (error.value || recordsError.value)) {
      showFailToast({ message: error.value || recordsError.value, duration: 2500, className: 'unlock-toast--error' })
    }
  } catch (cause) {
    if (current.signal.aborted) return
    error.value = cause instanceof Error ? cause.message : '查询失败，请重试'
    if (!silent) {
      showFailToast({ message: error.value, duration: 2500, className: 'unlock-toast--error' })
    }
  } finally {
    if (controller === current) {
      if (!silent) loading.value = false
      controller = undefined
      if (active && detail.value && pollAttempts < MAX_POLL_ATTEMPTS && shouldPollForAmounts()) {
        pollTimer = window.setTimeout(() => {
          pollTimer = undefined
          pollAttempts++
          void refresh(true)
        }, POLL_INTERVAL_MS)
      }
    }
  }
}

onActivated(() => { active = true; readClaimHints(); void refresh() })
onDeactivated(() => { active = false; stopPolling(); resetContext(); controller?.abort() })
onBeforeUnmount(() => { active = false; stopPolling(); resetContext(); controller?.abort() })
watch(() => getPacketId(route), (next, previous) => {
  if (route.name !== 'redpack' || next === previous) return
  detail.value = null
  records.value = []
  resetContext()
  brokenAvatars.value = {}
  readClaimHints()
  void refresh()
})

function formatListAmount(value: string | null) {
  if (value === null) return ''
  const source = value.trim()
  if (!/^\d+(?:\.\d+)?$/.test(source)) return source
  const amount = Number(source)
  return Number.isFinite(amount) ? amount.toFixed(2) : source
}

function formatReceiveTime(value: string) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Asia/Shanghai'
  }).format(date)
}

// 本人发包、到账由详情接口确认；其他人需先验证原群身份才展示领取人列表。
const canReadRecords = computed(() => detail.value?.isSender || detail.value?.myAmount != null || !!packContext.value)

function resetContext() {
  contextRequest?.abort()
  contextRequest = undefined
  contextLoading.value = false
  packContext.value = null
}

// 仅在进入群设置或主动查看受限记录时查询来源，失败不遮挡已加载的红包。
async function openContext(settings: boolean) {
  const id = getPacketId(route)
  if (!id || contextLoading.value) return
  const current = new AbortController()
  contextRequest = current
  contextLoading.value = true
  try {
    if (!packContext.value) {
      const initData = await waitTelegramInitData()
      if (current.signal.aborted) return
      const result = await fetchPackContext(id, initData, current.signal)
      if (current.signal.aborted || getPacketId(route) !== id) return
      packContext.value = result
    }
    if (settings) {
      const { groupId, robotId } = packContext.value
      await router.push({ name: 'settings', query: { groupId, robotId } })
    }
  } catch (cause) {
    if (!current.signal.aborted) showFailToast(cause instanceof Error ? cause.message : '红包来源查询失败，请重试')
  } finally {
    if (contextRequest === current) {
      contextRequest = undefined
      contextLoading.value = false
    }
  }
}
</script>

<template>
  <main ref="detailsPage" class="details-page">
    <header class="red-header">
      <div class="header-nav">
        <button class="back-button" type="button" aria-label="返回个人设置" :disabled="contextLoading" @click="openContext(true)"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 3 6 12l9 9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" /></svg></button>
        <h1>领取详情</h1>
      </div>
    </header>
    <section class="packet-intro" aria-label="红包信息">
      <div class="sender-slot"><PacketSender v-if="sender" :key="getPacketId(route) || undefined" :nickname="sender.nickname" :avatar-url="sender.avatarUrl" variant="details" /></div>
      <p class="greeting">恭喜发财，大吉大利</p>
      <div v-if="isClaimed" class="my-amount" :class="{ 'my-amount-long': formatListAmount(myAmount).length > 6 }" :aria-label="`已领取${formatListAmount(myAmount)}U`"><span>{{ formatListAmount(myAmount) }}</span><small>U</small></div>
    </section>
    <section class="claims-section" :class="{ 'claims-section-claimed': isClaimed }" aria-label="领取记录">
      <p class="claims-summary">{{ claimSummary }}</p>
      <button v-if="detail && records.length && !canReadRecords" class="records-button" type="button" :disabled="contextLoading" @click="openContext(false)">{{ contextLoading ? '正在验证…' : '查看领取记录' }}</button>
      <ul v-else-if="detail && records.length && canReadRecords" class="claims-list">
        <li v-for="(claim, index) in records" :key="`${claim.nickname}-${claim.receiveTime}-${index}`" class="claim-row">
          <img v-if="claim.avatarUrl && !brokenAvatars[claim.avatarUrl]" :src="claim.avatarUrl" alt="" class="claim-avatar" @error="brokenAvatars[claim.avatarUrl!] = true" />
          <span v-else class="claim-avatar claim-avatar-self" aria-hidden="true">{{ claim.nickname.slice(0, 1) }}</span>
          <div class="claim-main"><span class="claim-name">{{ claim.nickname }}</span><time class="claim-time" :datetime="claim.receiveTime">{{ formatReceiveTime(claim.receiveTime) }}</time></div>
          <div v-if="visibleRecordAmounts[index] !== null" class="claim-result">
            <span class="claim-amount">{{ formatListAmount(visibleRecordAmounts[index]) }}U</span>
            <span v-if="index === recipientExtremes.highest" class="claim-badge"><img src="@/assets/hg.svg" alt="" />手气最佳</span>
            <span v-if="claim.isNextSender" class="claim-badge"><span class="target-icon" aria-hidden="true">🎯</span>接龙者</span>
          </div>
          <span v-else class="claim-status">待揭晓</span>
        </li>
      </ul>
      <p v-if="recordsError" class="empty-records">领取记录加载失败，请稍后刷新</p>
      <p v-else-if="!loading && detail && !records.length" class="empty-records">暂无领取记录</p>
    </section>
    <div v-if="!detail && (loading || error)" class="context-overlay" role="status" aria-live="polite">
      <template v-if="loading"><Loading size="28px" color="#ef6755" /><span>正在加载红包…</span></template>
      <template v-else><p>{{ error }}</p><button type="button" @click="refresh()">重新加载</button></template>
    </div>
  </main>
</template>

<style scoped>
.details-page {
  position: relative;
  width: min(100%, 480px);
  height: 100vh;
  height: 100dvh;
  margin: 0 auto;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;
  -webkit-overflow-scrolling: touch;
  background: #fff;
  color: #1d1d1d;
}

.details-page::-webkit-scrollbar { display: none; }

.red-header {
  position: relative;
  width: 100%;
  height: clamp(108px, 30vw, 132px);
  background: url('@/assets/hbtop.png') center top / 100% 100% no-repeat;
  color: #fff;
}

.header-nav { position: relative; top: max(8px, env(safe-area-inset-top)); display: flex; align-items: center; height: 48px; padding: 0 13px; }
.header-nav h1 { position: absolute; left: 50%; transform: translateX(-50%); margin: 0; font-size: 17px; font-weight: 600; white-space: nowrap; }

.back-button {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  padding: 8px;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.back-button svg { width: 20px; height: 20px; }
.back-button:disabled { cursor: default; opacity: .5; }
.context-overlay { position: absolute; inset: 0; z-index: 10; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 15px; padding: 30px; background: #fff; color: #7e6b62; font-size: 14px; text-align: center; }
.context-overlay p { margin: 0; line-height: 1.6; }
.records-button, .context-overlay button { min-height: 39px; padding: 0 18px; border: 0; border-radius: 9px; background: #ef6755; color: #fff; font-size: 14px; cursor: pointer; }

.packet-intro { padding-top: 24px; text-align: center; }
.sender-slot { min-height: 24px; }
.greeting { margin: 9px 0 0; color: #b4b4b4; font-size: 14px; }
.my-amount { display: flex; align-items: baseline; justify-content: center; gap: 4px; margin-top: 17px; color: #c7a56d; line-height: 1; transform: translateX(9px); }
.my-amount span { font-size: 56px; font-weight: 400; }
.my-amount-long span { font-size: 36px; }
.my-amount small { font-size: 17px; font-weight: 300; }

.claims-section { margin-top: 41px; padding-bottom: 28px; }
.claims-section-claimed { margin-top: 44px; }
.claims-summary { min-height: 21px; margin: 0; padding: 0 15px; color: #b4b4b4; font-size: 14px; line-height: 21px; }
.claims-list { margin: 0; padding: 0; list-style: none; border-top: 1px solid #e7e7e7; }
.claim-row { position: relative; display: flex; align-items: flex-start; min-height: 68px; padding: 17px 15px 14px; }
.claims-section-claimed .claim-row { padding-top: 14px; padding-bottom: 13px; }
.claim-row::after { position: absolute; right: 0; bottom: 0; left: 64px; height: 1px; background: #e9e9e9; content: ''; }
.claim-avatar { flex: none; width: 39px; height: 39px; border-radius: 4px; object-fit: cover; }
.claim-avatar-self { display: grid; place-items: center; background: #f15a4c; color: #fff; font-size: 16px; }
.claim-main { display: flex; flex-direction: column; gap: 5px; margin-left: 10px; }
.claim-name { font-size: 15px; line-height: 20px; }
.claim-time { color: #b4b4b4; font-size: 14px; line-height: 16px; }
.claim-status { margin: 0 0 0 auto; color: #b4b4b4; font-size: 14px; line-height: 20px; }
.claim-result { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; margin-left: auto; }
.claim-amount { font-size: 15px; line-height: 20px; white-space: nowrap; }
.claim-badge { display: flex; align-items: center; gap: 4px; color: #ff9b00; font-size: 13px; line-height: 17px; white-space: nowrap; }
.claim-badge img { display: block; width: 16px; height: 16px; }
.target-icon { display: inline-block; width: 16px; font-size: 15px; line-height: 16px; text-align: center; }
.empty-records { margin: 32px 0; color: #b4b4b4; font-size: 14px; text-align: center; }

@media (min-width: 481px) {
  .details-page { box-shadow: 0 0 50px #182c261a; }
}
</style>
