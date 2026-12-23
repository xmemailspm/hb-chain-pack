import { apiFetch } from './transport'

const apiBaseUrl = String(import.meta.env.VITE_GLOBAL_API_URL || '').replace(/\/+$/, '')

export type RankType = 'PROFIT' | 'LOSS' | 'CLAIM_COUNT'
export type RankGroup = { groupId: string; groupName: string }
export type RankItem = {
  rank: number
  avatarUrl: string | null
  nickname: string
  value: string
  lastActivityTime: string | null
}
export type RankStats = {
  sendCount: number
  sendAmount: string
  claimCount: number
  receivedAmount: string
  rebateAmount: string
  groupCommissionAmount: string
}
export type RankData = {
  group: RankGroup
  groups: RankGroup[]
  nextGroupCursor: string | null
  date: string
  type: RankType
  myStats: RankStats
  items: RankItem[]
  nextCursor: string | null
}
export type RankRequest = {
  /** 所有群查询用真实入口群校验机器人，不能以 0 代替。 */
  entryGroupId?: string
  groupId: string
  initData: string
  date?: string
  type?: RankType
  cursor?: string
  groupCursor?: string
}

export class RankApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'RankApiError'
  }
}

function textValue(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value)
}

function groupValue(value: unknown): RankGroup | null {
  if (!value || typeof value !== 'object') return null
  const group = value as Record<string, unknown>
  const groupId = textValue(group.groupId)
  return groupId ? { groupId, groupName: textValue(group.groupName, groupId) } : null
}

export async function fetchRank(payload: RankRequest, signal?: AbortSignal): Promise<RankData> {
  let response: Response
  try {
    response = await apiFetch(`${apiBaseUrl}/app/hbjl/rank`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // 测试站显式声明可显示模拟榜；单群、亏损、群选择器和生产请求不变。
      body: JSON.stringify(import.meta.env.MODE === 'development' && payload.groupId === '0' &&
        !payload.groupCursor && (payload.type === 'PROFIT' || payload.type === 'CLAIM_COUNT')
        ? { ...payload, type: 'SIM_' + payload.type } : payload),
      signal
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new RankApiError('网络连接失败，请稍后重试', 0)
  }

  let reply: { code?: number | string; msg?: string; data?: Record<string, unknown> }
  try {
    reply = await response.json() as typeof reply
  } catch {
    throw new RankApiError(response.ok ? '排行榜数据格式异常' : `排行榜请求失败（${response.status}）`, response.status)
  }
  if (!response.ok || ![200, '200'].includes(reply.code as number | string)) {
    throw new RankApiError(reply.msg || `排行榜请求失败（${response.status}）`, response.ok ? Number(reply.code) || response.status : response.status)
  }
  const data = reply.data
  const group = groupValue(data?.group)
  if (!data || !group || !Array.isArray(data.items)) {
    throw new RankApiError('排行榜数据格式异常', response.status)
  }
  const stats = (data.myStats || {}) as Record<string, unknown>
  const type = data.type
  return {
    group,
    groups: Array.isArray(data.groups) ? data.groups.map(groupValue).filter((item): item is RankGroup => item !== null) : [],
    nextGroupCursor: textValue(data.nextGroupCursor) || null,
    date: textValue(data.date),
    type: type === 'LOSS' || type === 'CLAIM_COUNT' ? type : 'PROFIT',
    myStats: {
      sendCount: Number(stats.sendCount) || 0,
      sendAmount: textValue(stats.sendAmount, '0'),
      claimCount: Number(stats.claimCount) || 0,
      receivedAmount: textValue(stats.receivedAmount, '0'),
      rebateAmount: textValue(stats.rebateAmount, '0'),
      groupCommissionAmount: textValue(stats.groupCommissionAmount, '0')
    },
    items: data.items.map((raw: unknown) => {
      const item = (raw || {}) as Record<string, unknown>
      return {
        rank: Number(item.rank) || 0,
        avatarUrl: typeof item.avatarUrl === 'string' && item.avatarUrl ? item.avatarUrl : null,
        nickname: textValue(item.nickname, '匿名用户'),
        value: textValue(item.value, '0'),
        lastActivityTime: typeof item.lastActivityTime === 'string' ? item.lastActivityTime : null
      }
    }),
    nextCursor: textValue(data.nextCursor) || null
  }
}
