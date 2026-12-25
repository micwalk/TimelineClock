// Repeating blocks on the timeline (docs/prd_week.md; domain/repeatBlocks): "Work", Mon–Fri 9–5. Each
// day is a ribbon along the axis, on the chips' side, under every chip, with its emoji and name along
// it while there is room. A day taken off is an empty, dashed one. A tap opens its menu: take the
// day off or put it back, end the repeat there, or edit it in Settings › Work week.
import { memo, useMemo, useRef } from 'react'
import { useFrameListener, useFrameValue } from '../../engine/hooks.ts'
import type { Frame } from '../../engine/viewportEngine.ts'
import type { RepeatBlock } from '../../domain/repeatBlocks.ts'
import { blockOn, blocksBetween } from '../../domain/repeatBlocks.ts'
import { DAY } from '../../domain/time.ts'
import { formatClockCompact, formatDuration, formatShortDate } from '../../domain/format.ts'
import { BLOCK_UI } from '../../config/labels.ts'
import { useEntities } from '../../store/entities.ts'
import { ui, useUi } from '../../store/ui.ts'
import * as act from '../../store/actions.ts'
import { useKeepOnScreen } from '../../hooks/useKeepOnScreen.ts'
import { usePopoverDismiss } from '../../hooks/usePopoverDismiss.ts'
import { useShownBlockSeries } from './skyRuns.ts'

/** Days narrower than this have no ribbons (the sky's flat colours say it). */
const MIN_DAY_PX = 14
/** A ribbon needs this much length for its emoji, and this much for its name too. */
const EMOJI_PX = 18
const NAME_PX = 56

/** The days worth having ribbons for, in steps of about a quarter screen, so a pan re-renders only now and then. "" when too far out. */
function daysShown(f: Frame): string {
  if (f.pxPerMs * DAY < MIN_DAY_PX) return ''
  const step = 2 ** Math.max(0, Math.ceil(Math.log2((f.end - f.start) / DAY / 4)))
  return `${(Math.floor(f.start / DAY / step) - 1) * step}:${(Math.ceil(f.end / DAY / step) + 1) * step}`
}

export function RepeatBlocks() {
  const series = useShownBlockSeries()
  const tags = useEntities(s => s.tags)
  const days = useFrameValue(daysShown)
  const open = useUi(s => s.blockOpen)
  const blocks = useMemo(() => {
    if (!days || series.length === 0) return []
    const [from, to] = days.split(':').map(Number)
    return blocksBetween(series, from * DAY, to * DAY)
  }, [series, days])
  const colors = useMemo(() => new Map((tags ?? []).map(t => [t.id, t.sky])), [tags])
  return <>{blocks.map(b => <Ribbon key={b.key} block={b} color={b.tag ? colors.get(b.tag) : undefined} open={open === b.key} />)}</>
}

const Ribbon = memo(function Ribbon({ block, color, open }: { block: RepeatBlock; color?: string; open: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const last = useRef({ at: NaN, len: NaN, orientation: '' })
  useFrameListener(f => {
    const el = ref.current
    if (!el) return
    // Cut to a little past the screen, so its name stays in view on a long one.
    const a = Math.max(-8, Math.min(f.mainSize + 8, f.pos(block.start)))
    const b = Math.max(-8, Math.min(f.mainSize + 8, f.pos(block.end)))
    const at = Math.min(a, b)
    const len = Math.abs(b - a)
    const l = last.current
    if (l.orientation !== f.orientation) { el.style.width = ''; el.style.height = ''; l.len = NaN; l.at = NaN }
    if (Math.abs(l.len - len) > 0.05 || Number.isNaN(l.len)) {
      el.style[f.orientation === 'horizontal' ? 'width' : 'height'] = `${len}px`
      const room = len >= NAME_PX ? 'name' : len >= EMOJI_PX ? 'emoji' : 'none'
      if (el.dataset.room !== room) el.dataset.room = room
      el.style.display = len > 0 ? '' : 'none'
      l.len = len
    }
    if (l.at !== at) { el.style.transform = f.orientation === 'horizontal' ? `translate3d(${at}px,0,0)` : `translate3d(0,${at}px,0)`; l.at = at }
    l.orientation = f.orientation
  })
  const name = block.label || BLOCK_UI.unnamed
  return (
    <button ref={ref} type="button" className={`tl-block${block.off ? ' is-off' : ''}${open ? ' is-open' : ''}`} data-room="none"
      style={color ? { '--block-c': color } as React.CSSProperties : undefined}
      aria-label={`${name}${block.off ? ` ${BLOCK_UI.isOff}` : ''}, ${blockWhen(block)}`} aria-haspopup="menu" aria-expanded={open}
      onClick={() => ui.openBlock(open ? null : block.key)}>
      <span className="tl-block__text" aria-hidden>
        {block.tag && <span className="tl-block__tag">{block.tag}</span>}
        <span className="tl-block__name">{name}{block.off ? ` ${BLOCK_UI.isOff}` : ''}</span>
      </span>
    </button>
  )
})

/** "Fri, Dec 25 · 9:00a – 5:00p". */
const blockWhen = (b: RepeatBlock) => `${formatShortDate(b.start)} · ${formatClockCompact(b.start, false)} – ${formatClockCompact(b.end, false)}`

/** The tapped block's menu, over everything else on the timeline. */
export function BlockMenu() {
  const key = useUi(s => s.blockOpen)
  const series = useShownBlockSeries()
  const cut = key?.lastIndexOf('@') ?? -1
  const mine = key ? series.find(s => s.id === key.slice(0, cut)) : undefined
  const block = key && mine ? blockOn(mine, key.slice(cut + 1)) : null
  return block ? <OpenMenu key={block.key} block={block} /> : null
}

function OpenMenu({ block }: { block: RepeatBlock }) {
  const anchor = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const close = () => ui.openBlock(null)
  usePopoverDismiss(menu, close)
  // Beside the middle of what shows of it.
  useFrameListener(f => {
    const el = anchor.current
    if (!el) return
    const clamp = (t: number) => Math.max(0, Math.min(f.mainSize, f.pos(t)))
    const at = (clamp(block.start) + clamp(block.end)) / 2
    el.style.transform = f.orientation === 'horizontal' ? `translate3d(${at}px,0,0)` : `translate3d(0,${at}px,0)`
  })
  useKeepOnScreen(menu, true)
  const item = (label: string, run: () => void, danger = false) => (
    <button type="button" role="menuitem" className={`menu__item${danger ? ' is-danger' : ''}`} onClick={() => { close(); run() }}>{label}</button>
  )
  return (
    <div ref={anchor} className="tl-block-menu" data-no-pan>
      <div ref={menu} className="menu popover popover--chip glow-box" role="menu" aria-label={block.label || BLOCK_UI.unnamed}>
        <div className="tl-block-menu__head">
          <b>{block.tag} {block.label || BLOCK_UI.unnamed}{block.off ? ` ${BLOCK_UI.isOff}` : ''}</b>
          <span>{blockWhen(block)} · {formatDuration(block.end - block.start, { exact: true })}</span>
        </div>
        {item(block.off ? BLOCK_UI.putBackDay : BLOCK_UI.dayOff, () => act.setBlockOff(block.seriesId, block.date, !block.off))}
        {item(BLOCK_UI.edit, () => ui.openSettings('work'))}
        {item(BLOCK_UI.thisAndLater, () => act.endBlocksFrom(block.seriesId, block.date), true)}
      </div>
    </div>
  )
}
