import { useCallback, useEffect, useRef, useState } from 'react'
import type { FarTarget, LagrangeList } from '../lagrange'
import type { DeepList } from '../deepSpace'
import type { Globe } from '../map/useGlobe'
import type { FlyAlong } from './flyAlong'
import { destinationOf } from './flyAlongTargets'
import { planetName } from './planetBodies'

export type FlyAlongLook = 'earth' | 'ahead'

/**
 * The fly-along camera: rides just behind the selected far spacecraft, looking back at Earth or ahead to its
 * target. The view itself (see flyAlong.ts) loads the first time it is used, and useFarView runs it each frame.
 */
export function useFlyAlong({ globe, farTarget, deepList, lagrangeList, orbitMissing, reducedMotion, onLeave }: {
  globe: Globe; farTarget: FarTarget | null; deepList: DeepList | null; lagrangeList: LagrangeList | null; orbitMissing: boolean; reducedMotion: boolean
  /** Flies back to the ordinary view of the craft. */
  onLeave: () => void
}) {
  const { viewerRef, globeAttempt, farScenesReady } = globe
  const ref = useRef<FlyAlong | null>(null)
  const [look, setLook] = useState<FlyAlongLook | null>(null)
  const lookRef = useRef(look)
  lookRef.current = look
  const [caption, setCaption] = useState('')
  const [modelShown, setModelShown] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)

  const id = farTarget?.kind === 'deep' || farTarget?.kind === 'spacecraft' ? farTarget.id : null
  const craft = farTarget?.kind === 'deep' ? deepList?.spacecraft.find((item) => item.id === id)
    : farTarget?.kind === 'spacecraft' ? lagrangeList?.spacecraft.find((item) => item.id === id) : undefined
  // Rovers and landers stay put on their planet, so there is nothing to ride along with.
  // The same goes for an orbiter whose orbit isn't known at this time.
  const available = Boolean(craft) && !orbitMissing && !(craft && 'surface' in craft && craft.surface)
  const circles = craft?.classification.match(/^planet-orbiter:(\w+)$/)?.[1] ?? null
  const ahead = circles ?? (id === null ? null : destinationOf(id, craft?.classification === 'L1'))

  // Picking something else ends the ride.
  const key = JSON.stringify(farTarget)
  const [riddenKey, setRiddenKey] = useState(key)
  if (riddenKey !== key) {
    setRiddenKey(key)
    setLook(null)
    setLoadFailed(false)
  }

  const active = look !== null && available
  useEffect(() => {
    const viewer = viewerRef.current
    if (!active || id === null || !viewer || !farScenesReady) return
    let cancelled = false
    import('./flyAlong').then(({ FlyAlong }) => {
      if (cancelled || viewer.isDestroyed()) return
      ref.current = new FlyAlong(viewer.scene, id, reducedMotion, circles)
      ref.current.lookAt(lookRef.current ?? 'earth')
    }).catch(() => {
      if (cancelled) return
      setLook(null)
      setLoadFailed(true)
    })
    const timer = window.setInterval(() => {
      setCaption(ref.current?.caption ?? '')
      setModelShown(Boolean(ref.current?.modelShown))
    }, 250)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      ref.current?.destroy()
      ref.current = null
      setCaption('')
      setModelShown(false)
    }
  }, [active, id, circles, reducedMotion, viewerRef, globeAttempt, farScenesReady])

  const lookAt = useCallback((next: FlyAlongLook) => {
    setLoadFailed(false)
    setLook(next)
    ref.current?.lookAt(next)
  }, [])
  const leave = useCallback(() => {
    // Stop steering at once, so the flight back isn't overridden before the effect above cleans up.
    ref.current?.destroy()
    ref.current = null
    setLook(null)
    onLeave()
  }, [onLeave])

  return { ref, available, look: active ? look : null, loadFailed, lookAt, leave, caption, modelShown, aheadName: ahead ? planetName(ahead) : 'Ahead' }
}

export type FlyAlongView = ReturnType<typeof useFlyAlong>
