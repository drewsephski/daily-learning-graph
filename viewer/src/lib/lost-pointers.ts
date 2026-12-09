import type { Network } from "vis-network/standalone"

/**
 * vis-network only forgets a press when it sees the matching pointerup. If that never arrives (released outside
 * the window, app switch, context menu), the next drag counts as a second finger and zooms instead of panning.
 * Track presses on the graph and send the missing pointerup ourselves.
 */
export function releaseLostPointers(el: HTMLElement, network: Network, signal: AbortSignal) {
  const pressed = new Map<number, PointerEvent>() // pointerId -> its latest event
  const release = (id: number) => {
    const { pointerType, isPrimary, clientX, clientY } = pressed.get(id)!
    pressed.delete(id)
    el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: id, pointerType, isPrimary, clientX, clientY }))
    // vis-network 9.1.9 ignores a press within 50ms of a release, so the next drag would start from the old spot.
    const handler = (network as unknown as { interactionHandler?: { touchTime: number } }).interactionHandler
    if (handler) handler.touchTime = 0
  }
  const releaseAll = () => [...pressed.keys()].forEach(release)
  const opts = { capture: true, signal } // capture on window, so this runs before vis-network's own listeners

  window.addEventListener("pointerdown", (ev) => {
    if (ev.isPrimary) releaseAll() // a new gesture; the second finger of a pinch is never primary
    if (el.contains(ev.target as Node)) pressed.set(ev.pointerId, ev)
  }, opts)
  window.addEventListener("pointermove", (ev) => {
    if (!pressed.has(ev.pointerId)) return
    if (ev.pointerType === "mouse" && ev.buttons === 0) release(ev.pointerId)
    else pressed.set(ev.pointerId, ev)
  }, opts)
  for (const type of ["pointerup", "pointercancel"] as const) window.addEventListener(type, (ev) => pressed.delete(ev.pointerId), opts)
  window.addEventListener("blur", releaseAll, { signal })
}
