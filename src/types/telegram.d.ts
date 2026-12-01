interface TelegramWebApp {
  initData: string
  initDataUnsafe?: {
    start_param?: string
  }
  platform: string
  close: () => void
}

interface Window {
  Telegram?: {
    WebApp?: TelegramWebApp
  }
}
