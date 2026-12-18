import { createApp } from 'vue'
import { serverTime } from './api/serverTime'
import App from './App.vue'
import router from './router'
import './assets/reset.css'
import { disableMobileZoom } from './utils/disableMobileZoom'

// 预热不阻塞首屏，校时失败时由下一次加密请求重新获取。
if (import.meta.env.VITE_API_ENCRYPT === 'true') void serverTime().catch(() => undefined)
disableMobileZoom()
createApp(App).use(router).mount('#app')
