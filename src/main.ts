import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import './assets/reset.css'
import { disableMobileZoom } from './utils/disableMobileZoom'

disableMobileZoom()
createApp(App).use(router).mount('#app')
