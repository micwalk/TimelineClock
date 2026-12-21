// The Agenda's pin: keep it open beside or under the timeline. A pushpin, not the map pin
// (that one means "make it a saved instant" on the timeline). Hollow while it slides out,
// filled while pinned.
import type { SVGProps } from 'react'

function Pin({ filled, ...props }: SVGProps<SVGSVGElement> & { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M9 3.5h6" />
      <path d="M10 3.5v6L7 13.5h10l-3-4v-6z" fill={filled ? 'currentColor' : 'none'} />
      <path d="M12 13.5v7" />
    </svg>
  )
}

export function PushPinIcon(props: SVGProps<SVGSVGElement>) {
  return <Pin filled={false} {...props} />
}

export function PushPinSolidIcon(props: SVGProps<SVGSVGElement>) {
  return <Pin filled {...props} />
}
