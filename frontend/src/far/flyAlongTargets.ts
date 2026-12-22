/** Where a cruising craft is headed, or what it studies, by JPL Horizons ID. Others look along their path. */
const DESTINATIONS: Record<number, string> = {
  [-28]: 'jupiter', // JUICE
  [-159]: 'jupiter', // Europa Clipper
  [-9]: 'mars', [-10]: 'mars', // ESCAPADE
  [-239]: 'mars', // MMX
  [-55]: 'sun', // Ulysses
  [-96]: 'sun', // Parker Solar Probe
  [-144]: 'sun', // Solar Orbiter
  [-234]: 'sun', // STEREO-A
}

/** What a craft looks ahead to when it isn't circling anything. The ones at L1 all watch the Sun or its wind. */
export const destinationOf = (id: number, atL1 = false) => DESTINATIONS[id] ?? (atL1 ? 'sun' : null)
