// Android's back button (services/native/nativeApp, act.back): what is open on top registers a
// way to close it while it is open (hooks/useBackHandler: popovers, menus, Settings), and back
// closes the newest one first. Plain module, so store/actions can ask it without React.

interface Layer { close: () => void }

const layers: Layer[] = []

/** Adds an open layer; the returned function takes it off again (it closed by itself). */
export function addBackLayer(close: () => void): () => void {
  const layer: Layer = { close }
  layers.push(layer)
  return () => {
    const i = layers.indexOf(layer)
    if (i >= 0) layers.splice(i, 1)
  }
}

/**
 * Closes the newest open layer; false when none is open. It comes off the list as it is closed,
 * so one that fails to close never swallows every later back.
 */
export function closeTopLayer(): boolean {
  const layer = layers.pop()
  if (!layer) return false
  layer.close()
  return true
}

/** Tests only. */
export function clearBackLayers() {
  layers.length = 0
}
