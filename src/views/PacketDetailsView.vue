<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import emilyAvatar from '@/assets/emily-avatar.png'
import graceAvatar from '@/assets/grace-avatar.png'
import annaAvatar from '@/assets/anna-avatar.png'
import emmaAvatar from '@/assets/emma-avatar.png'
import sophieAvatar from '@/assets/sophie-avatar.png'
import ellaAvatar from '@/assets/ella-avatar.png'
import lilyAvatar from '@/assets/lily-avatar.png'

type Claim = {
  name: string
  time: string
  avatar?: string
  amount?: string
  lucky?: boolean
}

const router = useRouter()
const route = useRoute()
const isClaimed = computed(() => route.query.status === 'claimed')
const claimAmount = computed(() => {
  const amount = route.query.amount
  return typeof amount === 'string' && /^\d+(?:\.\d+)?$/.test(amount) ? amount : null
})
const isLiveClaim = computed(() => isClaimed.value && claimAmount.value !== null)
const claimedCount = computed(() => Number(route.query.claimedCount))
const totalCount = computed(() => Number(route.query.totalCount))
const claimSummary = computed(() => {
  if (!isLiveClaim.value) return '10个红包共200U，20分钟被抢光'
  if (Number.isInteger(claimedCount.value) && Number.isInteger(totalCount.value) && totalCount.value > 0) {
    return `已领取${claimedCount.value}/${totalCount.value}个红包`
  }
  return '领取成功'
})

const unclaimedClaims: Claim[] = [
  { name: 'Emily', time: '08:22', avatar: emilyAvatar },
  { name: 'Grace', time: '08:21', avatar: graceAvatar },
  { name: 'Anna', time: '08:20', avatar: annaAvatar }
]
const claimedClaims: Claim[] = [
  { name: 'Emma', time: '08:38', avatar: emmaAvatar, amount: '8.05U' },
  { name: 'Sophie', time: '08:37', avatar: sophieAvatar, amount: '30.56U' },
  { name: 'Ella', time: '08:36', avatar: ellaAvatar, amount: '40.25U', lucky: true },
  { name: 'Lily', time: '08:34', avatar: lilyAvatar, amount: '18.88U' },
  { name: 'Emily', time: '08:22', avatar: emilyAvatar, amount: '5.22U' },
  { name: 'Grace', time: '08:21', avatar: graceAvatar, amount: '10.26U' },
  { name: 'Anna', time: '08:20', avatar: annaAvatar, amount: '5.22U' }
]
const displayedClaims = computed<Claim[]>(() => {
  if (isLiveClaim.value) return [{ name: '我', time: '刚刚', amount: `${claimAmount.value}U` }]
  return isClaimed.value ? claimedClaims : unclaimedClaims
})

function goBack() {
  if (window.history.state?.back) router.back()
  else router.push({ name: 'home' })
}
</script>

<template>
  <main class="details-page">
    <header class="red-header">
      <div class="status-bar" aria-hidden="true">
        <span class="status-time">9:41</span>
        <div class="status-icons">
          <span class="signal"><i></i><i></i><i></i><i></i></span>
          <svg class="wifi" viewBox="0 0 18 14" fill="none" aria-hidden="true">
            <path d="M1 4.5C5.5.5 12.5.5 17 4.5M4 7.5c3-2.7 7-2.7 10 0M7 10.5c1.2-1 2.8-1 4 0L9 13l-2-2.5Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span class="battery"><span></span></span>
        </div>
      </div>
      <button class="back-button" type="button" aria-label="返回红包" @click="goBack">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 3 6 12l9 9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
    </header>

    <section class="packet-intro" aria-label="红包信息">
      <div class="sender">
        <img src="@/assets/alice-avatar.png" alt="" />
        <strong>Alice 的红包</strong>
      </div>
      <p class="greeting">恭喜发财，大吉大利</p>
      <div v-if="isClaimed" class="my-amount" :class="{ 'my-amount-long': claimAmount && claimAmount.length > 6 }" :aria-label="`已领取${claimAmount || '18.88'}U`">
        <span>{{ claimAmount || '18.88' }}</span><small>U</small>
      </div>
    </section>

    <section class="claims-section" :class="{ 'claims-section-claimed': isClaimed }" aria-label="领取记录">
      <p class="claims-summary">
        {{ isClaimed ? claimSummary : '已领取2/10个，共15.48U' }}
      </p>
      <ul class="claims-list">
        <li v-for="claim in displayedClaims" :key="claim.name" class="claim-row">
          <img v-if="claim.avatar" :src="claim.avatar" alt="" class="claim-avatar" />
          <span v-else class="claim-avatar claim-avatar-self" aria-hidden="true">我</span>
          <div class="claim-main">
            <span class="claim-name">{{ claim.name }}</span>
            <time class="claim-time">{{ claim.time }}</time>
          </div>
          <div v-if="isClaimed" class="claim-result">
            <span class="claim-amount">{{ claim.amount }}</span>
            <span v-if="claim.lucky" class="lucky-label"><span aria-hidden="true">👑</span> 接龙者</span>
          </div>
          <span v-else class="claim-status">待揭晓</span>
        </li>
      </ul>
    </section>
  </main>
</template>

<style scoped>
.details-page {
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
  height: 132px;
  background: url('@/assets/hbtop.png') center top / 100% 100% no-repeat;
  color: #fff;
}

.status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 48px;
  padding: 7px 24px 0;
}

.status-time { font-size: 15px; font-weight: 600; }
.status-icons { display: flex; align-items: center; gap: 6px; height: 16px; }
.signal { display: flex; align-items: end; gap: 2px; height: 11px; }
.signal i { width: 3px; border-radius: 1px; background: currentColor; }
.signal i:nth-child(1) { height: 4px; }
.signal i:nth-child(2) { height: 6px; }
.signal i:nth-child(3) { height: 9px; }
.signal i:nth-child(4) { height: 11px; }
.wifi { width: 17px; height: 14px; }
.battery { width: 22px; height: 11px; padding: 1px; border: 1px solid currentColor; border-radius: 3px; }
.battery::after { position: relative; top: -8px; left: 21px; display: block; width: 2px; height: 5px; border-radius: 0 2px 2px 0; background: currentColor; content: ''; }
.battery span { display: block; width: 100%; height: 100%; border-radius: 1px; background: currentColor; }

.back-button {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  margin: 2px 0 0 4px;
  padding: 8px;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.back-button svg { width: 20px; height: 20px; }

.packet-intro { padding-top: 21px; text-align: center; }
.sender { display: flex; align-items: center; justify-content: center; gap: 7px; }
.sender img { width: 22px; height: 22px; border-radius: 2px; object-fit: cover; }
.sender strong { font-size: 17px; font-weight: 600; }
.greeting { margin: 9px 0 0; color: #b4b4b4; font-size: 14px; }
.my-amount { display: flex; align-items: baseline; justify-content: center; gap: 4px; margin-top: 17px; color: #c7a56d; line-height: 1; transform: translateX(9px); }
.my-amount span { font-size: 56px; font-weight: 400; }
.my-amount-long span { font-size: 36px; }
.my-amount small { font-size: 17px; font-weight: 300; }

.claims-section { margin-top: 41px; padding-bottom: 28px; }
.claims-section-claimed { margin-top: 44px; }
.claims-summary { height: 21px; margin: 0; padding-left: 15px; color: #b4b4b4; font-size: 14px; line-height: 21px; }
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
.lucky-label { color: #ff9b00; font-size: 13px; line-height: 17px; white-space: nowrap; }
.lucky-label span { margin-right: 2px; font-size: 16px; }

@media (min-width: 481px) {
  .details-page { box-shadow: 0 0 50px #182c261a; }
}
</style>
