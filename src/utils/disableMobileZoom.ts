type Tap = { x: number; y: number; at: number }

export function disableMobileZoom() {
  if (!('ontouchstart' in window) && navigator.maxTouchPoints === 0) return

  let touchStart: Tap | null = null
  let lastTap: Tap | null = null
  const prevent = (event: Event) => {
    if (event.cancelable) event.preventDefault()
  }

  document.addEventListener('gesturestart', prevent, { passive: false, capture: true })
  document.addEventListener('gesturechange', prevent, { passive: false, capture: true })
  document.addEventListener('gestureend', prevent, { passive: false, capture: true })
  document.addEventListener('dblclick', prevent, { passive: false, capture: true })

  document.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) {
      touchStart = null
      lastTap = null
      if (event.touches.length > 1) prevent(event)
      return
    }
    const touch = event.touches[0]
    touchStart = { x: touch.clientX, y: touch.clientY, at: performance.now() }
  }, { passive: false, capture: true })

  document.addEventListener('touchmove', event => {
    if (event.touches.length > 1) {
      prevent(event)
      touchStart = null
      lastTap = null
      return
    }
    const touch = event.touches[0]
    if (touchStart && touch && Math.hypot(touch.clientX - touchStart.x, touch.clientY - touchStart.y) > 12) {
      touchStart = null
    }
  }, { passive: false, capture: true })

  document.addEventListener('touchend', event => {
    const touch = event.changedTouches[0]
    const at = performance.now()
    const editable = event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable], [role="textbox"]')
    if (!touchStart || !touch || event.touches.length || at - touchStart.at > 350 || editable) {
      touchStart = null
      lastTap = null
      return
    }
    const tap = { x: touch.clientX, y: touch.clientY, at }
    if (lastTap && at - lastTap.at < 320 && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 28) {
      prevent(event)
      lastTap = null
    } else {
      lastTap = tap
    }
    touchStart = null
  }, { passive: false, capture: true })

  document.addEventListener('touchcancel', () => {
    touchStart = null
    lastTap = null
  }, { capture: true })
}
