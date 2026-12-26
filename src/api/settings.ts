import { ApiResponseError, apiFetch } from './transport'

const apiBaseUrl = String(import.meta.env.VITE_GLOBAL_API_URL || '').replace(/\/+$/, '')

type ApiReply<T> = { code?: number | string; msg?: string; data?: T | null }
export type NotifySettings = { claim: number; autoClaim: number; rebate: number; groupFee: number; refund: number }
/** 自定义延迟为 0～30 秒的整秒值，接口单位为毫秒，空值表示跟随系统。 */
export type ClaimDelay = number | null
function isDelay(value: unknown): value is ClaimDelay {
  return value === null || (typeof value === 'number' && value >= 0 && value <= 30000 && value % 1000 === 0)
}
/** 本群开奖前本人金额：-1 跟随系统，1 显示，0 隐藏。 */
export type ClaimVisibility = -1 | 0 | 1
function isVisibility(value: unknown): value is ClaimVisibility {
  return value === -1 || value === 0 || value === 1
}
export type GroupSettings = {
  /** 后端未授权或旧服务不支持时缺省，不展示操作入口。 */
  claimVisibility?: ClaimVisibility
  groupId: string
  groupName: string
  canExport: boolean
  canSync: boolean
  sync?: number
  /** 旧服务无时间规则时不提交延迟；null 跟随系统，0 为即抢。 */
  timing?: { delayMs: ClaimDelay; priority: number; protectMs: number; min: number; max: number }
  canEnable: boolean
  enabled: number
  minAmount?: string
  maxAmount?: string
  profit: string
  loss: string
  net: string
  version: string
}
export type SettingsData = { notify: NotifySettings; isOwner: boolean; group: GroupSettings }
export type SettingsContext = { groupId: string; robotId: string; initData: string }

export class SettingsApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'SettingsApiError'
  }
}

function text(value: unknown, fallback = ''): string {
  return value === null || value === undefined ? fallback : String(value)
}

function flag(value: unknown, fallback = 0): number {
  if (value === 1 || value === '1') return 1
  if (value === 0 || value === '0') return 0
  return fallback
}

async function request<T>(path: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await apiFetch(`${apiBaseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new SettingsApiError('网络连接失败，请稍后重试', 0)
  }

  let reply: ApiReply<T> | null = null
  try {
    reply = await response.json() as ApiReply<T>
  } catch {
    throw new SettingsApiError(response.ok ? '设置数据格式异常' : `请求失败（${response.status}）`, response.status)
  }
  if (!response.ok || !reply || ![200, '200'].includes(reply.code as number | string)) {
    throw new SettingsApiError(reply?.msg || `请求失败（${response.status}）`, response.status)
  }
  if (reply.data === null || reply.data === undefined) throw new SettingsApiError('设置数据为空，请稍后重试', response.status)
  return reply.data
}

function common(context: SettingsContext) {
  return { robotId: context.robotId, groupId: context.groupId, initData: context.initData }
}

export async function fetchSettings(context: SettingsContext, signal?: AbortSignal): Promise<SettingsData> {
  const data = await request<Record<string, unknown>>('/app/hbjl/settings', common(context), signal)
  const notify = (data.notify || {}) as Record<string, unknown>
  const group = (data.group || {}) as Record<string, unknown>
  const groupId = text(group.groupId)
  if (!groupId || groupId !== context.groupId) throw new SettingsApiError('群设置数据异常，请重新打开小程序', 200)
  return {
    notify: {
      claim: flag(notify.claim, 1),
      autoClaim: flag(notify.autoClaim, 1),
      rebate: flag(notify.rebate, 1),
      groupFee: flag(notify.groupFee, 1),
      refund: flag(notify.refund, 1)
    },
    isOwner: data.isOwner === true,
    group: {
      groupId,
      groupName: text(group.groupName, groupId),
      canExport: group.canExport === true,
      canSync: group.canSync === true,
      ...(isVisibility(group.claimVisibility) ? { claimVisibility: group.claimVisibility } : {}),
      ...(group.sync === undefined ? {} : { sync: flag(group.sync) }),
      timing: typeof group.minDelayMs === 'number' ? {
        delayMs: isDelay(group.delayMs) ? group.delayMs : null,
        priority: Number(group.priority), protectMs: Number(group.protectMs),
        min: group.minDelayMs, max: Number(group.maxDelayMs)
      } : undefined,
      canEnable: group.canEnable === true,
      enabled: flag(group.enabled),
      minAmount: typeof group.minAmount === 'string' ? group.minAmount : undefined,
      maxAmount: typeof group.maxAmount === 'string' ? group.maxAmount : undefined,
      profit: text(group.profit, '0'),
      loss: text(group.loss, '0'),
      net: text(group.net, '0'),
      version: text(group.version, '0')
    }
  }
}

export async function updateNotify(context: SettingsContext, values: Partial<NotifySettings>, signal?: AbortSignal): Promise<NotifySettings> {
  const data = await request<Record<string, unknown>>('/app/hbjl/settings/update', { ...common(context), type: 'notify', ...values }, signal)
  return {
    claim: flag(data.claim), autoClaim: flag(data.autoClaim), rebate: flag(data.rebate),
    groupFee: flag(data.groupFee), refund: flag(data.refund)
  }
}

export async function updateAuto(context: SettingsContext, values: { enabled: 1; delayMs?: ClaimDelay; minAmount?: string; maxAmount?: string; profit: string; loss: string; version: string } | { enabled: 0 }, signal?: AbortSignal): Promise<Record<string, unknown>> {
  if (values.enabled && 'delayMs' in values && !isDelay(values.delayMs)) throw new SettingsApiError('请选择有效的抢包时机', 400)
  return request('/app/hbjl/settings/update', { ...common(context), type: 'auto', ...values }, signal)
}

export async function stopAllAuto(context: SettingsContext, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return request('/app/hbjl/settings/update', { ...common(context), type: 'stopAll' }, signal)
}

export async function updateGroupSync(context: SettingsContext, sync: 0 | 1, signal?: AbortSignal): Promise<{ sync: number }> {
  const data = await request<Record<string, unknown>>('/app/hbjl/settings/group', { ...common(context), sync }, signal)
  return { sync: flag(data.sync, sync) }
}

/** 只提交群金额设置，不携带同步开关或客户端声明的权限。 */
export async function updateVisibility(context: SettingsContext, claimVisibility: ClaimVisibility): Promise<ClaimVisibility> {
  const result = await request<Record<string, unknown>>('/app/hbjl/settings/group', { ...common(context), claimVisibility })
  if (result.claimVisibility !== claimVisibility) throw new SettingsApiError('设置未确认，请刷新后重试', 400)
  return claimVisibility
}

export async function exportGroupRecords(
  payload: { groupId: string; initData: string; startDate: string; endDate: string },
  signal: AbortSignal
): Promise<{ file: Blob; extension: 'xls' | 'xlsx' }> {
  let response: Response
  try {
    response = await apiFetch(`${apiBaseUrl}/app/hbjl/group/export`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal
    })
  } catch (cause) {
    if (signal.aborted) throw cause
    if (cause instanceof ApiResponseError && cause.status === 403) throw new SettingsApiError('当前没有导出权限', 403)
    throw new SettingsApiError('导出请求失败，请稍后重试', 0)
  }
  if (response.status === 403) throw new SettingsApiError('当前没有导出权限', 403)
  if (!response.ok) throw new SettingsApiError(`导出失败（${response.status}），请稍后重试`, response.status)

  const blob = await response.blob()
  if (blob.size >= 4) {
    const signature = new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0)
    if (signature === 0x504b0304) {
      return { file: blob.slice(0, blob.size, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), extension: 'xlsx' }
    }
    if (signature === 0xd0cf11e0) {
      return { file: blob.slice(0, blob.size, 'application/vnd.ms-excel'), extension: 'xls' }
    }
  }
  throw new SettingsApiError('导出接口未返回 Excel 文件，请稍后重试', response.status)
}
