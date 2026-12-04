// Undo and redo (owner 2026-12-03): the traditional curved arrows, an arc over the top ending in
// an open arrowhead at the bottom; redo is undo mirrored.
import type { SVGProps } from 'react'

function CurvedArrow({ flip, ...props }: SVGProps<SVGSVGElement> & { flip?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <g transform={flip ? 'matrix(-1 0 0 1 20 0)' : undefined}>
        <path d="M3.5 6v5.5H9" />
        <path d="M4 11C6.2 7.4 10.4 5.6 14 7.4c2 1 3 3.1 3 5.6" />
      </g>
    </svg>
  )
}

export const UndoIcon = (props: SVGProps<SVGSVGElement>) => <CurvedArrow {...props} />
export const RedoIcon = (props: SVGProps<SVGSVGElement>) => <CurvedArrow flip {...props} />
