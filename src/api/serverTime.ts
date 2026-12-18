// 同一页面的并发请求共享校时，避免每笔红包操作都增加一次网络往返。
let syncing: Promise<number> | undefined

/** 使用同源 HTTPS 响应的 Date，按往返中点估算服务端时间，不依赖手机系统时钟。 */
async function calibrate(): Promise<number> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 4000)
  const start = performance.now()
  try {
    const response = await fetch('/index.html?clock=' + crypto.getRandomValues(new Uint32Array(1))[0], {
      method: 'HEAD', cache: 'no-store', redirect: 'error', signal: controller.signal
    })
    const end = performance.now()
    const date = Date.parse(response.headers.get('Date') || '')
    if (!response.ok || !Number.isFinite(date) || Number(response.headers.get('Age')) > 0 || end - start > 4000) {
      throw new Error('服务器校时失败')
    }
    return date - (start + end) / 2
  } finally {
    clearTimeout(timeout)
  }
}

/** 仅在校时成功后生成加密时间戳；失败允许下次重新校时，不自动重发业务请求。 */
export async function serverTime(): Promise<number> {
  syncing ??= calibrate().catch(error => {
    syncing = undefined
    throw error
  })
  const offset = await syncing
  return Math.round(offset + performance.now())
}

// 部分手机休眠时单调时钟暂停，返回前台后按需重新校时。
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) syncing = undefined
})
