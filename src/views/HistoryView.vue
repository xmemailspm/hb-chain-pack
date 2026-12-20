<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { DatePicker, Popup, showFailToast } from 'vant'
import 'vant/es/popup/style'
import 'vant/es/date-picker/style'
import 'vant/es/toast/style'
import { fetchHistory, HistoryApiError, type HistoryItem, type HistoryItemType, type HistorySummary, type HistoryType } from '@/api/history'
import { getRankGroupId } from '@/utils/packetId'
import { waitTelegramInitData } from '@/utils/telegramInitData'

const route = useRoute()
const tabs: { id: HistoryType; title: string; countLabel: string; amountLabel: string }[] = [
  { id: 'ALL', title: '全部', countLabel: '明细笔数', amountLabel: '金额合计' },
  { id: 'SEND', title: '发包明细', countLabel: '发包笔数', amountLabel: '发包总额' },
  { id: 'CLAIM', title: '领包明细', countLabel: '领包笔数', amountLabel: '领包总额' },
  { id: 'REBATE', title: '首包反水', countLabel: '反水笔数', amountLabel: '反水总额' },
  { id: 'GROUP_FEE', title: '群主分成', countLabel: '分成笔数', amountLabel: '分成总额' }
]
const detailTypes: Record<HistoryItemType, { title: string; icon: string }> = {
  SEND: { title: '发起接龙红包', icon: '发' },
  CLAIM: { title: '领取接龙红包', icon: '领' },
  REBATE: { title: '首包反水到账', icon: '返' },
  GROUP_FEE: { title: '群主分成到账', icon: '分' }
}
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const initialDate = () => typeof route.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.date) && route.query.date <= today ? route.query.date : today
const selectedDate = ref(initialDate())
const activeTab = ref<HistoryType>('ALL')
const groupId = computed(() => getRankGroupId(route) || '')
const entryGroupId = computed(() => String(route.query.entryGroupId || groupId.value))
const groupName = ref(typeof route.query.groupName === 'string' ? route.query.groupName : '')
const summary = ref<HistorySummary | null>(null)
const items = ref<HistoryItem[]>([])
const cursor = ref<string | null>(null)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref('')
const pageError = ref('')
const loaded = ref(false)
const showDatePicker = ref(false)
const pickerDate = ref<string[]>([])
const listScroll = ref<HTMLElement | null>(null)
const tabsScroll = ref<HTMLElement | null>(null)
const draggingTabs = ref(false)
const minDate = new Date(2020, 0, 1)
const maxDate = new Date()
const currentTab = computed(() => tabs.find(tab => tab.id === activeTab.value)!)
let controller: AbortController | undefined
let pageController: AbortController | undefined
let active = false
let dragPointerId: number | null = null
let dragStartX = 0
let dragStartScroll = 0
let suppressTabClick = false
let loadedKey = ''
let cursorRecoveryAttempted = false

function notifyError(cause: unknown, fallback: string) {
  const message = cause instanceof Error ? cause.message : fallback
  showFailToast({ message, duration: 2500, className: 'unlock-toast--error' })
  return message
}
function requestParams(initData: string) {
  if (!groupId.value) throw new Error('缺少群 ID，请从排行榜重新进入')
  return { groupId: groupId.value, entryGroupId: entryGroupId.value, date: selectedDate.value, type: activeTab.value, initData }
}
async function loadFirstPage(recoveringCursor = false) {
  if (!recoveringCursor) cursorRecoveryAttempted = false
  controller?.abort()
  pageController?.abort()
  const current = new AbortController()
  controller = current
  const requestKey = `${groupId.value}/${selectedDate.value}/${activeTab.value}`
  if (requestKey !== loadedKey) {
    items.value = []
    cursor.value = null
    summary.value = null
    loaded.value = false
  }
  error.value = ''
  pageError.value = ''
  loading.value = true
  if (listScroll.value) listScroll.value.scrollTop = 0
  try {
    const initData = await waitTelegramInitData()
    if (current.signal.aborted) return
    const result = await fetchHistory(requestParams(initData), current.signal)
    if (current.signal.aborted) return
    groupName.value = result.groupName
    summary.value = result.summary
    items.value = result.items
    cursor.value = result.nextCursor
    loadedKey = requestKey
    loaded.value = true
  } catch (cause) {
    if (!current.signal.aborted) error.value = notifyError(cause, '历史明细加载失败')
  } finally {
    if (controller === current) {
      loading.value = false
      controller = undefined
      await nextTick()
      maybeLoadMore()
    }
  }
}
async function loadMore() {
  if (!cursor.value || loading.value || loadingMore.value || pageError.value || error.value) return
  const nextCursor = cursor.value
  const current = new AbortController()
  pageController = current
  loadingMore.value = true
  try {
    const initData = await waitTelegramInitData()
    if (current.signal.aborted) return
    const result = await fetchHistory({ ...requestParams(initData), cursor: nextCursor }, current.signal)
    if (current.signal.aborted) return
    items.value = [...items.value, ...result.items]
    cursor.value = result.nextCursor === nextCursor ? null : result.nextCursor
  } catch (cause) {
    if (current.signal.aborted) return
    if (cause instanceof HistoryApiError && cause.status === 400 && !cursorRecoveryAttempted) {
      cursorRecoveryAttempted = true
      void loadFirstPage(true)
      return
    }
    pageError.value = notifyError(cause, '更多明细加载失败')
  } finally {
    if (pageController === current) {
      loadingMore.value = false
      pageController = undefined
      await nextTick()
      maybeLoadMore()
    }
  }
}
function maybeLoadMore() {
  const element = listScroll.value
  if (element && active && cursor.value && !loading.value && !loadingMore.value && !pageError.value && !error.value &&
    element.scrollTop + element.clientHeight >= element.scrollHeight - 100) void loadMore()
}
function retryMore() {
  pageError.value = ''
  if (cursorRecoveryAttempted) void loadFirstPage()
  else void loadMore()
}
function startTabDrag(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || event.button !== 0 || !tabsScroll.value) return
  dragPointerId = event.pointerId
  dragStartX = event.clientX
  dragStartScroll = tabsScroll.value.scrollLeft
  suppressTabClick = false
}
function moveTabDrag(event: PointerEvent) {
  if (event.pointerId !== dragPointerId || !tabsScroll.value) return
  const distance = event.clientX - dragStartX
  if (!draggingTabs.value && Math.abs(distance) > 5) {
    draggingTabs.value = true
    tabsScroll.value.setPointerCapture(event.pointerId)
  }
  if (draggingTabs.value) {
    tabsScroll.value.scrollLeft = dragStartScroll - distance
    event.preventDefault()
  }
}
function endTabDrag(event: PointerEvent) {
  if (event.pointerId !== dragPointerId) return
  suppressTabClick = draggingTabs.value
  draggingTabs.value = false
  dragPointerId = null
}
function preventDragClick(event: MouseEvent) {
  if (!suppressTabClick) return
  event.preventDefault()
  event.stopPropagation()
  suppressTabClick = false
}
function selectTab(tab: HistoryType, event: MouseEvent) {
  if (activeTab.value !== tab) {
    activeTab.value = tab
    void loadFirstPage()
  }
  if (event.currentTarget instanceof HTMLElement) {
    event.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
  }
}
function openDatePicker() {
  pickerDate.value = selectedDate.value.split('-')
  showDatePicker.value = true
}
function confirmDate({ selectedValues }: { selectedValues: string[] }) {
  showDatePicker.value = false
  const next = selectedValues.join('-')
  if (next !== selectedDate.value) {
    selectedDate.value = next
    void loadFirstPage()
  }
}
function displayAmount(amount: string) {
  const [whole, decimals = ''] = amount.split('.')
  const value = `${whole}.${decimals.padEnd(2, '0')}`
  return `${amount.startsWith('-') ? '' : '+'}${value} U`
}
function displayTime(time: string) { return time.slice(0, 16) }
function itemTitle(item: HistoryItem) { return `${detailTypes[item.type].title} · ${item.packId}` }

// KeepAlive 复用明细页时重新继承进入时的群组与日期。
onActivated(() => {
  active = true
  selectedDate.value = initialDate()
  groupName.value = typeof route.query.groupName === 'string' ? route.query.groupName : ''
  void loadFirstPage()
})
onDeactivated(() => { active = false; controller?.abort(); pageController?.abort() })
onBeforeUnmount(() => { active = false; controller?.abort(); pageController?.abort() })
watch(() => route.query.groupId, (next, previous) => {
  if (active && route.name === 'history' && next !== previous) {
    groupName.value = typeof route.query.groupName === 'string' ? route.query.groupName : ''
    void loadFirstPage()
  }
})
</script>

<template>
  <main class="history-page">
    <header class="page-header">
      <RouterLink class="back-link" :to="{ name: 'leaderboard', query: { groupId, entryGroupId, date: route.query.date } }" aria-label="返回排行榜">‹</RouterLink>
      <h1>历史明细</h1>
    </header>
    <div class="summary"><span class="summary-caption">{{ currentTab.title }}</span><div class="summary-grid"><div><span>{{ currentTab.countLabel }}</span><strong>{{ summary?.count ?? '—' }} <small>笔</small></strong></div><div><span>{{ currentTab.amountLabel }}</span><strong>{{ summary?.amount ?? '—' }} <small>U</small></strong></div></div></div>
    <div class="filters"><span class="group-name" :title="groupName">{{ groupName || '当前群' }}</span><button class="filter-button" type="button" aria-label="选择日期" @click="openDatePicker"><span>{{ selectedDate.replace(/-/g, '/') }}</span><i aria-hidden="true" /></button></div>
    <section class="history-board" aria-label="历史明细列表">
      <div ref="tabsScroll" class="tabs" :class="{ dragging: draggingTabs }" role="tablist" aria-label="明细类型" @pointerdown="startTabDrag" @pointermove="moveTabDrag" @pointerup="endTabDrag" @pointercancel="endTabDrag" @click.capture="preventDragClick"><button v-for="tab in tabs" :key="tab.id" class="tab" :class="{ active: activeTab === tab.id }" role="tab" type="button" :aria-selected="activeTab === tab.id" @click="selectTab(tab.id, $event)">{{ tab.title }}</button></div>
      <div ref="listScroll" class="list-scroll" role="tabpanel" tabindex="0" @scroll.passive="maybeLoadMore">
        <ul v-if="items.length" class="entries"><li v-for="(item, index) in items" :key="`${item.packId}-${item.type}-${item.roundNum}-${item.time}-${index}`" class="entry"><div class="entry-icon" :class="item.type" aria-hidden="true">{{ detailTypes[item.type].icon }}</div><div class="entry-info"><strong>{{ itemTitle(item) }}</strong><span v-if="groupId === '0'" class="entry-group" :title="item.groupName">{{ item.groupName || '群名称不可用' }}</span><time :datetime="item.time">{{ displayTime(item.time) }}</time></div><strong class="entry-amount" :class="item.type">{{ displayAmount(item.amount) }}</strong></li></ul>
        <p v-if="loading || loadingMore" class="board-message">加载中...</p>
        <div v-else-if="error" class="board-message">{{ error }}<button type="button" @click="() => loadFirstPage()">重试</button></div>
        <button v-else-if="pageError" class="load-more" type="button" @click="retryMore">加载失败，点击重试</button>
        <p v-else-if="loaded && !items.length" class="empty-state">所选日期暂无{{ currentTab.title === '全部' ? '' : currentTab.title }}明细</p>
        <p v-else-if="loaded && !cursor" class="end-note">已展示全部 {{ items.length }} 笔记录</p>
      </div>
    </section>
    <Popup v-model:show="showDatePicker" class="history-popup" position="bottom" round teleport="body" :lock-scroll="false"><DatePicker v-model="pickerDate" title="选择日期" :min-date="minDate" :max-date="maxDate" confirm-button-text="确定" cancel-button-text="取消" @confirm="confirmDate" @cancel="showDatePicker = false" /></Popup>
  </main>
</template>

<style scoped>
.history-page { display: flex; flex-direction: column; width: min(100%, 480px); height: 100vh; height: 100dvh; margin: 0 auto; padding: env(safe-area-inset-top, 0px) 15px calc(16px + env(safe-area-inset-bottom, 0px)); overflow: hidden; color: #fff; background: #ff5f50 url('@/assets/phb.png') center / 100% 100% no-repeat; }
.page-header { position: relative; display: grid; flex: none; place-items: center; height: 52px; }.page-header h1 { margin: 0; font-size: 18px; font-weight: 600; }.back-link { position: absolute; left: 0; display: grid; place-items: center; width: 38px; height: 38px; color: #fff; font-size: 31px; line-height: 1; text-decoration: none; }
.summary { flex: none; padding: 14px 15px 16px; border-radius: 13px; background: #fb8074; }.summary-caption { color: #fff4eb; font-size: 12px; }.summary-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 15px; margin-top: 12px; }.summary-grid > div { min-width: 0; }.summary-grid span { display: block; font-size: 13px; }.summary-grid strong { display: block; margin-top: 5px; overflow-x: auto; font-size: 21px; white-space: nowrap; scrollbar-width: none; }.summary-grid strong::-webkit-scrollbar { display: none; }.summary-grid small { font-size: 12px; font-weight: 500; }
.filters { display: flex; flex: none; align-items: center; gap: 19px; height: 52px; }.group-name { max-width: 52%; overflow: hidden; font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }.filter-button { display: flex; align-items: center; gap: 9px; padding: 0; border: 0; color: #fff; background: transparent; font-size: 14px; white-space: nowrap; cursor: pointer; }.filter-button i { flex: none; width: 0; height: 0; transform: translateY(2px); border: 4px solid transparent; border-top-color: #fff; }
.history-board { display: flex; flex: 1; flex-direction: column; min-height: 0; overflow: hidden; border-radius: 16px; background: #fff; color: #202020; }.tabs { display: flex; flex: none; width: 100%; min-width: 0; height: 55px; overflow-x: auto; overflow-y: hidden; border-bottom: 1px solid #f4eeee; scrollbar-width: none; -ms-overflow-style: none; -webkit-overflow-scrolling: touch; touch-action: pan-x; cursor: grab; user-select: none; -webkit-user-select: none; }.tabs.dragging { cursor: grabbing; }.tabs::-webkit-scrollbar { display: none; width: 0; height: 0; }.tab { position: relative; flex: none; min-width: 85px; padding: 0 10px; border: 0; color: #858585; background: transparent; font-size: 14px; white-space: nowrap; cursor: pointer; }.tab.active { color: #303030; font-weight: 600; }.tab.active::after { position: absolute; bottom: 8px; left: 50%; width: 28px; height: 3px; transform: translateX(-50%); border-radius: 3px; background: #fa5d4c; content: ''; }
.list-scroll { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: #dedede transparent; }.entries { margin: 0; padding: 0 17px; list-style: none; }.entry { display: flex; align-items: center; gap: 10px; min-height: 74px; border-bottom: 1px solid #f1eeee; }.entry:last-child { border-bottom: 0; }.entry-icon { display: grid; flex: none; place-items: center; width: 36px; height: 36px; border-radius: 11px; color: #e46150; background: #fff0e9; font-size: 15px; font-weight: 600; }.entry-icon.CLAIM { color: #b17939; background: #fff3e2; }.entry-icon.REBATE, .entry-icon.GROUP_FEE { color: #cb7143; background: #fff2e9; }.entry-info { display: flex; flex: 1; flex-direction: column; min-width: 0; gap: 6px; }.entry-info strong { overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }.entry-group { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: #777; font-size: 12px; }.entry-info time { color: #aaa; font-size: 12px; }.entry-amount { flex: none; font-size: 14px; white-space: nowrap; }.entry-amount.SEND { color: #393939; }.entry-amount.CLAIM, .entry-amount.REBATE, .entry-amount.GROUP_FEE { color: #e66351; }
.board-message { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 60px; color: #999; font-size: 13px; }.board-message button { border: 0; color: #e66554; background: transparent; cursor: pointer; }.empty-state { margin: 0; padding: 66px 15px; color: #a7a0a0; font-size: 13px; text-align: center; }.load-more { display: inline-flex; align-items: center; justify-content: center; gap: 5px; width: 100%; min-height: 48px; border: 0; color: #e66554; background: #fff; font-size: 13px; line-height: 1; cursor: pointer; }.load-more svg { display: block; flex: none; width: 14px; height: 14px; }.end-note { margin: 0; padding: 16px; color: #aaa; font-size: 12px; text-align: center; }:global(.history-popup.van-popup--bottom) { left: max(0px, calc((100vw - 480px) / 2)); width: min(100%, 480px); }
@media (max-width: 360px) { .entry { gap: 7px; }.entries { padding: 0 12px; }.entry-info strong, .entry-amount { font-size: 12px; }.filters { gap: 12px; } }
@media (min-width: 481px) { .history-page { box-shadow: 0 0 50px #182c261a; } }
</style>
