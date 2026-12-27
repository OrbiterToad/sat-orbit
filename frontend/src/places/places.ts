import type { FarTarget } from '../lagrange'
import apollo11 from './images/apollo-11.webp'
import curiosity from './images/curiosity.webp'
import passes from './images/passes.webp'
import saturn from './images/saturn.webp'
import spaceStation from './images/space-station.webp'
import voyager1 from './images/voyager-1.webp'

export const SPACE_STATION_ID = 25544

export type Place = {
  /** On the picture card: what the visitor gets to do. */
  title: string
  /** On the "Next" button of the stop before. */
  shortName: string
  /** Said on arrival: what this is, then one thing to try. */
  line: string
  image: string
  /** Null is the Space Station, seen from Earth's view. */
  target: FarTarget | null
  /** Opens the passes over the visitor instead of staying on the map. */
  passes?: boolean
  /** Goes close enough to see the craft's 3D model. */
  close?: boolean
}

/** The places offered to newcomers, in the order "Next" visits them. */
export const PLACES: Place[] = [
  { title: 'See the Space Station right now', shortName: 'Space Station', image: spaceStation, target: null,
    line: 'The Space Station is about 420 km up and circles Earth every hour and a half. Drag to turn the globe.' },
  { title: 'Find out when it flies over you', shortName: 'Passes over you', image: passes, target: null, passes: true,
    line: 'Tap “Use my location” to see when the Space Station next flies over you.' },
  { title: 'See where Apollo 11 landed', shortName: 'Apollo 11', image: apollo11, target: { kind: 'site', site: 'moon-apollo-11' },
    line: 'Neil Armstrong and Buzz Aldrin landed here in July 1969. Drag to turn the Moon.' },
  { title: 'Visit the Curiosity rover on Mars', shortName: 'Curiosity', image: curiosity, target: { kind: 'deep', id: -76 },
    line: 'Curiosity has been exploring Gale crater since 2012. Drag to turn Mars.' },
  { title: 'Fly to Saturn and its moons', shortName: 'Saturn', image: saturn, target: { kind: 'planet', planet: 'saturn' },
    line: 'Each dot around Saturn is one of its moons. Tap one to fly there.' },
  { title: 'See Voyager 1 up close', shortName: 'Voyager 1', image: voyager1, target: { kind: 'deep', id: -31 }, close: true,
    line: 'This is Voyager 1, the farthest spacecraft from Earth. Drag to look around.' },
]

// The key and its values date from the walkthrough this replaced, so people who finished or skipped that aren't asked again.
const storageKey = 'sat-orbit.walkthrough'

/** True once the visitor has picked a place or closed the window on this browser. */
export function placesSeen() {
  try {
    return localStorage.getItem(storageKey) !== null
  } catch {
    // Without storage, offer the places once per page load rather than never.
    return false
  }
}

export function rememberPlacesSeen() {
  try {
    localStorage.setItem(storageKey, 'completed')
  } catch {
    // The window still closes for this visit.
  }
}
