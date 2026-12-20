import { apiFetch } from './transport'

const apiBaseUrl = String(import.meta.env.VITE_GLOBAL_API_URL || '').replace(/\/+$/, '')

export type HistoryType = 'ALL' | 'SEND' | 'CLAIM' | 'REBATE' | 'GROUP_FEE'
export type HistoryItemType = Exclude<HistoryType, 'ALL'>
export type HistoryItem = {
  groupName: string
  packId: string
  roundNum: number
  type: HistoryItemType
  amount: string
  time: string
}
export type HistorySummary = { count: number; amount: string }
export type HistoryPage = {
  groupId: string
  groupName: string
  date: string
  type: HistoryType
  summary: HistorySummary | null
  items: HistoryItem[]
  nextCursor: string | null
}
export type HistoryRequest = {
  entryGroupId: string
  groupId: string
  date: string
  initData: string
  type: HistoryType
  cursor?: string
}

export class HistoryApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'HistoryApiError'
  }
}

const types: HistoryItemType[] = ['SEND', 'CLAIM', 'REBATE', 'GROUP_FEE']
const amountPattern = /^-?\d+(?:\.\d+)?$/

export async function fetchHistory(payload: HistoryRequest, signal?: AbortSignal): Promise<HistoryPage> {
  let response: Response
  try {
    response = await apiFetch(`${apiBaseUrl}/app/hbjl/history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    })
  } catch (cause) {
    if (signal?.aborted) throw cause
    throw new HistoryApiError('网络连接失败，请稍后重试', 0)
  }

  let reply: { code?: number | string; msg?: string; data?: Record<string, unknown> | null }
  try {
    reply = await response.json() as typeof reply
  } catch {
    throw new HistoryApiError(response.ok ? '历史明细格式异常' : `历史明细请求失败（${response.status}）`, response.status)
  }
  if (!response.ok || !reply || ![200, '200'].includes(reply.code as number | string)) {
    const code = Number(reply?.code)
    throw new HistoryApiError(reply?.msg || `历史明细请求失败（${response.status}）`, response.ok && code >= 400 ? code : response.status)
  }
  const data = reply.data
  if (!data || data.groupId !== payload.groupId || data.date !== payload.date || data.type !== payload.type || !Array.isArray(data.items)) {
    throw new HistoryApiError('历史明细格式异常，请稍后重试', response.status)
  }
  const summary = data.summary
  if (!payload.cursor && (!summary || typeof summary !== 'object' || !Number.isSafeInteger((summary as HistorySummary).count) ||
    (summary as HistorySummary).count < 0 || typeof (summary as HistorySummary).amount !== 'string' || !amountPattern.test((summary as HistorySummary).amount))) {
    throw new HistoryApiError('历史明细汇总格式异常，请稍后重试', response.status)
  }
  const items: HistoryItem[] = data.items.map((raw: unknown) => {
    const item = raw as Record<string, unknown> | null
    if (!item || typeof item.packId !== 'string' || !Number.isSafeInteger(item.roundNum) ||
      !types.includes(item.type as HistoryItemType) || typeof item.amount !== 'string' || !amountPattern.test(item.amount) ||
      typeof item.time !== 'string') {
      throw new HistoryApiError('历史明细记录格式异常，请稍后重试', response.status)
    }
    return { groupName: typeof item.groupName === 'string' ? item.groupName : '', packId: item.packId, roundNum: item.roundNum as number, type: item.type as HistoryItemType, amount: item.amount, time: item.time }
  })
  return {
    groupId: data.groupId as string,
    groupName: typeof data.groupName === 'string' ? data.groupName : payload.groupId,
    date: data.date as string,
    type: data.type as HistoryType,
    summary: summary && typeof summary === 'object' ? summary as HistorySummary : null,
    items,
    nextCursor: typeof data.nextCursor === 'string' && data.nextCursor ? data.nextCursor : null
  }
}
