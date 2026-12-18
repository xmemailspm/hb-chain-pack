import { fileURLToPath, URL } from 'node:url'
import { createPublicKey } from 'node:crypto'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  // 生产包必须加密；公钥由构建环境提供，不把任何私钥打进客户端。
  const env = loadEnv(mode, process.cwd())
  const enabled = env.VITE_API_ENCRYPT
  if (enabled !== 'true' && (mode !== 'development' || enabled !== 'false')) {
    throw new Error('生产环境必须开启接口加密')
  }
  if (enabled === 'true') {
    const key = createPublicKey({ key: Buffer.from(env.VITE_API_PUBLIC_KEY || '', 'base64'), type: 'spki', format: 'der' })
    if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
      throw new Error('请提供接龙 RSA 公钥')
    }
  }
  return {
    plugins: [vue()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },
    server: {
      port: 4321
    }
  }
})
