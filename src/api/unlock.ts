import { apiFetch } from './transport'

const apiBaseUrl = String(import.meta.env.VITE_GLOBAL_API_URL || '').replace(/\/+$/, '')
const UNLOCK_URL = `${apiBaseUrl}/app/hbjl/unlock`

type ApiReply = {
  code?: number | string
  success?: boolean
  message?: string
  msg?: string
}

export class UnlockError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UnlockError'
  }
}

function getReplyMessage(reply: ApiReply | null): string | undefined {
  return reply?.msg || reply?.message
}

export async function unlockPacket(packId: string, pwd: string, initData: string, googleCode?: string, signal?: AbortSignal) {
  let response: Response
  try {
    response = await apiFetch(UNLOCK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packId, pwd, initData, ...(googleCode ? { googleCode } : {}) }),
      signal
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new UnlockError('网络连接失败，请稍后重试')
  }

  const text = await response.text()
  let reply: ApiReply | null = null
  if (text) {
    try {
      reply = JSON.parse(text) as ApiReply
    } catch {
      if (response.ok) throw new UnlockError('接口返回格式异常，请稍后重试')
    }
  }

  if (!response.ok) {
    throw new UnlockError(getReplyMessage(reply) || `解锁失败（${response.status}），请重试`)
  }

  if (!reply || typeof reply !== 'object' || Array.isArray(reply)) {
    throw new UnlockError('接口返回格式异常，请稍后重试')
  }

  if (reply.success === false || ![200, '200'].includes(reply.code as number | string)) {
    throw new UnlockError(getReplyMessage(reply) || '解锁失败，请检查支付密码')
  }

  return getReplyMessage(reply) || '解锁成功'
}
