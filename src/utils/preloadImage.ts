export async function preloadImage(source: string, timeoutMs = 0): Promise<void> {
  const image = new Image()
  image.src = source
  const loaded = typeof image.decode === 'function'
    ? image.decode().catch(() => {})
    : new Promise<void>(resolve => {
        if (image.complete) resolve()
        else image.onload = image.onerror = () => resolve()
      })
  if (!timeoutMs) return loaded

  let timeout: number | undefined
  try {
    await Promise.race([
      loaded,
      new Promise<void>(resolve => { timeout = window.setTimeout(resolve, timeoutMs) })
    ])
  } finally {
    window.clearTimeout(timeout)
  }
}
