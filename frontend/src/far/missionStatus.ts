/**
 * Mission status for far spacecraft. ESA DISCOS rarely knows whether a deep-space mission is still
 * running, and Horizons predicts paths for silent spacecraft too, so this short list is kept by hand
 * from agency announcements. Update it when a mission ends or a new one joins the catalogue.
 */
export const MISSION_STATUS_CHECKED = 'December 2026'

type Status =
  | { state: 'active' }
  | { state: 'ended'; note: string }
  | { state: 'stage' }
  | { state: 'unclear'; note: string }
  | { state: 'other'; note: string }

const active: Status = { state: 'active' }
const ended = (note: string): Status => ({ state: 'ended', note })
const stage: Status = { state: 'stage' }

const STATUS: Record<number, Status> = {
  // Deep space and planet orbiters
  [-9]: active, [-10]: active, // ESCAPADE
  [-23]: ended('Last signal received in 2003.'), // Pioneer 10
  [-24]: ended('Last contact in 1995.'), // Pioneer 11
  [-28]: active, // JUICE
  [-31]: active, [-32]: active, // Voyager 1 and 2
  [-37]: active, // Hayabusa2
  [-41]: active, // Mars Express
  [-49]: active, // Lucy
  [-53]: ended('NASA ended the mission in December 2026, as its fuel ran low.'), // Mars Odyssey
  [-55]: ended('Switched off in 2009.'), // Ulysses
  [-61]: { state: 'unclear', note: 'Its extended mission ended in September 2025 and NASA has not confirmed whether it is still operating.' }, // Juno
  [-62]: active, // Hope
  [-64]: active, // OSIRIS-APEX
  [-74]: active, // MRO
  [-76]: active, // Curiosity
  [-79]: ended('Retired in January 2020.'), // Spitzer
  [-91]: active, // Hera
  [-96]: active, // Parker Solar Probe
  [-98]: active, // New Horizons
  [-121]: active, // BepiColombo
  [-135]: ended('Deliberately crashed into the asteroid Dimorphos in 2022.'), // DART
  [-143]: active, // ExoMars TGO
  [-144]: active, // Solar Orbiter
  [-159]: active, // Europa Clipper
  [-164]: ended('Ended in 2023 after its thrusters failed to reach lunar orbit.'), // Lunar Flashlight
  [-189]: ended('Ended in December 2022 when dust covered its solar panels.'), // InSight
  [-203]: ended('Ran out of fuel in 2018.'), // Dawn
  [-227]: ended('Retired in 2018 after running out of fuel.'), // Kepler
  [-234]: active, // STEREO-A
  [-239]: active, // MMX
  [-242]: ended('Contact was lost soon after launch in 2025.'), // Lunar Trailblazer
  [-253]: ended('Last heard from in 2018, during a planet-wide dust storm.'), // Opportunity
  [-254]: ended('Last heard from in 2010, stuck in soft sand.'), // Spirit
  [-255]: active, // Psyche
  [-486]: ended('Ran out of coolant and was switched off in 2013.'), // Herschel
  [-489]: ended('Switched off in 2013.'), // Planck
  [-40000]: ended('Lost in 1994 after a thruster malfunction.'), // Clementine
  [-70007]: { state: 'unclear', note: 'Its extended mission measured radiation in deep space; current operations are not confirmed.' }, // BioSentinel
  [-139479]: ended('Retired in March 2025.'), // Gaia
  [-143205]: { state: 'other', note: 'a car launched as a test payload, never an operating spacecraft.' }, // Tesla Roadster
  // Lunar orbiters
  [-85]: active, // Lunar Reconnaissance Orbiter
  [-152]: active, // Chandrayaan-2 orbiter
  [-155]: active, // Danuri (KPLO)
  [-192]: active, [-193]: active, // ARTEMIS P1 and P2 (THEMIS-B and -C)
  // Rocket stages
  [-176]: stage, [-490]: stage, [-610]: stage, [-149498]: stage, [-1100533]: stage, [-9901495]: stage,
  // Sun–Earth L1 and L2
  [-8]: active, // Wind
  [-21]: active, // SOHO
  [-43]: active, // IMAP
  [-78]: active, // DSCOVR
  [-92]: active, // ACE
  [-170]: active, // JWST
  [-211]: active, // Roman
  [-231]: active, // SWFO-L1
  [-680]: active, // Euclid
}

/** One sentence on whether the spacecraft still operates. `discosActive` is ESA's flag, used when the list has no entry. */
export function missionStatusText(id: number, discosActive: boolean | null | undefined) {
  const status = STATUS[id]
  if (!status) {
    if (discosActive == null) return 'Status: unknown.'
    return discosActive ? 'Status: active, according to ESA DISCOS.' : 'Status: inactive, according to ESA DISCOS.'
  }
  switch (status.state) {
    case 'active': return `Status: active (checked ${MISSION_STATUS_CHECKED}).`
    case 'ended': return `Status: mission ended. ${status.note}`
    case 'stage': return 'Status: spent rocket stage, never an operating spacecraft.'
    case 'unclear': return `Status: unclear. ${status.note}`
    case 'other': return `Status: ${status.note}`
  }
}
