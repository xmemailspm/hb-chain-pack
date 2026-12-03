const CONTEXT_WAIT_MS = 1500
const POLL_MS = 50

function validInitData(value: string): boolean {
  if (!value) return false
  const params = new URLSearchParams(value)
  return /^\d+$/.test(params.get('auth_date') || '') && Boolean(params.get('hash'))
}

export function getTelegramInitData(): string {
  const value = window.Telegram?.WebApp?.initData || ''
  return validInitData(value) ? value : ''
}

export async function waitTelegramInitData(): Promise<string> {
  const startedAt = Date.now()
  do {
    const initData = getTelegramInitData()
    if (initData) return initData
    await new Promise(resolve => window.setTimeout(resolve, POLL_MS))
  } while (Date.now() - startedAt < CONTEXT_WAIT_MS)

  throw new Error('Telegram 凭证不可用，请重新打开小程序')
}
