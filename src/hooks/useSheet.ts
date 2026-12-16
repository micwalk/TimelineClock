// A picker that is a sheet on phones (the Alarm picker, the emoji picker): on a narrow screen or
// in the vertical layout it sits at the top of what is visible, clear of the keyboard, over a scrim.
import { useEffect, useState } from 'react'
import { useLayout } from '../store/layout.ts'

/** A narrow screen (or the vertical layout, a phone's): the picker is a sheet. */
export const useSheet = (): boolean => {
  const vertical = useLayout(s => s.orientation === 'vertical')
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640)
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < 640)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return vertical || narrow
}

/** What is visible (the keyboard shrinks it on phones): the sheet sits inside it. */
export function useVisibleArea(active: boolean): { top: number; height: number } | null {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null)
  useEffect(() => {
    if (!active) return
    const vv = window.visualViewport
    const update = () => setArea({ top: vv?.offsetTop ?? 0, height: vv?.height ?? window.innerHeight })
    update()
    vv?.addEventListener('resize', update)
    vv?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      vv?.removeEventListener('resize', update)
      vv?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [active])
  return active ? area : null
}
