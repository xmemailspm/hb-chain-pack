<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { DatePicker, Picker, Popup } from 'vant'
import 'vant/es/popup/style'
import 'vant/es/picker/style'
import 'vant/es/date-picker/style'
import emmaAvatar from '@/assets/emma-avatar.png'
import sophieAvatar from '@/assets/sophie-avatar.png'
import ellaAvatar from '@/assets/ella-avatar.png'
import lilyAvatar from '@/assets/lily-avatar.png'
import emilyAvatar from '@/assets/emily-avatar.png'
import graceAvatar from '@/assets/grace-avatar.png'
import annaAvatar from '@/assets/anna-avatar.png'

type Board = 'profit' | 'loss' | 'count'
type Member = { name: string; time: string; avatar: string; profit: number; loss: number; count: number }

const router = useRouter()
const activeBoard = ref<Board>('profit')
const selectedGroup = ref('扫雷测试2群')
const selectedDate = ref('2026/11/23')
const showGroupPicker = ref(false)
const showDatePicker = ref(false)
const pickerDate = ref(['2026', '11', '23'])
const groupOptions = [
  { text: '扫雷测试2群', value: '扫雷测试2群' },
  { text: '群接龙红包', value: '群接龙红包' }
]
const minDate = new Date(2026, 10, 1)
const maxDate = new Date(2026, 11, 1)
const boardScroll = ref<HTMLElement | null>(null)
const boards: { id: Board; label: string }[] = [
  { id: 'profit', label: '盈利榜' },
  { id: 'loss', label: '亏损榜' },
  { id: 'count', label: '点包次数榜' }
]
const members: Member[] = [
  { name: 'Emma', time: '08:38', avatar: emmaAvatar, profit: 128.5, loss: 4.12, count: 12 },
  { name: 'Sophie', time: '08:37', avatar: sophieAvatar, profit: 86.2, loss: 36.2, count: 9 },
  { name: 'Ella', time: '08:36', avatar: ellaAvatar, profit: 42, loss: 58.4, count: 15 },
  { name: 'Lily', time: '08:34', avatar: lilyAvatar, profit: 18.88, loss: 14.16, count: 7 },
  { name: 'Emily', time: '08:22', avatar: emilyAvatar, profit: 5.22, loss: 92.35, count: 18 },
  { name: 'Emily', time: '08:22', avatar: emilyAvatar, profit: 5.22, loss: 25.66, count: 6 },
  { name: 'Grace', time: '08:21', avatar: graceAvatar, profit: 2.15, loss: 41.8, count: 5 },
  { name: 'Anna', time: '08:20', avatar: annaAvatar, profit: 1.3, loss: 8.05, count: 4 }
]

const dayOffset = computed(() => {
  const [year, month, day] = selectedDate.value.split('/').map(Number)
  const selected = Date.UTC(year, month - 1, day)
  return Math.round((Date.UTC(2026, 10, 23) - selected) / 86400000)
})

const stats = computed(() => {
  const groupOffset = selectedGroup.value === '扫雷测试2群' ? 0 : 1
  return {
    sentCount: Math.max(0, 3 + dayOffset.value + groupOffset),
    sentAmount: Math.max(0, 200 + dayOffset.value * 20 + groupOffset * 50),
    receivedCount: Math.max(0, 2 + dayOffset.value + groupOffset),
    receivedAmount: Math.max(0, 28 + dayOffset.value * 6 + groupOffset * 10).toFixed(2)
  }
})

const rankedMembers = computed(() => {
  const groupOffset = selectedGroup.value === '扫雷测试2群' ? 0 : 3
  return members
    .map((member, index) => ({
      ...member,
      id: index,
      profit: Math.max(0, member.profit - dayOffset.value * (index + 1) * 0.2 + groupOffset * (index % 3)),
      loss: Math.max(0, member.loss + dayOffset.value * (index + 1) * 0.2 + groupOffset * (index % 4)),
      count: Math.max(1, member.count + dayOffset.value + groupOffset - (index % 2))
    }))
    .sort((a, b) => b[activeBoard.value] - a[activeBoard.value])
})

watch([activeBoard, selectedGroup, selectedDate], () => {
  if (boardScroll.value) boardScroll.value.scrollTop = 0
})

function rowValue(member: (typeof rankedMembers.value)[number]) {
  if (activeBoard.value === 'profit') return `+${member.profit.toFixed(2)} U`
  if (activeBoard.value === 'loss') return `-${member.loss.toFixed(2)} U`
  return `${member.count}次`
}

function confirmGroup({ selectedValues }: { selectedValues: (string | number)[] }) {
  selectedGroup.value = String(selectedValues[0])
  showGroupPicker.value = false
}

function confirmDate({ selectedValues }: { selectedValues: string[] }) {
  pickerDate.value = selectedValues
  selectedDate.value = selectedValues.join('/')
  showDatePicker.value = false
}

function openDatePicker() {
  pickerDate.value = selectedDate.value.split('/')
  showDatePicker.value = true
}

function goBack() {
  if (window.history.state?.back) router.back()
  else router.push({ name: 'home' })
}
</script>

<template>
  <main class="leaderboard-page">
    <div class="status-bar" aria-hidden="true">
      <span>9:41</span>
      <div class="status-icons">
        <span class="signal"><i></i><i></i><i></i><i></i></span>
        <svg class="wifi" viewBox="0 0 18 14" fill="none"><path d="M1 4.5C5.5.5 12.5.5 17 4.5M4 7.5c3-2.7 7-2.7 10 0M7 10.5c1.2-1 2.8-1 4 0L9 13l-2-2.5Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        <span class="battery"><span></span></span>
      </div>
    </div>

    <header class="page-header">
      <button type="button" class="back-button" aria-label="返回" @click="goBack">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M15 3 6 12l9 9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
      </button>
      <h1>排行榜</h1>
    </header>

    <section class="stats-grid" aria-label="红包统计">
      <div class="stat"><span>发包次数</span><strong>{{ stats.sentCount }}</strong></div>
      <div class="stat"><span>发包金额</span><strong>{{ stats.sentAmount }}U</strong></div>
      <div class="stat"><span>抢包次数</span><strong>{{ stats.receivedCount }}</strong></div>
      <div class="stat"><span>抢包金额</span><strong>{{ stats.receivedAmount }}U</strong></div>
    </section>

    <div class="filters">
      <button class="filter-button" type="button" aria-label="选择群组" @click="showGroupPicker = true">
        {{ selectedGroup }}<span class="filter-caret" aria-hidden="true"></span>
      </button>
      <button class="filter-button date-button" type="button" aria-label="选择日期" @click="openDatePicker">
        {{ selectedDate }}<span class="filter-caret" aria-hidden="true"></span>
      </button>
    </div>

    <section class="board" aria-label="排行榜名单">
      <div class="board-tabs" role="tablist" aria-label="排行榜类型">
        <button v-for="board in boards" :key="board.id" class="board-tab" :class="{ active: activeBoard === board.id }" type="button" role="tab" :aria-selected="activeBoard === board.id" @click="activeBoard = board.id">
          {{ board.label }}
        </button>
      </div>
      <div ref="boardScroll" class="board-scroll" role="tabpanel" tabindex="0">
        <ol class="rank-list">
          <li v-for="(member, index) in rankedMembers" :key="member.id" class="rank-row">
            <span class="rank-number">{{ index + 1 }}</span>
            <img :src="member.avatar" alt="" class="rank-avatar" />
            <div class="rank-person"><span>{{ member.name }}</span><time>{{ member.time }}</time></div>
            <strong class="rank-value">{{ rowValue(member) }}</strong>
          </li>
        </ol>
      </div>
    </section>

    <footer class="stats-note">
      <strong>统计说明</strong>
      <p>1、盈利、亏损按已结算红包计算； 2、点包次数按成功领取次数计算； 3、数据仅统计当前群组</p>
    </footer>

    <Popup v-model:show="showGroupPicker" class="leaderboard-popup" position="bottom" round teleport="body">
      <Picker
        :model-value="[selectedGroup]"
        title="选择群聊"
        :columns="groupOptions"
        confirm-button-text="确定"
        cancel-button-text="取消"
        @confirm="confirmGroup"
        @cancel="showGroupPicker = false"
      />
    </Popup>
    <Popup v-model:show="showDatePicker" class="leaderboard-popup" position="bottom" round teleport="body">
      <DatePicker
        v-model="pickerDate"
        title="选择日期"
        :min-date="minDate"
        :max-date="maxDate"
        confirm-button-text="确定"
        cancel-button-text="取消"
        @confirm="confirmDate"
        @cancel="showDatePicker = false"
      />
    </Popup>
  </main>
</template>

<style scoped>
.leaderboard-page {
  display: flex;
  flex-direction: column;
  width: min(100%, 480px);
  height: 100vh;
  height: 100dvh;
  min-height: 600px;
  margin: 0 auto;
  padding: 0 15px;
  overflow: hidden;
  color: #fff;
  background: #ff5f50 url('@/assets/phb.png') center / 100% 100% no-repeat;
}

.status-bar { display: flex; flex: none; align-items: center; justify-content: space-between; height: 48px; padding: 6px 9px 0; font-size: 15px; font-weight: 600; }
.status-icons { display: flex; align-items: center; gap: 6px; height: 16px; }
.signal { display: flex; align-items: end; gap: 2px; height: 11px; }
.signal i { width: 3px; border-radius: 1px; background: currentColor; }
.signal i:nth-child(1) { height: 4px; }.signal i:nth-child(2) { height: 6px; }.signal i:nth-child(3) { height: 9px; }.signal i:nth-child(4) { height: 11px; }
.wifi { width: 17px; height: 14px; }
.battery { width: 22px; height: 11px; padding: 1px; border: 1px solid currentColor; border-radius: 3px; }
.battery::after { position: relative; top: -8px; left: 21px; display: block; width: 2px; height: 5px; border-radius: 0 2px 2px 0; background: currentColor; content: ''; }
.battery span { display: block; width: 100%; height: 100%; border-radius: 1px; background: currentColor; }

.page-header { position: relative; display: grid; flex: none; place-items: center; height: 47px; }
.page-header h1 { margin: 0; font-size: 18px; font-weight: 600; }
.back-button { position: absolute; left: -8px; display: grid; place-items: center; width: 40px; height: 40px; padding: 8px; border: 0; color: #fff; background: transparent; cursor: pointer; }
.back-button svg { width: 21px; height: 21px; }

.stats-grid { display: grid; flex: none; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.stat { position: relative; z-index: 1; display: flex; flex-direction: column; justify-content: center; height: 64px; padding: 0 16px; border-radius: 8px; background: #fb8074; }
.stat span { font-size: 13px; }
.stat strong { margin-top: 5px; font-size: 16px; font-weight: 700; }

.filters { display: flex; flex: none; align-items: center; gap: 16px; height: 52px; }
.filter-button { display: flex; align-items: center; gap: 10px; max-width: 48%; padding: 0; border: 0; color: #fff; background: transparent; font-size: 14px; white-space: nowrap; cursor: pointer; }
.filter-caret { flex: none; width: 0; height: 0; transform: translateY(2px); border: 4px solid transparent; border-top-color: #fff; }
.date-button { max-width: 42%; }

.board { display: flex; flex: 1; flex-direction: column; min-height: 0; overflow: hidden; border-radius: 16px; background: #fff; color: #202020; }
.board-tabs { display: grid; flex: none; grid-template-columns: repeat(3, minmax(0, 1fr)); height: 55px; }
.board-tab { position: relative; padding: 0; border: 0; color: #858585; background: transparent; font-size: 16px; white-space: nowrap; cursor: pointer; }
.board-tab.active { color: #303030; font-weight: 600; }
.board-tab.active::after { position: absolute; bottom: 9px; left: 50%; width: 28px; height: 3px; transform: translateX(-50%); border-radius: 3px; background: #fa5d4c; content: ''; }
.board-scroll { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #dedede transparent; }
.board-scroll::-webkit-scrollbar { width: 5px; }.board-scroll::-webkit-scrollbar-thumb { border-radius: 5px; background: #dedede; }
.rank-list { margin: 0; padding: 0 20px; list-style: none; }
.rank-row { display: flex; align-items: center; height: 68px; border-bottom: 1px solid #e9e9e9; }
.rank-row:last-child { border-bottom: 0; }
.rank-number { flex: none; width: 25px; color: #b4b4b4; font-size: 20px; text-align: left; }
.rank-avatar { flex: none; width: 39px; height: 39px; border-radius: 4px; object-fit: cover; }
.rank-person { display: flex; flex: 1; flex-direction: column; min-width: 0; gap: 3px; margin-left: 10px; }
.rank-person span { overflow: hidden; font-size: 16px; text-overflow: ellipsis; white-space: nowrap; }
.rank-person time { color: #b5b5b5; font-size: 14px; }
.rank-value { flex: none; padding-left: 4px; font-size: 15px; font-weight: 600; white-space: nowrap; }

.stats-note { flex: none; min-height: 86px; padding: 8px 4px 10px; color: #71362f; }
.stats-note strong { font-size: 14px; font-weight: 600; }.stats-note p { margin: 4px 0 0; font-size: 12px; line-height: 1.55; }
:global(.leaderboard-popup.van-popup--bottom) { left: max(0px, calc((100vw - 480px) / 2)); width: min(100%, 480px); }

@media (max-height: 680px) { .stats-note { min-height: 70px; }.board-tabs { height: 48px; } }
@media (min-width: 481px) { .leaderboard-page { box-shadow: 0 0 50px #182c261a; } }
</style>
