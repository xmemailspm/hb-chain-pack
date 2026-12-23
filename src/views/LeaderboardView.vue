<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DatePicker, Loading, Picker, Popup, PullRefresh, showFailToast } from 'vant'
import 'vant/es/popup/style'
import 'vant/es/picker/style'
import 'vant/es/date-picker/style'
import 'vant/es/loading/style'
import 'vant/es/pull-refresh/style'
import 'vant/es/toast/style'
import RankPreview from './RankPreview.vue'
import defaultAvatar from '@/assets/xlogo.jpg'
import { fetchRank, RankApiError, type RankGroup, type RankItem, type RankStats, type RankType } from '@/api/rank'
import { getRankGroupId } from '@/utils/packetId'
import { waitTelegramInitData } from '@/utils/telegramInitData'

const route = useRoute()
const router = useRouter()
const boards: { id: RankType; label: string }[] = [
  { id: 'PROFIT', label: '盈利榜' },
  { id: 'LOSS', label: '亏损榜' },
  { id: 'CLAIM_COUNT', label: '点包次数榜' }
]
const activeBoard = ref<RankType>('PROFIT')
const selectedGroupId = ref('')
// 选择统计范围不丢失验签入口，刷新和群列表翻页仍可回到全群榜。
const entryGroupId = ref(String(route.query.entryGroupId || getRankGroupId(route) || ''))
const selectedGroupName = ref('所有群')
const selectedDate = ref('')
const groups = ref<RankGroup[]>([])
const groupCursor = ref<string | null>(null)
// 预览不写入真实榜单数组；重新加载时先撤下旧入口。
const previewRatio = ref<number | null>(null)
const items = ref<RankItem[]>([])
const cursor = ref<string | null>(null)
const emptyStats: RankStats = { sendCount: 0, sendAmount: '0', claimCount: 0, receivedAmount: '0', rebateAmount: '0', groupCommissionAmount: '0' }
const stats = ref<RankStats>({ ...emptyStats })
const loading = ref(false)
const loadingMore = ref(false)
const loadingGroups = ref(false)
const refreshing = ref(false)
const loaded = ref(false)
const error = ref('')
const pageError = ref('')
const groupError = ref('')
const rateLimited = ref(false)
const showGroupPicker = ref(false)
const showDatePicker = ref(false)
const pickerDate = ref<string[]>([])
const boardScroll = ref<HTMLElement | null>(null)
const groupOptions = computed(() => groups.value.map(group => ({ text: group.groupName, value: group.groupId })))
const minDate = new Date(2020, 0, 1)
const maxDate = new Date()
let controller: AbortController | undefined
let pageController: AbortController | undefined
let groupController: AbortController | undefined
let rateLimitedUntil = 0
let rateLimitTimer: number | undefined
let cursorRecoveryAttempted = false

function formatAmount(value: string) {
  const source = String(value).trim()
  if (!source) return '0'

  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(source)
  if (!match) return source

  const sign = match[1] === '-' ? '-' : ''
  const digits = `${match[2]}${match[3] || ''}`
  const exponent = Number(match[4] || 0)
  const decimalIndex = match[2].length + exponent
  let integerPart: string
  let fractionPart: string

  if (decimalIndex <= 0) {
    integerPart = '0'
    fractionPart = `${'0'.repeat(-decimalIndex)}${digits}`
  } else if (decimalIndex >= digits.length) {
    integerPart = `${digits}${'0'.repeat(decimalIndex - digits.length)}`
    fractionPart = ''
  } else {
    integerPart = digits.slice(0, decimalIndex)
    fractionPart = digits.slice(decimalIndex)
  }

  integerPart = integerPart.replace(/^0+(?=\d)/, '')
  fractionPart = fractionPart.replace(/0+$/, '')
  return `${sign}${integerPart}${fractionPart ? `.${fractionPart}` : ''}`
}

function rankValue(item: RankItem) {
  if (activeBoard.value === 'CLAIM_COUNT') return `${item.value} 次`
  const value = formatAmount(item.value)
  return `${value.startsWith('-') ? '' : '+'}${value} U`
}

function rankTime(value: string | null) {
  const match = /(?:T|\s)(\d{2}:\d{2})/.exec(value || '')
  return match?.[1] || ''
}

function mergeGroups(current: RankGroup[], incoming: RankGroup[]) {
  const result = new Map(current.map(group => [group.groupId, group]))
  result.set('0', {groupId:'0',groupName:'所有群'})
  for (const group of incoming) result.set(group.groupId, group)
  return [...result.values()]
}

function showError(cause: unknown, fallback: string) {
  const message = cause instanceof Error ? cause.message : fallback
  showFailToast({ message, duration: 2500, className: 'unlock-toast--error' })
  return message
}

async function loadFirstPage(recoveringCursor = false) {
  if (!recoveringCursor) cursorRecoveryAttempted = false
  controller?.abort()
  pageController?.abort()
  groupController?.abort()
  const current = new AbortController()
  controller = current
  previewRatio.value = null
  items.value = []
  cursor.value = null
  stats.value = { ...emptyStats }
  error.value = ''
  pageError.value = ''
  loading.value = true
  loaded.value = false
  if (boardScroll.value) boardScroll.value.scrollTop = 0
  try {
    const initData = await waitTelegramInitData()
    if (current.signal.aborted) return
    const groupId = selectedGroupId.value || getRankGroupId(route)
    if (!groupId) throw new Error('缺少群 ID，请从机器人排行榜入口进入')
    const result = await fetchRank({
      entryGroupId: entryGroupId.value,
      groupId, initData, ...(selectedDate.value ? { date: selectedDate.value } : {}),
      type: activeBoard.value
    }, current.signal)
    if (current.signal.aborted) return
    selectedGroupId.value = result.group.groupId
    selectedGroupName.value = result.group.groupName
    selectedDate.value = result.date
    stats.value = result.myStats
    previewRatio.value = result.previewRatio
    items.value = result.items
    cursor.value = result.nextCursor
    groups.value = mergeGroups([], [])
    groupCursor.value = result.nextGroupCursor === '0' ? '0' : null
    groupError.value = ''
    loaded.value = true
  } catch (cause) {
    if (!current.signal.aborted) error.value = showError(cause, '排行榜加载失败')
  } finally {
    if (controller === current) {
      loading.value = false
      refreshing.value = false
      controller = undefined
      await nextTick()
      maybeLoadMore()
    }
  }
}

async function loadMore() {
  if (!cursor.value || loading.value || loadingMore.value || rateLimited.value) return
  const nextCursor = cursor.value
  const current = new AbortController()
  pageController = current
  loadingMore.value = true
  pageError.value = ''
  try {
    const initData = await waitTelegramInitData()
    if (current.signal.aborted) return
    const result = await fetchRank({
      entryGroupId: entryGroupId.value,
      groupId: selectedGroupId.value, initData, date: selectedDate.value,
      type: activeBoard.value, cursor: nextCursor
    }, current.signal)
    if (current.signal.aborted) return
    items.value = [...items.value, ...result.items]
    cursor.value = result.nextCursor === nextCursor ? null : result.nextCursor
    stats.value = result.myStats
    await nextTick()
    maybeLoadMore()
  } catch (cause) {
    if (current.signal.aborted) return
    if (cause instanceof RankApiError && cause.status === 400) {
      if (!cursorRecoveryAttempted) {
        cursorRecoveryAttempted = true
        void loadFirstPage(true)
      } else {
        pageError.value = showError(cause, '排行榜数据已更新，请稍后重试')
      }
      return
    }
    if (cause instanceof RankApiError && cause.status === 429) {
      rateLimitedUntil = Date.now() + 60000
      rateLimited.value = true
      window.clearTimeout(rateLimitTimer)
      rateLimitTimer = window.setTimeout(() => { rateLimited.value = false }, rateLimitedUntil - Date.now())
    }
    pageError.value = showError(cause, '下一页加载失败')
  } finally {
    if (pageController === current) {
      loadingMore.value = false
      pageController = undefined
      await nextTick()
      maybeLoadMore()
    }
  }
}

// 仅在打开下拉框时加载参与群，不把启动链接里的群强行加入选项。
watch(showGroupPicker, open => {
  if (open && groupCursor.value === '0') void loadMoreGroups()
})

async function loadMoreGroups() {
  if (!groupCursor.value || loadingGroups.value || !selectedGroupId.value) return
  const nextCursor = groupCursor.value
  const current = new AbortController()
  groupController = current
  loadingGroups.value = true
  groupError.value = ''
  try {
    const initData = await waitTelegramInitData()
    if (current.signal.aborted) return
    const result = await fetchRank({
      entryGroupId: entryGroupId.value,
      groupId: selectedGroupId.value, initData, date: selectedDate.value,
      type: activeBoard.value, groupCursor: nextCursor
    }, current.signal)
    if (current.signal.aborted) return
    groups.value = mergeGroups(groups.value, result.groups)
    groupCursor.value = result.nextGroupCursor === nextCursor ? null : result.nextGroupCursor
  } catch (cause) {
    if (current.signal.aborted) return
    groupError.value = showError(cause, '群聊加载失败')
  } finally {
    if (groupController === current) {
      loadingGroups.value = false
      groupController = undefined
    }
  }
}

function maybeLoadMore() {
  const target = boardScroll.value
  if (!target || !cursor.value || loading.value || loadingMore.value || pageError.value) return
  if (target.scrollTop + target.clientHeight >= target.scrollHeight - 100) void loadMore()
}

function confirmGroup({ selectedValues }: { selectedValues: (string | number)[] }) {
  const nextId = String(selectedValues[0] || '')
  if (!nextId) return
  const group = groups.value.find(item => item.groupId === nextId)
  showGroupPicker.value = false
  if (nextId === selectedGroupId.value) return
  selectedGroupId.value = nextId
  selectedGroupName.value = group?.groupName || nextId
  void router.replace({ name: 'leaderboard', query: { groupId: nextId, entryGroupId: entryGroupId.value } })
  void loadFirstPage()
}

function confirmDate({ selectedValues }: { selectedValues: string[] }) {
  showDatePicker.value = false
  const nextDate = selectedValues.join('-')
  if (nextDate === selectedDate.value) return
  selectedDate.value = nextDate
  void loadFirstPage()
}

function openDatePicker() {
  const date = selectedDate.value || new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  pickerDate.value = date.split('-')
  showDatePicker.value = true
}

function selectBoard(type: RankType) {
  if (activeBoard.value === type) return
  activeBoard.value = type
  void loadFirstPage()
}

onActivated(() => {
  const groupId = getRankGroupId(route)
  // 冷启动由接口默认今天；从明细返回时保留排行榜原先选中的日期。
  const groupChanged = Boolean(groupId && groupId !== selectedGroupId.value)
  if (groupChanged) {
    selectedGroupId.value = groupId!
    selectedDate.value = ''
  }
  void loadFirstPage()
})
onDeactivated(() => { controller?.abort(); pageController?.abort(); groupController?.abort() })
onBeforeUnmount(() => { controller?.abort(); pageController?.abort(); groupController?.abort(); window.clearTimeout(rateLimitTimer) })
watch(() => route.query.groupId, (value, previous) => {
  if (route.name !== 'leaderboard' || value === previous) return
  const groupId = typeof value === 'string' ? value : ''
  if (groupId && groupId !== selectedGroupId.value) {
    selectedGroupId.value = groupId
    selectedDate.value = ''
    void loadFirstPage()
  }
})
</script>

<template>
  <main class="leaderboard-page">
    <header class="page-header">
      <h1>排行榜</h1>
      <RouterLink v-if="selectedGroupId && selectedDate" class="history-link" :to="{ name: 'history', query: { groupId: selectedGroupId, entryGroupId, groupName: selectedGroupName, date: selectedDate } }">历史明细</RouterLink>
    </header>
    <section class="stats-grid" aria-label="红包统计">
      <div class="stat"><span>发包次数</span><strong>{{ stats.sendCount }}</strong></div>
      <div class="stat"><span>发包金额</span><strong>{{ formatAmount(stats.sendAmount) }}U</strong></div>
      <div class="stat"><span>抢包次数</span><strong>{{ stats.claimCount }}</strong></div>
      <div class="stat"><span>抢包金额</span><strong>{{ formatAmount(stats.receivedAmount) }}U</strong></div>
      <div class="stat"><span>首包反水</span><strong>{{ formatAmount(stats.rebateAmount) }}U</strong></div>
      <div class="stat"><span>群主分成</span><strong>{{ formatAmount(stats.groupCommissionAmount) }}U</strong></div>
    </section>
    <div class="filters">
      <button class="filter-button" type="button" aria-label="选择群组" @click="showGroupPicker = true">
        <span class="filter-label">{{ selectedGroupName }}</span><span class="filter-caret" aria-hidden="true"></span>
      </button>
      <button class="filter-button date-button" type="button" aria-label="选择日期" @click="openDatePicker">
        {{ selectedDate ? selectedDate.replace(/-/g, '/') : '选择日期' }}<span class="filter-caret" aria-hidden="true"></span>
      </button>
    </div>
    <section class="board" aria-label="排行榜名单">
      <div class="board-tabs" role="tablist" aria-label="排行榜类型">
        <button v-for="board in boards" :key="board.id" class="board-tab" :class="{ active: activeBoard === board.id }" type="button" role="tab" :aria-selected="activeBoard === board.id" @click="selectBoard(board.id)">{{ board.label }}</button>
      </div>
      <RankPreview v-if="selectedGroupId === '0' && activeBoard !== 'LOSS' && previewRatio !== null"
        :entry-group-id="entryGroupId" :initial="activeBoard" />
      <div ref="boardScroll" class="board-scroll" role="tabpanel" tabindex="0" @scroll.passive="maybeLoadMore">
        <PullRefresh v-model="refreshing" @refresh="() => loadFirstPage()">
          <ol class="rank-list">
            <li v-for="member in items" :key="`${member.rank}-${member.nickname}`" class="rank-row">
              <span class="rank-number">{{ member.rank }}</span>
              <img :src="member.avatarUrl || defaultAvatar" alt="" class="rank-avatar" @error="($event.target as HTMLImageElement).src = defaultAvatar" />
              <div class="rank-person"><span>{{ member.nickname }}</span><time v-if="rankTime(member.lastActivityTime)">{{ rankTime(member.lastActivityTime) }}</time></div>
              <strong class="rank-value">{{ rankValue(member) }}</strong>
            </li>
          </ol>
          <div v-if="loading || loadingMore" class="board-message"><Loading size="20px" color="#1989fa" />加载中...</div>
          <button v-else-if="pageError" class="board-retry" type="button" :disabled="rateLimited" @click="loadMore">{{ rateLimited ? '请求频繁，请稍后重试' : '加载失败，点击重试' }}</button>
          <div v-else-if="error" class="board-message">{{ error }}<button type="button" class="board-retry" @click="() => loadFirstPage()">重试</button></div>
          <div v-else-if="loaded && !items.length" class="board-message">暂无排行数据</div>
        </PullRefresh>
      </div>
    </section>
    <footer class="stats-note">
      <strong>统计说明</strong>
      <p>1、净盈亏＝已结算抢包金额－发包金额，不含首包反水和群主分成； 2、点包次数按成功领取次数计算； 3、{{ selectedGroupId === '0' ? '所有群合并统计，同一红包只计算一次' : '统计当前群组' }}</p>
    </footer>
    <Popup v-model:show="showGroupPicker" class="leaderboard-popup" position="bottom" round teleport="body" :lock-scroll="false" :lazy-render="false">
      <Picker :model-value="[selectedGroupId]" title="近90天参与的群" :columns="groupOptions" confirm-button-text="确定" cancel-button-text="取消" @confirm="confirmGroup" @cancel="showGroupPicker = false" />
      <button v-if="groupCursor || groupError" class="group-more" type="button" :disabled="loadingGroups" @click="loadMoreGroups">{{ loadingGroups ? '加载中...' : groupError ? '加载失败，点击重试' : '加载更多群聊' }}</button>
    </Popup>
    <Popup v-model:show="showDatePicker" class="leaderboard-popup" position="bottom" round teleport="body" :lock-scroll="false" :lazy-render="false">
      <DatePicker v-model="pickerDate" title="选择日期" :min-date="minDate" :max-date="maxDate" confirm-button-text="确定" cancel-button-text="取消" @confirm="confirmDate" @cancel="showDatePicker = false" />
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
  margin: 0 auto;
  padding: env(safe-area-inset-top, 0px) 15px 0;
  overflow: hidden;
  color: #fff;
  background: #ff5f50 url('@/assets/phb.png') center / 100% 100% no-repeat;
}

.page-header { position: relative; display: grid; flex: none; place-items: center; height: 52px; }
.page-header h1 { margin: 0; font-size: 18px; font-weight: 600; }
.history-link {
  position: absolute;
  right: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 44px;
  padding: 0 3px 0 8px;
  appearance: none;
  border: 0;
  background: transparent;
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
}
.history-link::after {
  content: '';
  width: 7px;
  height: 7px;
  border-top: 1.5px solid currentColor;
  border-right: 1.5px solid currentColor;
  transform: rotate(45deg);
}
.history-link:active { opacity: .75; }

.stats-grid { display: grid; flex: none; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
.stat { position: relative; z-index: 1; display: flex; flex-direction: column; justify-content: center; min-width: 0; height: 64px; padding: 0 16px; border-radius: 8px; background: #fb8074; }
.stat span { font-size: 13px; }
.stat strong { max-width: 100%; margin-top: 5px; overflow-x: auto; font-size: 16px; font-weight: 700; white-space: nowrap; scrollbar-width: none; }
.stat strong::-webkit-scrollbar { display: none; }

.filters { display: flex; flex: none; align-items: center; gap: 16px; height: 52px; min-width: 0; }
.filter-button { display: flex; align-items: center; gap: 10px; min-width: 0; max-width: 48%; padding: 0; border: 0; color: #fff; background: transparent; font-size: 14px; white-space: nowrap; cursor: pointer; }
.filter-caret { flex: none; width: 0; height: 0; transform: translateY(2px); border: 4px solid transparent; border-top-color: #fff; }
.date-button { max-width: 42%; }
@media (max-width: 360px) {
  .filters { gap: 10px; }
  .filter-button { gap: 6px; font-size: 13px; }
  .stat { padding-inline: 12px; }
}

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

.filter-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.rank-person time { min-height: 17px; }
.board-message { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; color: #999; font-size: 13px; }
.board-retry { display: block; margin: 12px auto; padding: 8px 12px; border: 0; background: transparent; color: #f15b4b; cursor: pointer; }
.group-more { display: block; width: 100%; height: 48px; border: 0; border-top: 1px solid #eee; background: #fff; color: #f15b4b; font-size: 14px; }
.group-more:disabled { opacity: .5; }
.board-scroll :deep(.van-pull-refresh), .board-scroll :deep(.van-pull-refresh__track) { min-height: 100%; }
</style>
