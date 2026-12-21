// Where the Agenda sits, drawn as the screen with its panel filled in: under the timeline, or
// on the left (pinned or sliding out, it is on the left either way).
import type { SVGProps } from 'react'

function Frame({ panel, ...props }: SVGProps<SVGSVGElement> & { panel: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" {...props}>
      <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
      <path d={panel} fill="currentColor" stroke="none" />
    </svg>
  )
}

export function PanelBottomIcon(props: SVGProps<SVGSVGElement>) {
  return <Frame panel="M3.8 13.5h16.4v3.5a1.7 1.7 0 0 1-1.7 1.7h-13a1.7 1.7 0 0 1-1.7-1.7z" {...props} />
}

export function PanelLeftIcon(props: SVGProps<SVGSVGElement>) {
  return <Frame panel="M10 5.3v13.4H5.5a1.7 1.7 0 0 1-1.7-1.7V7a1.7 1.7 0 0 1 1.7-1.7z" {...props} />
}
