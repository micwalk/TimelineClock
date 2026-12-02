// A length of time (owner 2026-12-01): everywhere a duration is typed or shown (a span's length,
// a todo's, how long before a bell rings, how far a move goes). The clock is for a time of day,
// the stopwatch for something counting (the Stopwatch button). Two triangles meeting at the
// waist, the lower one holding the sand.
import type { SVGProps } from 'react'

export function HourglassIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4.5 3h11L10 10z" />
      <path d="M4.5 17h11L10 10z" fill="currentColor" fillOpacity={0.35} />
    </svg>
  )
}
