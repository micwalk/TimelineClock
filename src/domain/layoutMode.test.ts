import { describe, expect, it } from 'vitest'
import { agendaDocks, resolveAgendaPlacement, resolveOrientation, sanitizeAgendaSetting, shapeClass } from './layoutMode.ts'

const limits = { sideDockMinWidthPx: 900, bottomDockMinHeightPx: 600 }

describe('shapeClass', () => {
  it('compares width and height when there is no previous class', () => {
    expect(shapeClass(400, 800, null, 0.1)).toBe('portrait')
    expect(shapeClass(800, 800, null, 0.1)).toBe('landscape')
    expect(shapeClass(800, 400, null, 0.1)).toBe('landscape')
  })

  it('keeps the previous class until one side is 10% longer', () => {
    expect(shapeClass(1050, 1000, 'portrait', 0.1)).toBe('portrait')
    expect(shapeClass(1100, 1000, 'portrait', 0.1)).toBe('landscape')
    expect(shapeClass(1000, 1050, 'landscape', 0.1)).toBe('landscape')
    expect(shapeClass(1000, 1100, 'landscape', 0.1)).toBe('portrait')
  })

  it('uses the given hysteresis', () => {
    expect(shapeClass(1100, 1000, 'portrait', 0.2)).toBe('portrait')
    expect(shapeClass(1001, 1000, 'portrait', 0)).toBe('landscape')
  })
})

describe('resolveOrientation', () => {
  it('Auto runs time along the longer side', () => {
    expect(resolveOrientation('auto', null, 'portrait')).toBe('vertical')
    expect(resolveOrientation('auto', null, 'landscape')).toBe('horizontal')
  })

  it('a manual setting ignores the shape', () => {
    expect(resolveOrientation('vertical', null, 'landscape')).toBe('vertical')
    expect(resolveOrientation('horizontal', null, 'portrait')).toBe('horizontal')
  })

  it('the rotate override wins while the shape is unchanged, whatever the setting', () => {
    expect(resolveOrientation('auto', { orientation: 'horizontal', shape: 'portrait' }, 'portrait')).toBe('horizontal')
    expect(resolveOrientation('horizontal', { orientation: 'vertical', shape: 'landscape' }, 'landscape')).toBe('vertical')
  })

  it('the override lapses once the shape changes', () => {
    expect(resolveOrientation('auto', { orientation: 'horizontal', shape: 'portrait' }, 'landscape')).toBe('horizontal')
    expect(resolveOrientation('auto', { orientation: 'vertical', shape: 'landscape' }, 'portrait')).toBe('vertical')
    expect(resolveOrientation('auto', { orientation: 'vertical', shape: 'portrait' }, 'landscape')).toBe('horizontal')
    expect(resolveOrientation('horizontal', { orientation: 'vertical', shape: 'landscape' }, 'portrait')).toBe('horizontal')
  })
})

describe('resolveAgendaPlacement', () => {
  it('horizontal docks at the bottom when tall enough', () => {
    expect(resolveAgendaPlacement('horizontal', 'auto', null, 'landscape', 1400, 900, limits)).toBe('bottom')
    expect(resolveAgendaPlacement('horizontal', 'auto', null, 'landscape', 800, 600, limits)).toBe('bottom')
    expect(resolveAgendaPlacement('horizontal', 'auto', null, 'landscape', 1400, 599, limits)).toBe('drawer')
  })

  it('a phone in landscape gets the drawer', () => {
    expect(resolveAgendaPlacement('horizontal', 'auto', null, 'landscape', 844, 390, limits)).toBe('drawer')
  })

  it('vertical docks at the side when wide enough, else the drawer', () => {
    expect(resolveAgendaPlacement('vertical', 'auto', null, 'portrait', 900, 1200, limits)).toBe('side')
    expect(resolveAgendaPlacement('vertical', 'auto', null, 'portrait', 899, 1200, limits)).toBe('drawer')
    expect(resolveAgendaPlacement('vertical', 'auto', null, 'portrait', 390, 844, limits)).toBe('drawer')
  })

  it('the drawer setting or override forces the drawer', () => {
    expect(resolveAgendaPlacement('horizontal', 'drawer', null, 'landscape', 1400, 900, limits)).toBe('drawer')
    expect(resolveAgendaPlacement('horizontal', 'auto', { placement: 'drawer', shape: 'landscape' }, 'landscape', 1400, 900, limits)).toBe('drawer')
  })

  it('an override beats the setting and lapses on a shape change', () => {
    expect(resolveAgendaPlacement('vertical', 'drawer', { placement: 'side', shape: 'portrait' }, 'portrait', 1000, 844, limits)).toBe('side')
    expect(resolveAgendaPlacement('horizontal', 'auto', { placement: 'drawer', shape: 'portrait' }, 'landscape', 1400, 900, limits)).toBe('bottom')
  })

  it('a dock picked without room falls back to the other dock, else the drawer', () => {
    expect(resolveAgendaPlacement('vertical', 'side', null, 'portrait', 390, 844, limits)).toBe('drawer')
    expect(resolveAgendaPlacement('vertical', 'side', null, 'portrait', 1000, 844, limits)).toBe('side')
    // Vertical has no bottom dock: pinned, it goes to the side.
    expect(resolveAgendaPlacement('vertical', 'bottom', null, 'portrait', 1000, 844, limits)).toBe('side')
    // Horizontal side too narrow: the bottom.
    expect(resolveAgendaPlacement('horizontal', 'side', null, 'landscape', 800, 700, limits)).toBe('bottom')
    // Horizontal bottom too short: the side (a phone in landscape can pin it).
    expect(resolveAgendaPlacement('horizontal', 'bottom', null, 'landscape', 1000, 412, limits)).toBe('side')
    expect(resolveAgendaPlacement('horizontal', 'bottom', null, 'landscape', 844, 390, limits)).toBe('drawer')
  })

  it('horizontal can pin the Agenda at the side', () => {
    expect(resolveAgendaPlacement('horizontal', 'side', null, 'landscape', 1400, 900, limits)).toBe('side')
    expect(resolveAgendaPlacement('horizontal', 'auto', { placement: 'side', shape: 'landscape' }, 'landscape', 1400, 900, limits)).toBe('side')
  })

  it('Auto keeps the layout\'s own dock (no side dock in a short horizontal window)', () => {
    expect(resolveAgendaPlacement('horizontal', 'auto', null, 'landscape', 1400, 500, limits)).toBe('drawer')
  })
})

describe('agendaDocks', () => {
  it('lists the docks with room, the layout\'s own first', () => {
    expect(agendaDocks('horizontal', 1400, 900, limits)).toEqual(['bottom', 'side'])
    expect(agendaDocks('horizontal', 800, 900, limits)).toEqual(['bottom'])
    expect(agendaDocks('horizontal', 1400, 500, limits)).toEqual(['side'])
    expect(agendaDocks('vertical', 1400, 900, limits)).toEqual(['side'])
    expect(agendaDocks('vertical', 390, 844, limits)).toEqual([])
  })
})

describe('sanitizeAgendaSetting', () => {
  it('keeps known values; the old "docked" reads as Auto', () => {
    expect(sanitizeAgendaSetting('side')).toBe('side')
    expect(sanitizeAgendaSetting('bottom')).toBe('bottom')
    expect(sanitizeAgendaSetting('drawer')).toBe('drawer')
    expect(sanitizeAgendaSetting('docked')).toBe('auto')
    expect(sanitizeAgendaSetting(undefined)).toBe('auto')
  })
})
