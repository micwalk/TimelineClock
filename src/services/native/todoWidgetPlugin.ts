// The Android app's todo widgets (android/.../TodoWidgetPlugin.java; docs/prd_todo_import_widgets.md).
import { registerPlugin } from '@capacitor/core'

export interface TodoWidgetPlugin {
  /** The todos for the widgets (domain/todoWidget WidgetSnapshot, as JSON); they redraw. */
  setSnapshot(options: { json: string }): Promise<void>
  /** What the widgets asked for since last asked, and any Done the page was given but lost (`have`: handled.ts; untrusted shape: sanitizeInbox). */
  drain(options: { have: string[] }): Promise<{ inbox: unknown }>
}

export const TodoWidget = registerPlugin<TodoWidgetPlugin>('TodoWidget')
