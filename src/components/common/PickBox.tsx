// The Instants tab's select mode: a tick box, empty, ticked, or a dash when only some of what it
// stands for is (a day, everything found).
import { CheckIcon } from '@heroicons/react/20/solid'

export type PickState = 'none' | 'some' | 'all'

export const PickMark = ({ state, className = '' }: { state: PickState; className?: string }) => (
  <span className={`pick-box is-${state} ${className}`} aria-hidden>{state === 'all' && <CheckIcon />}</span>
)

export function PickBox({ state, label, onToggle, className }: { state: PickState; label: string; onToggle: () => void; className?: string }) {
  return (
    <button type="button" className="pick-box__btn" role="checkbox" aria-checked={state === 'some' ? 'mixed' : state === 'all'} aria-label={label} title={label} onClick={onToggle}>
      <PickMark state={state} className={className} />
    </button>
  )
}
