import { serverTime } from './serverTime'

// 只缓存接龙公钥，每次请求独立生成 AES 密钥，绝不在失败后重发明文。
let publicKey: Promise<CryptoKey> | undefined
const utf8 = new TextEncoder()
const base64 = (data: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(data)))
const bytes = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0))

export class ApiResponseError extends Error {
  constructor(readonly status: number) {
    super('响应验证失败')
  }
}

/** 同一请求的双向数据均绑定路径、时间和编号；返回原状态码以复用业务错误处理。 */
export async function apiFetch(url: string, options: RequestInit): Promise<Response> {
  if (import.meta.env.VITE_API_ENCRYPT === 'false') return fetch(url, options)
  const target = new URL(url, location.origin)
  if (options.method !== 'POST' || typeof options.body !== 'string' || target.search) {
    throw new Error('无效的接口请求')
  }
  const subtle = crypto.subtle
  publicKey ??= subtle.importKey('spki', bytes(import.meta.env.VITE_API_PUBLIC_KEY),
    { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])
  const raw = crypto.getRandomValues(new Uint8Array(32))
  const aes = await subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
  const wrapped = base64(await subtle.encrypt('RSA-OAEP', await publicKey, raw))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const id = Array.from(iv, n => n.toString(16).padStart(2, '0')).join('')
  const ts = await serverTime()
  const aad = ['POST', target.pathname, ts, id].join('\n')
  const data = base64(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(aad) },
    aes, utf8.encode(options.body)))
  const response = await fetch(url, { ...options, redirect: 'error', body: JSON.stringify({ ts, id, wrapped, data }) })
  try {
    const reply = await response.json()
    if (typeof reply?.iv !== 'string' || !/^[0-9a-f]{24}$/.test(reply.iv) || reply.iv === id || typeof reply.data !== 'string') {
      throw new ApiResponseError(response.status)
    }
    const plain = await subtle.decrypt({
      name: 'AES-GCM',
      iv: Uint8Array.from(reply.iv.match(/../g) as string[], hex => parseInt(hex, 16)),
      additionalData: utf8.encode(aad + '\n' + response.status)
    }, aes, bytes(reply.data))
    return new Response(plain, { status: response.status, headers: { 'Content-Type': 'application/json' } })
  } catch (cause) {
    if (options.signal?.aborted || response.ok) throw cause
    throw new ApiResponseError(response.status)
  }
}
