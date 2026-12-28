export type View = 'explore' | 'observe'

// Keep incomplete destinations off the public site until the planner is ready.
export const previewViews = import.meta.env.VITE_OBSERVE_PREVIEW === 'true'

export function readView(): View {
  return previewViews && new URLSearchParams(window.location.search).get('view') === 'observe'
    ? 'observe' : 'explore'
}
