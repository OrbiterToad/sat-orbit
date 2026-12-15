import { useEffect, useRef, useState } from 'react'
import { LinkIcon, X } from 'lucide-react'
import type { FarTarget, LagrangeList } from './lagrange'
import type { DeepList } from './deepSpace'
import type { Satellite as CatalogueSatellite } from './satelliteSearch'
import { parseFarParam } from './SatelliteShare'

/** The parts of the page's link that name something this app can't read, as typed in the link. */
function readUnreadableLinkParts() {
  const params = new URLSearchParams(window.location.search)
  const sat = params.get('sat')
  const far = params.get('far')
  return {
    sat: sat !== null && !/^[1-9]\d{0,5}$/.test(sat) ? sat : null,
    far: far !== null && !parseFarParam(far) ? far : null,
  }
}

type Options = {
  /** The satellite ID and far target the shared link asked for, if it named any. */
  linkedId: number | undefined
  linkedFar: FarTarget | null
  satellites: CatalogueSatellite[]
  catalogLoading: boolean
  lagrangeList: LagrangeList | null
  deepList: DeepList | null
  setFarTarget: (target: FarTarget | null) => void
}

/**
 * Checks what a shared link names against the catalogue and the spacecraft lists, once they have loaded.
 * Returns a message for each thing that wasn't found; none when the link was fine.
 */
export function useBrokenLink({ linkedId, linkedFar, satellites, catalogLoading, lagrangeList, deepList, setFarTarget }: Options) {
  const [unreadable] = useState(readUnreadableLinkParts)
  const [problems, setProblems] = useState<string[]>(() => [
    unreadable.sat !== null && `Satellite “${clip(unreadable.sat)}” from this link wasn't found.`,
    unreadable.far !== null && `The view “${clip(unreadable.far)}” in this link wasn't recognised.`,
  ].filter((value): value is string => Boolean(value)))
  const satChecked = useRef(linkedId === undefined)
  const farChecked = useRef(linkedFar?.kind !== 'spacecraft' && linkedFar?.kind !== 'deep')

  useEffect(() => {
    if (satChecked.current || catalogLoading || satellites.length === 0) return
    satChecked.current = true
    if (!satellites.some((satellite) => satellite.id === linkedId)) {
      setProblems((current) => [...current, `Satellite NORAD ${linkedId} from this link isn't in the catalogue.`])
    }
  }, [linkedId, satellites, catalogLoading])

  useEffect(() => {
    if (farChecked.current || (linkedFar?.kind !== 'spacecraft' && linkedFar?.kind !== 'deep')) return
    // Only a complete list can say a spacecraft is missing.
    if (lagrangeList?.status !== 'ready' || deepList?.status !== 'ready') return
    farChecked.current = true
    const id = linkedFar.id
    const inLagrange = lagrangeList.spacecraft.some((item) => item.id === id)
    const inDeep = deepList.spacecraft.some((item) => item.id === id)
    if (linkedFar.kind === 'spacecraft' ? inLagrange : inDeep) return
    // A spacecraft can move between lists (for example after leaving L2); follow it rather than fail.
    if (inLagrange || inDeep) {
      setFarTarget(inDeep ? { kind: 'deep', id } : { kind: 'spacecraft', id })
      return
    }
    setFarTarget(null)
    setProblems((current) => [...current, `No spacecraft with JPL Horizons ID ${id} was found for this link.`])
  }, [linkedFar, lagrangeList, deepList, setFarTarget])

  return { problems, dismiss: () => setProblems([]) }
}

function clip(value: string) {
  return value.length > 24 ? `${value.slice(0, 24)}…` : value
}

/** Tells the person that a shared link named something that wasn't found, and what is shown instead. */
export function BrokenLinkNotice({ problems, showing, onDismiss }: { problems: string[]; showing: string; onDismiss: () => void }) {
  if (problems.length === 0) return null
  return <div className="broken-link-notice" role="alert">
    <LinkIcon size={16} aria-hidden="true"/>
    <p><strong>Link target not found</strong>
      {problems.map((problem) => <small key={problem}>{problem}</small>)}
      <small>Showing {showing} instead.</small></p>
    <button type="button" aria-label="Dismiss link message" onClick={onDismiss}><X size={15}/></button>
  </div>
}
