// While `active`, Android's back button runs `onBack` before anything opened earlier
// (services/backLayers). Popovers and menus get it through usePopoverDismiss and useAnchoredMenu.
import { useEffect, useRef } from 'react'
import { addBackLayer } from '../services/backLayers.ts'

export function useBackHandler(active: boolean, onBack: () => void) {
  const ref = useRef(onBack)
  ref.current = onBack
  useEffect(() => {
    if (!active) return
    return addBackLayer(() => ref.current())
  }, [active])
}
