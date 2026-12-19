import { apiFetch } from './transport'

const apiBaseUrl = String(import.meta.env.VITE_GLOBAL_API_URL || '').replace(/\/+$/, '')
const CLAIM_URL = `${apiBaseUrl}/app/hbjl/claim`

type ClaimReply = {
  code?: number | string
  msg?: string
  message?: string
  data?: {
    packId?: number | string
    receiveNo?: string
    freezeAmount?: number | string
    claimedCount?: number
    totalCount?: number
    status?: string
    amount?: number | string | null
  }
}

export type ClaimResult = {
  amount: string | null
  claimedCount?: number
  totalCount?: number
  receiveNo?: string
}

export class ClaimError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ClaimError'
  }
}

export async function claimPacket(packId: string, initData: string, signal: AbortSignal): Promise<{ message: string; data: ClaimResult }> {
  let response: Response
  try {
    response = await apiFetch(CLAIM_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packId, initData }),
      signal
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new ClaimError('网络连接失败，请稍后重试')
  }

  let reply: ClaimReply | null
  try {
    reply = await response.json() as ClaimReply
  } catch {
    if (!response.ok) throw new ClaimError(`领取失败（${response.status}），请稍后重试`)
    throw new ClaimError('领取结果格式异常，请稍后重试')
  }

  if (!reply || typeof reply !== 'object') {
    throw new ClaimError('领取结果格式异常，请稍后重试')
  }

  const message = reply.msg || reply.message || '领取失败，请重试'
  if (!response.ok || ![200, '200'].includes(reply.code as number | string)) {
    throw new ClaimError(message)
  }

  const amount = reply.data?.amount
  // 未开奖时金额为空，仍须核对领取状态、红包编号和非空金额格式。
  const validAmount = amount == null || (typeof amount === 'number' || typeof amount === 'string') &&
    String(amount).trim() !== '' && Number.isFinite(Number(amount)) && Number(amount) >= 0
  const matchingPacket = reply.data?.packId === undefined || String(reply.data.packId) === packId
  if (reply.data?.status !== 'CLAIMED' || !validAmount || !matchingPacket) {
    throw new ClaimError('领取结果异常，请稍后查看详情')
  }

  return {
    message: reply.msg || '领取成功',
    data: {
      amount: amount == null ? null : String(amount),
      claimedCount: reply.data.claimedCount,
      totalCount: reply.data.totalCount,
      receiveNo: reply.data.receiveNo
    }
  }
}
