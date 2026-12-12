// The two kinds of alarm, told apart by shape: a tone, which rings until it is answered, is the
// ringing bell (Heroicons' BellAlert, waves either side; owner 2026-12-11: back to it); a chime,
// which sounds once, is a smaller bell with a music note over its shoulder. Hollow (outline) for
// history. Used wherever an alarm's sound shows: bells on the timeline, the sound pickers, the
// Alarms tab and the ringing card.
import type { SVGProps } from 'react'
import { BellAlertIcon as BellAlertOutline, BellIcon as BellOutline } from '@heroicons/react/24/outline'
import { BellAlertIcon as BellAlertSolid, BellIcon as BellSolid } from '@heroicons/react/24/solid'
import type { AlarmSound } from '../../domain/sounds.ts'
import { isChime, soundOf } from '../../domain/sounds.ts'
import { useSettings } from '../../store/settings.ts'

type IconProps = SVGProps<SVGSVGElement> & { hollow?: boolean }

/** A tone (rings until answered): the ringing bell. */
export function ToneBellIcon({ hollow = false, ...props }: IconProps) {
  const Bell = hollow ? BellAlertOutline : BellAlertSolid
  return <Bell aria-hidden {...props} />
}

/** A chime (sounds once): a bell, a little smaller and to the left, with an eighth note above its right shoulder. */
export function ChimeBellIcon({ hollow = false, ...props }: IconProps) {
  const Bell = hollow ? BellOutline : BellSolid
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden {...props}>
      <Bell x={-1} y={3.5} width={19.5} height={19.5} />
      {/* The note: a head, its stem and a flag. Hollow keeps the head open like the bell. */}
      <g stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
        <ellipse cx={18} cy={9.6} rx={2.2} ry={1.7} transform="rotate(-20 18 9.6)" fill={hollow ? 'none' : 'currentColor'} />
        <path d="M20.1 9.1 V1.6 Q21.8 2.8 23.2 4.8" />
      </g>
    </svg>
  )
}

/** Another alarm (a bell's tools; owner 2026-12-12): a bell, a little smaller and to the left, with a plus over its right shoulder. */
export function BellPlusIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden {...props}>
      <BellOutline x={-1} y={3.5} width={19.5} height={19.5} />
      <path d="M18.5 1.5 V9.5 M14.5 5.5 H22.5" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
    </svg>
  )
}

/** A sound's icon: the ringing bell for a tone, the bell with a note for a chime. */
export function SoundIcon({ sound, hollow, className = 'sound-icon' }: { sound: AlarmSound; hollow?: boolean; className?: string }) {
  const Icon = isChime(sound) ? ChimeBellIcon : ToneBellIcon
  return <Icon hollow={hollow} className={className} />
}

/** Alarms' bell: the ringing bell if any of them rings until answered, else the chime's. */
export function AlarmBellIcon({ alarms, past = false, className, label }: { alarms: readonly { sound?: AlarmSound }[]; past?: boolean; className?: string; label?: string }) {
  const fallback = useSettings(s => s.alarmRings.sound)
  const rings = alarms.some(a => !isChime(soundOf(a, fallback)))
  const Icon = rings ? ToneBellIcon : ChimeBellIcon
  return label ? <Icon hollow={past} className={className} role="img" aria-hidden={false} aria-label={label} /> : <Icon hollow={past} className={className} />
}
