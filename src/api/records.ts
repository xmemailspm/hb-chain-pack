import { apiFetch } from './transport'

const apiBaseUrl = String(import.meta.env.VITE_GLOBAL_API_URL || '').replace(/\/+$/, '')

export type PacketRecord = {
  avatarUrl: string | null
  nickname: string
  amount: string
  receiveTime: string
  receiveNo: string | null
  userId: string | null
  isMine: boolean
  isNextSender: boolean
}

type RecordsReply = {
  code?: number | string
  msg?: string
  data?: Array<{
    avatarUrl?: string | null
    nickname?: string
    amount?: string | number | null
    receiveTime?: string
    receiveNo?: string | null
    userId?: string | number | null
    telegramUserId?: string | number | null
    tgUserId?: string | number | null
    isMine?: boolean
    isSelf?: boolean
    isNextSender?: boolean
  }>
}

export async function fetchPacketRecords(packId: string, initData: string, signal?: AbortSignal): Promise<PacketRecord[]> {
  let response: Response
  try {
    response = await apiFetch(`${apiBaseUrl}/app/hbjl/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packId, initData }),
      signal
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('领取记录网络连接失败，请稍后重试')
  }

  let reply: RecordsReply
  try {
    reply = await response.json() as RecordsReply
  } catch {
    throw new Error(response.ok ? '领取记录格式异常，请稍后重试' : `领取记录查询失败（${response.status}）`)
  }

  if (!response.ok || ![200, '200'].includes(reply.code as number | string)) {
    throw new Error(reply.msg || `领取记录查询失败（${response.status}）`)
  }
  if (!Array.isArray(reply.data)) throw new Error('领取记录格式异常，请稍后重试')

  return reply.data.map(item => ({
    avatarUrl: typeof item.avatarUrl === 'string' && item.avatarUrl.trim() ? item.avatarUrl : null,
    nickname: typeof item.nickname === 'string' && item.nickname.trim() ? item.nickname : '匿名用户',
    amount: item.amount == null ? '待揭晓' : String(item.amount),
    receiveTime: typeof item.receiveTime === 'string' ? item.receiveTime : '',
    receiveNo: typeof item.receiveNo === 'string' && item.receiveNo ? item.receiveNo : null,
    userId: item.userId == null && item.telegramUserId == null && item.tgUserId == null
      ? null : String(item.userId ?? item.telegramUserId ?? item.tgUserId),
    isMine: item.isMine === true || item.isSelf === true,
    isNextSender: item.isNextSender === true
  }))
}
