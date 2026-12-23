// How a span's lengths of a week or more are counted (SpanRecord.units): Auto (days, then months,
// then years) or Weeks ("12w 3d", however long: a pregnancy, a baby's age). In a long span's eye, and
// in a favorite's (its span to Now) on its lane and its Agenda row.
import { useEntities } from '../../store/entities.ts'
import * as act from '../../store/actions.ts'
import { SPAN_NAMES } from '../../config/labels.ts'

export function UnitsChoice({ spanId }: { spanId: string }) {
  const units = useEntities(s => s.spans.find(x => x.id === spanId)?.units)
  return (
    <div className="span-look" role="radiogroup" aria-label={SPAN_NAMES.countIn}>
      <button type="button" role="radio" aria-checked={!units} title={SPAN_NAMES.countAutoHint} className={`span-look__opt${!units ? ' is-on' : ''}`}
        onClick={() => act.setSpanUnits(spanId, undefined)}>{SPAN_NAMES.countAuto}</button>
      <button type="button" role="radio" aria-checked={units === 'weeks'} title={SPAN_NAMES.countWeeksHint} className={`span-look__opt${units === 'weeks' ? ' is-on' : ''}`}
        onClick={() => act.setSpanUnits(spanId, 'weeks')}>{SPAN_NAMES.countWeeks}</button>
    </div>
  )
}
