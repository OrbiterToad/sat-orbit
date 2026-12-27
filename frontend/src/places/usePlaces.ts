import { useCallback, useEffect, useRef, useState } from 'react'
import type { FarTarget } from '../lagrange'
import type { FlyAlongView } from '../far/useFlyAlong'
import type { PassPredictions } from '../observation/usePassPredictions'
import { formatLocal } from '../format'
import { countUse } from '../usage/usageCounts'
import { PLACES, placesSeen, rememberPlacesSeen, SPACE_STATION_ID, type Place } from './places'

/** Answers "when does it fly over me?" on the card itself, because on phones the list of passes starts below the fold. */
function passesLine(place: Place, stationName: string | undefined, { passWindow, passLoading }: PassPredictions, now: number) {
  if (!stationName || (!passWindow && !passLoading)) return place.line
  if (!passWindow) return 'Working out the next time it flies over you…'
  const coming = passWindow.passes.filter((pass) => Date.parse(pass.rise_time) > now).sort((a, b) => Date.parse(a.rise_time) - Date.parse(b.rise_time))
  const next = coming[0]
  const visible = coming.find((pass) => pass.sight === 'visible')
  const where = stationName === 'My location' ? 'you' : stationName
  if (visible?.visible_from) return `You can next see the Space Station${stationName === 'My location' ? '' : ` from ${where}`} on ${formatLocal(visible.visible_from)}, if the sky is clear.`
  if (next?.sight) return `The Space Station next flies over ${where} on ${formatLocal(next.rise_time)}, but it can’t be seen in the next 24 hours: each pass is in daylight or in Earth’s shadow.`
  return next ? `The Space Station next flies over ${where} on ${formatLocal(next.rise_time)}.` : `The Space Station doesn’t fly over ${where} in the next 24 hours.`
}

/** The "Where to first?" window and the stop the visitor is at, if they came to it from there. */
export function usePlaces({ openedFromLink, selectedId, farTarget, flyAlong, passes, stationName, simulationTime, onVisit }: {
  /** Someone following a shared link came to see that, so the window stays closed. */
  openedFromLink: boolean
  selectedId: number
  farTarget: FarTarget | null
  flyAlong: FlyAlongView
  passes: PassPredictions
  stationName: string | undefined
  simulationTime: Date
  onVisit: (place: Place) => void
}) {
  const [open, setOpen] = useState(() => !openedFromLink && !placesSeen())
  const [stopIndex, setStopIndex] = useState<number | null>(null)
  const place = stopIndex === null ? null : PLACES[stopIndex]
  // Picking anything else, in any way, ends the stop.
  const there = place !== null && JSON.stringify(farTarget) === JSON.stringify(place.target) &&
    (place.target !== null || selectedId === SPACE_STATION_ID)
  if (place && !there) setStopIndex(null)

  const close = useCallback(() => {
    rememberPlacesSeen()
    setOpen(false)
  }, [])
  const visit = (index: number) => {
    close()
    setStopIndex(index)
    onVisit(PLACES[index])
  }

  // Riding starts once the craft is the selected one, because a new selection ends any ride.
  const { lookAt, look } = flyAlong
  const ride = there && Boolean(place?.ride)
  useEffect(() => { if (ride) lookAt('earth') }, [ride, lookAt])
  // Leaving the ride ends the stop too: its card says where the visitor is riding.
  const riding = useRef(false)
  useEffect(() => {
    if (ride && riding.current && !look) setStopIndex(null)
    riding.current = ride && Boolean(look)
  }, [ride, look])

  return {
    open, close, visit,
    show: () => { countUse('places'); setOpen(true) },
    stop: there && stopIndex !== null ? stopIndex : null,
    line: place ? place.passes ? passesLine(place, stationName, passes, simulationTime.getTime()) : place.line : '',
    leaveStop: () => setStopIndex(null),
  }
}

export type PlacesView = ReturnType<typeof usePlaces>
