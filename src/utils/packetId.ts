import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { getTelegramInitData } from './telegramInitData'

type PacketRoute = Pick<RouteLocationNormalizedLoaded, 'query'>

export type PacketStart = { packId: string; destination: 'records' | 'packet' }
export type SettingsStart = { groupId: string; robotId: string }

function parseStartParam(value: string | null | undefined): PacketStart | undefined {
  const startParam = value?.trim() || ''
  const shared = /^hbjl_f_(\d+)_\d+$/.exec(startParam)
  if (shared) return { packId: shared[1], destination: 'packet' }

  const match = /^hbjl_(records_)?(\d+)$/.exec(startParam)
  return match ? { packId: match[2], destination: match[1] ? 'records' : 'packet' } : undefined
}

function firstString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

export function getPacketStart(route: PacketRoute): PacketStart | undefined {
  const webApp = window.Telegram?.WebApp
  const initData = getTelegramInitData()
  const initStartParam = initData
    ? new URLSearchParams(initData).get('start_param')
    : null
  const url = new URL(window.location.href)
  const hashQuery = url.hash.includes('?')
    ? url.hash.slice(url.hash.indexOf('?') + 1)
    : url.hash.slice(1)
  const hashParams = new URLSearchParams(hashQuery)
  const candidates = [
    firstString(route.query.tgWebAppStartParam),
    firstString(route.query.startapp),
    url.searchParams.get('tgWebAppStartParam'),
    url.searchParams.get('startapp'),
    hashParams.get('tgWebAppStartParam'),
    hashParams.get('startapp'),
    initStartParam,
    webApp?.initDataUnsafe?.start_param
  ]

  for (const candidate of candidates) {
    const start = parseStartParam(candidate)
    if (start) return start
  }
}


export function getSettingsStart(route: PacketRoute): SettingsStart | undefined {
  const webApp = window.Telegram?.WebApp
  const initData = getTelegramInitData()
  const initStartParam = initData ? new URLSearchParams(initData).get('start_param') : null
  const url = new URL(window.location.href)
  const hashQuery = url.hash.includes('?') ? url.hash.slice(url.hash.indexOf('?') + 1) : url.hash.slice(1)
  const candidates = [
    firstString(route.query.tgWebAppStartParam), firstString(route.query.startapp),
    url.searchParams.get('tgWebAppStartParam'), url.searchParams.get('startapp'),
    new URLSearchParams(hashQuery).get('tgWebAppStartParam'), new URLSearchParams(hashQuery).get('startapp'),
    initStartParam, webApp?.initDataUnsafe?.start_param
  ]
  for (const candidate of candidates) {
    const match = /^hbjl_settings_(-?[1-9][0-9]{0,18})_([1-9][0-9]{0,18})$/.exec(candidate?.trim() || '')
    if (match) return { groupId: match[1], robotId: match[2] }
  }
}

export function getPacketId(route: PacketRoute): string | undefined {
  const directId = firstString(route.query.packId)?.trim()
  return directId || getPacketStart(route)?.packId
}

export function getRankGroupId(route: PacketRoute): string | undefined {
  const directId = firstString(route.query.groupId)?.trim()
  return directId || getRankStartGroupId(route)
}

export function getRankStartGroupId(route: PacketRoute): string | undefined {
  return getRankLaunch(route)?.id
}

/** 默认进入全群榜，本群指令通过后缀明确指定本群。 */
export function getRankLaunch(route: PacketRoute) {
  const initStart = new URLSearchParams(getTelegramInitData()).get('start_param')
  const url = new URL(window.location.href)
  const hashQuery = url.hash.includes('?') ? url.hash.slice(url.hash.indexOf('?') + 1) : url.hash.slice(1)
  for (const value of [
    firstString(route.query.tgWebAppStartParam), firstString(route.query.startapp),
    url.searchParams.get('tgWebAppStartParam'), url.searchParams.get('startapp'),
    new URLSearchParams(hashQuery).get('tgWebAppStartParam'),
    new URLSearchParams(hashQuery).get('startapp'),
    initStart, window.Telegram?.WebApp?.initDataUnsafe?.start_param
  ]) {
    const match = /^hbjl_rank_([1-9]\d*)(_bq)?$/.exec(value?.trim() || '')
    if (match) return { id: match[1], local: Boolean(match[2]) }
  }
}
