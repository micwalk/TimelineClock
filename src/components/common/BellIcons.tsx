// The two kinds of alarm, told apart by shape (owner 2026-12-10): a tone, which rings until it is
// answered, is a bell shaking (tilted, with motion arcs either side); a chime, which sounds once,
// is a plain bell standing still. The same bell, so both read as alarms; the shake says which one
// insists. Hollow (outline) for history. Used wherever an alarm's sound shows: bells on the
// timeline, the sound pickers, the Alarms tab and the ringing card.
import type { SVGProps } from 'react'
import { BellIcon as BellOutline } from '@heroicons/react/24/outline'
import { BellIcon as BellSolid } from '@heroicons/react/24/solid'
import type { AlarmSound } from '../../domain/sounds.ts'
import { isChime, soundOf } from '../../domain/sounds.ts'
import { useSettings } from '../../store/settings.ts'

type IconProps = SVGProps<SVGSVGElement> & { hollow?: boolean }

/** A tone (rings until answered): the bell tilted mid-swing, motion arcs either side. */
export function ToneBellIcon({ hollow = false, ...props }: IconProps) {
  const Bell = hollow ? BellOutline : BellSolid
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden {...props}>
      {/* Tilted about its middle, so it stays between the arcs. */}
      <g transform="rotate(-15 12 11.5)">
        <Bell x={5} y={4.5} width={14} height={14} />
      </g>
      <path d="M3.7 4.4 Q1.5 7.6 2.2 11.2" />
      <path d="M20.3 4.4 Q22.5 7.6 21.8 11.2" />
    </svg>
  )
}

/** A chime (sounds once): the plain bell, still. */
export function ChimeBellIcon({ hollow = false, ...props }: IconProps) {
  const Bell = hollow ? BellOutline : BellSolid
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden {...props}>
      <Bell x={5} y={4.5} width={14} height={14} />
    </svg>
  )
}

/** A sound's icon: the shaking bell for a tone, the plain one for a chime. */
export function SoundIcon({ sound, hollow, className = 'sound-icon' }: { sound: AlarmSound; hollow?: boolean; className?: string }) {
  const Icon = isChime(sound) ? ChimeBellIcon : ToneBellIcon
  return <Icon hollow={hollow} className={className} />
}

/** Alarms' bell: the shaking bell if any of them rings until answered, else the plain one (chimes). */
export function AlarmBellIcon({ alarms, past = false, className, label }: { alarms: readonly { sound?: AlarmSound }[]; past?: boolean; className?: string; label?: string }) {
  const fallback = useSettings(s => s.alarmRings.sound)
  const rings = alarms.some(a => !isChime(soundOf(a, fallback)))
  const Icon = rings ? ToneBellIcon : ChimeBellIcon
  return label ? <Icon hollow={past} className={className} role="img" aria-hidden={false} aria-label={label} /> : <Icon hollow={past} className={className} />
}
