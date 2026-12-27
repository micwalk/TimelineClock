// Which answers given outside the page (Done, Snooze, Dismiss on a notification or a widget) it has
// taken in, by the key the Android app gave each (Handed.java). Kept in the same storage as the todos
// and alarms they changed, so both reach the disk together: killed before that, the page comes back with
// neither, says so (`handledKeys`), and the app hands them over again. Never the same one twice.
import { loadJson, saveJson } from '../../store/storage.ts'

const KEY = 'timeline.outside.v1'
/** More than the app keeps (Handed.MOST, for each of its two lists). */
const MOST = 500

const read = (): string[] => {
  const raw = loadJson<unknown>(KEY, [])
  return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string') : []
}

let keys = read()

export const handledKeys = (): string[] => keys

/** Whether an answer is new here, noting that it is taken in now. One with no key (an older app) always is. */
export function takeIn(key: string | undefined): boolean {
  if (!key) return true
  if (keys.includes(key)) return false
  keys = [...keys, key].slice(-MOST)
  saveJson(KEY, keys)
  return true
}

/** As it is after the page starts again (tests). */
export const reloadHandled = () => { keys = read() }
