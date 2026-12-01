interface TelegramWebApp {
  initData: string
  initDataUnsafe?: {
    start_param?: string
  }
  platform: string
  close: () => void
  enableVerticalSwipes?: () => void
}

interface Window {
  Telegram?: {
    WebApp?: TelegramWebApp
  }
}
