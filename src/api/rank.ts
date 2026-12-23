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
/** 后端提供的独立模拟资料；name 含测试标识，avatar 为 HTTPS 地址。 */
export type PreviewProfile = { name: string; avatar: string }
export type RankData = {
  /** 仅预览请求返回三组资料，不能合入真实 items。 */
  previewProfiles: PreviewProfile[]
  /** 独立预览比例；旧接口、单群、关闭及亏损榜均为空。 */
  previewRatio: number | null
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
  type?: RankType | 'PREVIEW'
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
      body: JSON.stringify(payload),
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
    previewProfiles: payload.type === 'PREVIEW' && group.groupId === '0' && Array.isArray(data.previewProfiles)
      ? data.previewProfiles.filter((row): row is PreviewProfile =>
        typeof row?.name === 'string' && row.name.startsWith('测试·') &&
        typeof row.avatar === 'string' && row.avatar.startsWith('https://'))
      : [],
    previewRatio: group.groupId === '0' && typeof data.previewRatio === 'string' &&
      /^(0([.][0-9]{1,6})?|1([.]0{1,6})?)$/.test(data.previewRatio) ? Number(data.previewRatio) : null,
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
