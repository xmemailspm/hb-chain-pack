/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GLOBAL_API_URL: string
  readonly VITE_API_ENCRYPT: string
  readonly VITE_API_PUBLIC_KEY: string
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<{}, {}, any>
  export default component
}
