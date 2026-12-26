import { ChevronDown, ChevronUp, List, Settings2 } from 'lucide-react'
import type { FarTarget } from '../lagrange'
import { deepRowDetail } from '../far/farRowDetail'
import { formatNumber } from '../format'
import type { FarSelection } from '../far/useFarView'
import type { SelectedSatellite } from '../panels/DetailsPanel'
import type { MobileSheet } from './useMobileSheet'
import { surfaceLabel } from '../far/SurfaceIcons'
import { bodyKind, bodyInSentence } from '../far/planetBodies'

/** One line about the selected object for the sheet's peek bar. */
export function sheetSummary(selection: SelectedSatellite, farTarget: FarTarget | null, far: FarSelection) {
  if (far.deepSpacecraft) {
    const km = far.deepSpacecraft.distance_from_earth_km
    return { title: far.deepSpacecraft.name, detail: km != null ? deepRowDetail(km) : 'Deep space' }
  }
  if (far.farSpacecraft) return { title: far.farSpacecraft.name, detail: `Sun–Earth ${far.farSpacecraft.classification}` }
  if (far.surfaceSite) return { title: far.surfaceSite.name, detail: `${far.surfaceSite.crewed ? 'Crewed landing' : surfaceLabel(far.surfaceSite.kind)} on ${bodyInSentence(far.surfaceSite.body)}` }
  if (farTarget?.kind === 'planet') return { title: far.deepViewTitle, detail: bodyKind(farTarget.planet) }
  if (farTarget?.kind === 'preset') return { title: far.deepViewTitle, detail: 'Sun-centred view' }
  if (farTarget) return { title: far.lagrangeViewTitle, detail: farTarget.kind === 'point' && farTarget.point !== 'both' ? 'Lagrange point' : 'Lagrange points' }
  const position = selection.selectedPosition
  return {
    title: selection.selectedName,
    detail: position ? `${formatNumber(position.altitude_km, 1)} km · ${formatNumber(position.velocity_km_s, 2)} km/s` : `NORAD ${selection.selectedId}`,
  }
}

/** The phone sheet's handle bar: drag to resize, switch between the catalogue, the selected object's details and the settings. */
export function MobileSheetBar({ sheet, summary }: { sheet: MobileSheet; summary: { title: string; detail: string } }) {
  const { mobilePanel, setMobilePanel, size, setSize, dragHandlers } = sheet
  return <nav className="mobile-panels sheet-bar" aria-label="Dashboard panels" {...dragHandlers}>
    <span className="sheet-handle" aria-hidden="true"/>
    <div className="sheet-tabs">
      <button type="button" className="sheet-tab sheet-catalogue" aria-controls="satellite-catalogue" aria-expanded={mobilePanel === 'catalogue'}
        onClick={() => setMobilePanel((current) => current === 'catalogue' ? null : 'catalogue')}>
        <List size={16} aria-hidden="true"/> Catalogue
      </button>
      <button type="button" className="sheet-tab sheet-summary" aria-controls="satellite-details" aria-expanded={mobilePanel === 'details'}
        aria-label={`Details for ${summary.title}`}
        onClick={() => setMobilePanel((current) => current === 'details' ? null : 'details')}>
        <span className="live-dot" aria-hidden="true"/>
        <span className="sheet-summary-text"><strong>{summary.title}</strong><small>{summary.detail}</small></span>
      </button>
      <button type="button" className="sheet-tab sheet-settings" aria-label="Settings" title="Settings" aria-controls="satellite-catalogue"
        aria-expanded={mobilePanel === 'settings'}
        onClick={() => setMobilePanel((current) => current === 'settings' ? null : 'settings')}>
        <Settings2 size={17} aria-hidden="true"/>
      </button>
      <button type="button" className="sheet-size" aria-label={size === 'full' ? 'Shrink panel' : 'Expand panel to full screen'}
        title={size === 'full' ? 'Shrink panel' : 'Full screen'}
        onClick={() => {
          if (size === 'full') setSize('half')
          else {
            setMobilePanel((current) => current ?? sheet.panel)
            setSize('full')
          }
        }}>{size === 'full' ? <ChevronDown size={18}/> : <ChevronUp size={18}/>}</button>
    </div>
  </nav>
}
