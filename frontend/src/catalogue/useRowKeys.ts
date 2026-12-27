import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

const rowsOf = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('.satellite-row')]
const buttonsOf = (row: Element) => [...row.querySelectorAll<HTMLButtonElement>('button')]

/**
 * Makes the long catalogue list a single stop for the Tab key (a row and its star), with the arrow keys, Home and End
 * moving inside it. Rows render with tabIndex -1; this puts the current row in the Tab order without re-rendering them.
 */
export function useRowKeys(listRef: RefObject<HTMLElement>, selectedKey: string) {
  const current = useRef<Element | null>(null)
  const shownSelection = useRef(selectedKey)

  const setCurrent = (list: HTMLElement, row: Element | null) => {
    list.querySelectorAll<HTMLElement>('button[tabindex="0"]').forEach((button) => { button.tabIndex = -1 })
    if (row) buttonsOf(row).forEach((button) => { button.tabIndex = 0 })
    current.current = row
  }

  // Every render may have added, removed or selected rows. The last row used stays current, then the selected one, then the first.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const selected = list.querySelector('.satellite-row.selected')
    if (shownSelection.current !== selectedKey) {
      shownSelection.current = selectedKey
      if (selected) current.current = selected
    }
    const kept = current.current?.isConnected ? current.current : selected ?? list.querySelector('.satellite-row')
    setCurrent(list, kept)
  })

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const focused = (event: FocusEvent) => {
      const row = (event.target as Element).closest('.satellite-row')
      if (row && row !== current.current) setCurrent(list, row)
    }
    const pressed = (event: KeyboardEvent) => {
      const row = (event.target as Element).closest('.satellite-row')
      if (!row || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const column = buttonsOf(row).indexOf(event.target as HTMLButtonElement)
      let next: HTMLElement | undefined
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') next = buttonsOf(row)[event.key === 'ArrowLeft' ? 0 : 1]
      else {
        const rows = rowsOf(list)
        const index = rows.indexOf(row as HTMLElement)
        const target = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 }[event.key]
        if (target === undefined) return
        next = rows[target] && buttonsOf(rows[target])[column]
      }
      event.preventDefault()
      next?.focus()
    }
    list.addEventListener('focusin', focused)
    list.addEventListener('keydown', pressed)
    return () => {
      list.removeEventListener('focusin', focused)
      list.removeEventListener('keydown', pressed)
    }
  }, [listRef])
}
