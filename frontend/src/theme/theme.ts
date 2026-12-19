import { useEffect, useState } from 'react'

/** The site colour themes; their colours live in themes.css. index.html applies the saved one before the first paint. */
export const themes = [
  { value: 'gold', label: 'Gold & blue' },
  { value: 'ice', label: 'Ice blue' },
  { value: 'sunset', label: 'Sunset' },
  { value: 'nebula', label: 'Nebula' },
  { value: 'graphite', label: 'Graphite' },
  { value: 'porcelain', label: 'Porcelain' },
] as const
export type Theme = (typeof themes)[number]['value']

const storageKey = 'sat-orbit.theme'
const changeEvent = 'sat-orbit-theme'

function isTheme(value: unknown): value is Theme {
  return themes.some((theme) => theme.value === value)
}

export function currentTheme(): Theme {
  const value = document.documentElement.dataset.theme
  return isTheme(value) ? value : 'gold'
}

export function setTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(storageKey, theme)
  } catch {
    // The theme still applies for this visit.
  }
  const background = getComputedStyle(document.documentElement).getPropertyValue('--ink-070b12').trim()
  if (background) document.querySelector('meta[name=theme-color]')?.setAttribute('content', background)
  window.dispatchEvent(new Event(changeEvent))
}

/** The highlight colour for the selected object in the 3D scenes. */
export function sceneSelectedColor() {
  return getComputedStyle(document.documentElement).getPropertyValue('--scene-selected').trim() || '#e6c37c'
}

export function useTheme() {
  const [theme, setState] = useState(currentTheme)
  useEffect(() => {
    const update = () => setState(currentTheme())
    window.addEventListener(changeEvent, update)
    return () => window.removeEventListener(changeEvent, update)
  }, [])
  return [theme, setTheme] as const
}
