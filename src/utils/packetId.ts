import type { RouteLocationNormalizedLoaded } from 'vue-router'

function parseStartParam(value: string | null | undefined): string | undefined {
  const match = /^hbjl_(?:records_)?(\d+)$/.exec(value?.trim() || '')
  return match?.[1]
}

function firstString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

export function getPacketId(route: RouteLocationNormalizedLoaded): string | undefined {
  const directId = firstString(route.query.packId)?.trim()
  if (directId) return directId

  const webApp = window.Telegram?.WebApp
  const initStartParam = webApp?.initData
    ? new URLSearchParams(webApp.initData).get('start_param')
    : null
  const url = new URL(window.location.href)
  const candidates = [
    initStartParam,
    webApp?.initDataUnsafe?.start_param,
    firstString(route.query.tgWebAppStartParam),
    firstString(route.query.startapp),
    url.searchParams.get('tgWebAppStartParam'),
    url.searchParams.get('startapp')
  ]

  for (const candidate of candidates) {
    const id = parseStartParam(candidate)
    if (id) return id
  }
}
