import { apiFetch } from './transport'

const apiBaseUrl = String(import.meta.env.VITE_GLOBAL_API_URL || '').replace(/\/+$/, '')

export const packetViewStatuses = [
  'WAITING_UNLOCK', 'CAN_UNLOCK', 'CAN_CLAIM', 'CLAIMED', 'WAITING_DRAW',
  'FINISHED', 'EXPIRED', 'PROCESSING', 'UNAVAILABLE'
] as const

export type PacketViewStatus = typeof packetViewStatuses[number]

export type PacketClaimRecord = {
  name: string
  avatar?: string
  time?: string
  amount?: string
  lucky?: boolean
}

export type PacketDetail = {
  packId: string
  isSender: boolean
  senderAvatarUrl: string | null
  senderNickname: string | null
  viewStatus: PacketViewStatus
  walletBound: boolean
  googleEnabled: boolean
  claimedCount: number
  totalCount: number
  amount: string | null
  startTime: string | null
  deadline: string | null
  serverTime: string | null
  // 已领取不等于已开奖。
  claimed: boolean
  myAmount: string | null
  records: PacketClaimRecord[]
}

type DetailReply = {
  code?: number | string
  msg?: string
  data?: Partial<Omit<PacketDetail, 'packId' | 'myAmount' | 'amount' | 'records'>> & {
    packId?: string | number
    myAmount?: string | number | null
    amount?: string | number | null
    records?: PacketClaimRecord[]
  }
}

export async function fetchPacketDetail(packId: string, initData: string, signal?: AbortSignal): Promise<PacketDetail> {
  let response: Response
  try {
    response = await apiFetch(`${apiBaseUrl}/app/hbjl/detail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packId, initData }),
      signal
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('网络连接失败，请稍后重试')
  }

  let reply: DetailReply
  try {
    reply = await response.json() as DetailReply
  } catch {
    throw new Error(response.ok ? '红包信息格式异常，请稍后重试' : `查询失败（${response.status}）`)
  }

  if (!response.ok || ![200, '200'].includes(reply.code as number | string)) {
    throw new Error(reply.msg || `查询失败（${response.status}）`)
  }

  const data = reply.data
  if (!data || String(data.packId) !== packId || !packetViewStatuses.includes(data.viewStatus as PacketViewStatus)) {
    throw new Error('红包信息格式异常，请稍后重试')
  }

  return {
    packId,
    isSender: data.isSender === true,
    senderAvatarUrl: typeof data.senderAvatarUrl === 'string' && data.senderAvatarUrl.trim() ? data.senderAvatarUrl.trim() : null,
    senderNickname: typeof data.senderNickname === 'string' && data.senderNickname.trim() ? data.senderNickname.trim() : null,
    viewStatus: data.viewStatus as PacketViewStatus,
    walletBound: data.walletBound !== false,
    googleEnabled: data.googleEnabled === true,
    claimedCount: Number(data.claimedCount) || 0,
    totalCount: Number(data.totalCount) || 0,
    amount: data.amount == null ? null : String(data.amount),
    startTime: data.startTime || null,
    deadline: data.deadline || null,
    serverTime: data.serverTime || null,
    claimed: data.claimed === true || data.viewStatus === 'CLAIMED' || data.myAmount != null,
    myAmount: data.viewStatus !== 'FINISHED' || data.myAmount == null ? null : String(data.myAmount),
    records: Array.isArray(data.records) ? data.records : []
  }
}
