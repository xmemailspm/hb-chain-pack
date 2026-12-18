import { apiFetch } from './transport'

const apiBaseUrl = String(import.meta.env.VITE_GLOBAL_API_URL || '').replace(/\/+$/, '')

export type PackContext = { groupId: string; robotId: string }

type PackContextReply = {
  code?: number | string
  msg?: string
  data?: Partial<PackContext> | null
}

export async function fetchPackContext(packId: string, initData: string, signal?: AbortSignal): Promise<PackContext> {
  if (!/^[1-9]\d*$/.test(packId)) throw new Error('红包 ID 无效，请从原红包重新进入')
  let response: Response
  try {
    response = await apiFetch(`${apiBaseUrl}/app/hbjl/packContext`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ packId, initData }),
      signal
    })
  } catch (cause) {
    if (signal?.aborted) throw cause
    throw new Error('网络连接失败，请稍后重试')
  }
  let reply: PackContextReply
  try {
    reply = await response.json() as PackContextReply
  } catch {
    throw new Error(response.ok ? '红包来源信息格式异常，请稍后重试' : `红包来源查询失败（${response.status}）`)
  }
  if (!response.ok || !reply || ![200, '200'].includes(reply.code as number | string)) {
    throw new Error(reply?.msg || (response.status === 401 ? '红包不存在或无权访问' : `红包来源查询失败（${response.status}）`))
  }
  const data = reply.data
  if (!data || typeof data.groupId !== 'string' || !data.groupId.trim() ||
    typeof data.robotId !== 'string' || !data.robotId.trim()) {
    throw new Error('红包来源信息格式异常，请稍后重试')
  }
  return { groupId: data.groupId, robotId: data.robotId }
}
