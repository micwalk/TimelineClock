// Settings › Work week (docs/prd_week.md): the repeating blocks (domain/repeatBlocks), each with its
// name, hours, days, emoji and the colour that emoji gives the sky, and the days taken off. One tap
// adds a work week. ⟳ on a saved span makes one too.
import { useState } from 'react'
import { TrashIcon } from '@heroicons/react/20/solid'
import { BLOCK_UI } from '../../config/labels.ts'
import { formatShortDate } from '../../domain/format.ts'
import { daysOff } from '../../domain/repeatBlocks.ts'
import type { SeriesRecord } from '../../domain/series.ts'
import { clockKey, dateKey, isBlockSeries, minutesOfDay, occurrenceTs, seriesEnded, seriesZone } from '../../domain/series.ts'
import { DAY, MINUTE } from '../../domain/time.ts'
import { SKY_COLORS, WORK_COLOR } from '../../domain/workSky.ts'
import { useEntities } from '../../store/entities.ts'
import * as act from '../../store/actions.ts'
import { RepeatPicker } from '../common/RepeatPicker.tsx'
import { TagPickRow } from '../common/TagPicker.tsx'
import { ZoneTimeChoice } from '../common/ZoneTimeChoice.tsx'

export function WorkSettings() {
  const groups = useEntities(s => s.groups)
  const now = Date.now()
  const series = (groups ?? []).filter(g => isBlockSeries(g) && !seriesEnded(g, now)).sort((a, b) => a.time.localeCompare(b.time))
  return (
    <>
      {series.length === 0 && <p className="sky-settings__note">{BLOCK_UI.none}</p>}
      {series.map(s => <BlockEditor key={s.id} s={s} />)}
      {series.length === 0 && (
        <button type="button" className="settings__action settings__action--plain glow-box" onClick={() => act.addWorkWeek()}>{BLOCK_UI.addWork}</button>
      )}
    </>
  )
}

const TIME = /^\d\d:\d\d$/

function BlockEditor({ s }: { s: SeriesRecord }) {
  const [fromToday, setFromToday] = useState(false)
  const [sure, setSure] = useState(false)
  const now = Date.now()
  const today = dateKey(now, seriesZone(s))
  const update = (patch: Parameters<typeof act.updateBlocks>[1]) => act.updateBlocks(s.id, patch, fromToday)
  const length = s.durationMs ?? 0
  // The clock its block ends on (by the wall: 9:00 for 8h is 17:00).
  const end = clockKey(occurrenceTs(s, s.from) + length, seriesZone(s))
  const setHours = (start: string, stop: string) => {
    if (!TIME.test(start) || !TIME.test(stop)) return
    // Ending at or before it starts, it runs past midnight.
    const minutes = minutesOfDay(stop) - minutesOfDay(start)
    update({ time: start, durationMs: minutes > 0 ? minutes * MINUTE : minutes * MINUTE + DAY })
  }
  const off = daysOff(s, today)
  return (
    <div className="work-block">
      <label className="settings__row">
        <span>{BLOCK_UI.name}</span>
        <input className="settings__text" defaultValue={s.label} key={s.label} placeholder={BLOCK_UI.unnamed}
          onBlur={e => { if (e.target.value.trim() !== s.label) act.updateBlocks(s.id, { label: e.target.value.trim() }) }}
          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      </label>
      <div className="settings__row">
        <span>{BLOCK_UI.hours}</span>
        <span className="work-block__hours">
          <input type="time" className="repeat-date glow-box" aria-label="Starts at" value={s.time} onChange={e => setHours(e.target.value, end)} />
          <span aria-hidden>–</span>
          <input type="time" className="repeat-date glow-box" aria-label="Ends at" value={end} onChange={e => setHours(s.time, e.target.value)} />
        </span>
      </div>
      <RepeatPicker value={s.repeat} daysOnly anchor={s.from} from={s.from} time={s.time} zone={s.zone} onChange={r => { if (r) update({ repeat: r }) }} />
      <ZoneTimeChoice value={s.zone} onChange={zone => update({ zone })} />
      <div className="settings__row">
        <span>{BLOCK_UI.applies}</span>
        <span className="repeat-units" role="group" aria-label={BLOCK_UI.applies}>
          {[false, true].map(v => (
            <button key={String(v)} type="button" className={`repeat-unit${fromToday === v ? ' is-on' : ''}`} aria-pressed={fromToday === v} onClick={() => setFromToday(v)}>{v ? BLOCK_UI.appliesToday : BLOCK_UI.appliesAll}</button>
          ))}
        </span>
      </div>
      <label className="settings__row">
        <span>{BLOCK_UI.since}</span>
        <input type="date" className="repeat-date glow-box" value={s.from} onChange={e => { if (e.target.value) act.updateBlocks(s.id, { from: e.target.value }) }} />
      </label>
      <TagPickRow id={`tag-${s.id}`} current={s.tag} onSet={tag => act.setBlockTag(s.id, tag)} />
      <SkyColor tag={s.tag} />
      {off.length > 0 ? (
        <div className="work-block__off">
          <span className="todo-dur-pick__label">{BLOCK_UI.daysOff}</span>
          {off.map(d => (
            <button key={d} type="button" className="repeat-chip glow-box" title={BLOCK_UI.putBackDay} onClick={() => act.setBlockOff(s.id, d, false)}>{formatShortDate(occurrenceTs(s, d))} ↶</button>
          ))}
        </div>
      ) : null}
      <p className="sky-settings__note">{BLOCK_UI.daysOffHint}</p>
      <button type="button" className={`alarm-link alarm-link--danger glow-box${sure ? ' is-armed' : ''}`} onBlur={() => setSure(false)}
        onClick={() => { if (sure) act.deleteBlocks(s.id); else setSure(true) }}>
        <TrashIcon aria-hidden width={14} /> {sure ? BLOCK_UI.deleteSure : BLOCK_UI.delete}
      </button>
    </div>
  )
}

/** The colour an emoji's time gives the sky: none, one of a few, or any. */
function SkyColor({ tag }: { tag?: string }) {
  const sky = useEntities(s => s.tags?.find(t => t.id === tag)?.sky)
  if (!tag) return <p className="sky-settings__note">{BLOCK_UI.colorNeedsTag}</p>
  const other = sky && !SKY_COLORS.some(c => c.hex === sky)
  return (
    <div className="settings__row settings__row--wrap">
      <span>{BLOCK_UI.color}</span>
      <span className="work-block__colors" role="group" aria-label={BLOCK_UI.color}>
        <button type="button" className={`repeat-chip glow-box${sky ? '' : ' is-on'}`} aria-pressed={!sky} onClick={() => act.setTagSky(tag, null)}>{BLOCK_UI.colorNone}</button>
        {SKY_COLORS.map(c => (
          <button key={c.hex} type="button" className={`work-swatch${sky === c.hex ? ' is-on' : ''}`} style={{ background: c.hex }} aria-pressed={sky === c.hex} aria-label={c.name} title={c.name}
            onClick={() => act.setTagSky(tag, c.hex)} />
        ))}
        <label className={`work-swatch work-swatch--other${other ? ' is-on' : ''}`} title={BLOCK_UI.colorOther} style={other ? { background: sky } : undefined}>
          <input type="color" aria-label={BLOCK_UI.colorOther} value={sky ?? WORK_COLOR} onChange={e => act.setTagSky(tag, e.target.value)} />
        </label>
      </span>
    </div>
  )
}
