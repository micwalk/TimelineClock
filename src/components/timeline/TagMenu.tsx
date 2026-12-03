// The tools menu that opens from a live tag. Choosing an item closes the menu.
import type { ComponentType, SVGProps } from 'react'

export interface TagMenuItem {
  label: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  onSelect: () => void
}

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()

/** `icons`: a row of icon buttons (their labels as names and tooltips), for a menu of two or three. */
export function TagMenu({ label, items, onClose, icons }: { label: string; items: TagMenuItem[]; onClose: () => void; icons?: boolean }) {
  if (icons) {
    return (
      <div className="menu tl-tag__menu tl-tag__menu--icons glow-box" role="menu" aria-label={label} data-no-pan onPointerDown={stop} onClick={stop} onDoubleClick={stop}>
        {items.map((item, index) => (
          <button key={`${index}:${item.label}`} type="button" role="menuitem" aria-label={item.label} title={item.label}
            className="tl-tag__menu-icon-btn glow-box" onClick={() => { onClose(); item.onSelect() }}>
            <item.icon aria-hidden />
          </button>
        ))}
      </div>
    )
  }
  return (
    <div className="menu tl-tag__menu glow-box" role="menu" aria-label={label} data-no-pan onPointerDown={stop} onClick={stop} onDoubleClick={stop}>
      {items.map((item, index) => (
        <button
          key={`${index}:${item.label}`}
          type="button"
          role="menuitem"
          className="menu__item tl-tag__menu-item"
          onClick={() => { onClose(); item.onSelect() }}
        >
          <item.icon aria-hidden className="tl-tag__menu-icon" />
          {item.label}
        </button>
      ))}
    </div>
  )
}
