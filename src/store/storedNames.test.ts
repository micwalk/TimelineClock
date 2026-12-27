// The app holds a record's typed name as `ownName`; localStorage and backup files keep the `label`
// they always had, so data and files from any version open in any other.
import { beforeEach, describe, expect, it } from 'vitest'
import { entities, useEntities } from './entities.ts'
import * as act from './actions.ts'
import { backupText, parseBackup } from '../domain/backup.ts'
import { sanitizeInstants } from '../domain/entities.ts'
import { sanitizeGroups } from '../domain/series.ts'
import { sanitizeTodos } from '../domain/todos.ts'

const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? '[]') as Record<string, unknown>[]

describe('typed names on disk', () => {
  beforeEach(() => {
    localStorage.clear()
    useEntities.setState({ instants: [], spans: [], groups: [], todos: [], tags: [] })
    const id = entities.createInstant(Date.now() + 3_600_000, 'Wake up')
    act.repeatInstant(id, { kind: 'interval', every: 1 })
    act.addTodo('Laundry')
  })

  it('are saved as `label`, never `ownName`, and read back', () => {
    const [instants, groups, todos] = ['timeline.saved.v1', 'timeline.groups.v1', 'timeline.todos.v1'].map(stored)
    for (const [list, name] of [[instants, 'Wake up'], [groups, 'Wake up'], [todos, 'Laundry']] as const) {
      expect(list.length).toBeGreaterThan(0)
      expect(list.every(r => r.label === name && !('ownName' in r))).toBe(true)
    }
    const s = useEntities.getState()
    expect(sanitizeInstants(instants)).toEqual(s.instants)
    expect(sanitizeGroups(groups)).toEqual(s.groups)
    expect(sanitizeTodos(todos)).toEqual(s.todos)
  })

  it('go into a backup file as `label`, and come back from one', () => {
    const text = backupText(act.exportBackup())
    expect(text).not.toContain('ownName')
    expect(text).toContain('"label": "Laundry"')
    const parsed = parseBackup(text)
    const s = useEntities.getState()
    expect(parsed.ok && parsed.backup.data?.instants).toEqual(s.instants)
    expect(parsed.ok && parsed.backup.data?.groups).toEqual(s.groups)
    expect(parsed.ok && parsed.backup.data?.todos).toEqual(s.todos)
  })
})
