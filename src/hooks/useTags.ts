// Hooks for an instant's emoji tag (docs/prd_habits.md §2.1, §3): what its slot shows, a tag's
// name, the recent tags, and whether the quick strip shows over a chip.
import { useMemo } from 'react'
import type { InstantRecord } from '../domain/entities.ts'
import { recentTags, tagShown } from '../domain/habits.ts'
import type { TagRecord } from '../domain/habits.ts'
import { useEntities } from '../store/entities.ts'
import { useUi } from '../store/ui.ts'
import { useSettings } from '../store/settings.ts'
import { sunIcon } from '../domain/sunEvents.ts'

/** What an instant's slot shows: its own tag, or its todo's (hollow) on a plan. */
export function useTagShown(inst: Pick<InstantRecord, 'tag' | 'todo' | 'virtual' | 'seriesId'>): { tag: string; planned: boolean } | null {
  const todoTag = useEntities(s => (inst.todo ? s.todos?.find(t => t.id === inst.todo!.id)?.tag : undefined))
  // A repeating todo's computed one (past what is stored) has no record yet: its series' emoji, hollow, as a plan's.
  const ahead = useEntities(s => (inst.virtual && !inst.todo && inst.seriesId ? s.groups?.find(g => g.id === inst.seriesId) : undefined))
  const plannedTag = ahead?.kind === 'series' && ahead.todo ? ahead.todo.tag : undefined
  return useMemo(() => tagShown(inst, () => todoTag) ?? (plannedTag ? { tag: plannedTag, planned: true } : null), [inst, todoTag, plannedTag])
}

/**
 * The emoji a chip leads with and stands in for it zoomed out: its tag (a habit's, as useTagShown),
 * else a sunrise's or sunset's icon, `fixed`: drawn the same way, but never a habit, never changed.
 */
export function useIconShown(inst: Pick<InstantRecord, 'tag' | 'todo' | 'virtual' | 'seriesId' | 'tsEpochMs' | 'sun'>): { tag: string; planned: boolean; fixed?: true } | null {
  const shown = useTagShown(inst)
  const sun = useMemo(() => sunIcon(inst), [inst])
  return useMemo(() => shown ?? (sun ? { tag: sun, planned: false, fixed: true as const } : null), [shown, sun])
}

/** A tag's name ("Gym"), or undefined while unnamed. */
export function useTagName(tag: string | undefined): string | undefined {
  return useEntities(s => (tag ? s.tags?.find(t => t.id === tag)?.name : undefined))
}

/** The recent tags (the strip's, the picker's Recent): `recentTagCount` of them, or `fewer` than that. */
export function useRecentTags(fewer = 0): TagRecord[] {
  const tags = useEntities(s => s.tags)
  const n = Math.max(1, useSettings(s => s.tunables.recentTagCount ?? 5) - fewer)
  return useMemo(() => recentTags(tags ?? [], n), [tags, n])
}

/**
 * Whether the strip shows over this chip: opened by its slot, or by itself on a new one (a fresh
 * drop: ＋, 🏋️; store/ui `tagStrip`) while it has no name and no tag, until folded away or deselected.
 */
export function useStripOpen(inst: InstantRecord, selected: boolean, tagged: boolean): boolean {
  const strip = useUi(s => (s.tagStrip?.id === inst.id && s.tagStrip.open ? s.tagStrip : null))
  if (!selected || !strip) return false
  return !strip.auto || (!inst.ownName && !tagged && !inst.virtual)
}
