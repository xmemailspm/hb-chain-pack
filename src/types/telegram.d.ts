interface TelegramWebApp {
  initData: string
  initDataUnsafe?: {
    start_param?: string
  }
  platform: string
  isActive?: boolean
  ready?: () => void
  onEvent?: (eventType: 'activated' | 'deactivated', callback: () => void) => void
  offEvent?: (eventType: 'activated' | 'deactivated', callback: () => void) => void
  close: () => void
  openTelegramLink?: (url: string) => void
  enableVerticalSwipes?: () => void
}

interface Window {
  Telegram?: {
    WebApp?: TelegramWebApp
  }
}
