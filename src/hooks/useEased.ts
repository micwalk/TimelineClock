// A chart's scale eased to its new value as other periods scroll in, rather than jumping (the
// Habits tab's charts). Off with reduced motion.
import { useEffect, useRef, useState } from 'react'
import { reducedMotion } from '../engine/viewportEngine.ts'

export function useEased(target: number): number {
  const [value, setValue] = useState(target)
  const shown = useRef(target)
  useEffect(() => {
    const from = shown.current
    if (from === target) return
    if (reducedMotion()) { shown.current = target; setValue(target); return }
    const t0 = performance.now()
    let raf = requestAnimationFrame(function tick(t) {
      const k = Math.min(1, (t - t0) / 250)
      shown.current = from + (target - from) * (1 - (1 - k) ** 3)
      setValue(shown.current)
      if (k < 1) raf = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(raf)
  }, [target])
  return value
}
