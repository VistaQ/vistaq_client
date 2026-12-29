import { useRef } from "react"

interface FocusHandlers {
  onOpenAutoFocus?: (event: Event) => void
  onCloseAutoFocus?: (event: Event) => void
}

/**
 * Gives focus back to whatever opened an overlay. Radix only does this for overlays
 * opened by their own Trigger; ours are usually opened from state.
 */
export function useReturnFocus({ onOpenAutoFocus, onCloseAutoFocus }: FocusHandlers) {
  const opener = useRef<Element | null>(null)
  return {
    onOpenAutoFocus: (event: Event) => {
      opener.current = document.activeElement
      onOpenAutoFocus?.(event)
    },
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event)
      const el = opener.current
      if (event.defaultPrevented || !(el instanceof HTMLElement) || !el.isConnected || el === document.body) return
      event.preventDefault()
      el.focus()
    },
  }
}
