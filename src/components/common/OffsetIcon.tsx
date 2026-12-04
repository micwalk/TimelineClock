// An offset (owner 2026-12-03): a distance from something, before or after it (how far the
// cursor goes from Now, when a bell rings from its instant, how far a move goes). A bar for the
// thing it is from and an arrow away from it, as ↦ (`MARKS.offset` in text). Not the hourglass:
// that is a length, which has no "from".
import type { SVGProps } from 'react'

export function OffsetIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3.5 4.5v11" />
      <path d="M3.5 10h12" strokeDasharray="0.1 3.2" strokeWidth={2.2} />
      <path d="M12 6.5l4 3.5-4 3.5" />
    </svg>
  )
}
