// A (?) that folds away a longer explanation (owner 2026-12-03: Settings' long notes): it shows on
// hover, or on a tap (and goes on a tap anywhere else), so the settings themselves stay short.
import { useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss.ts'

export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  usePopoverDismiss(ref, () => setOpen(false), open)
  return (
    <span ref={ref} className={`info-tip${open ? ' is-open' : ''}`}>
      <button type="button" className="info-tip__btn" aria-label={label} aria-expanded={open} onClick={() => setOpen(o => !o)}>?</button>
      <span className="info-tip__text glow-box" role="note">{children}</span>
    </span>
  )
}
