import { nasaModelFor } from '../shape/nasaModels'

/** JPL Horizons ID → NORAD ID, for the far craft that have a NASA 3D model (the models are listed by NORAD ID). */
const NORAD: Record<number, number> = {
  [-8]: 23333, // Wind
  [-21]: 23726, // SOHO
  [-23]: 5860, // Pioneer 10
  [-24]: 6421, // Pioneer 11
  [-31]: 10321, // Voyager 1
  [-32]: 10271, // Voyager 2
  [-53]: 26734, // Mars Odyssey
  [-61]: 37773, // Juno
  [-64]: 41757, // OSIRIS-REx / APEX
  [-74]: 28788, // Mars Reconnaissance Orbiter
  [-78]: 40390, // DSCOVR
  [-79]: 27871, // Spitzer
  [-85]: 35315, // Lunar Reconnaissance Orbiter
  [-92]: 24912, // ACE
  [-96]: 43592, // Parker Solar Probe
  [-170]: 50463, // James Webb
  [-192]: 30581, // THEMIS-B (ARTEMIS P1)
  [-193]: 30582, // THEMIS-C (ARTEMIS P2)
  [-203]: 32249, // Dawn
  [-211]: 100532, // Roman
  [-227]: 34380, // Kepler
  [-234]: 29510, // STEREO-A
  [-40000]: 22973, // Clementine
}

/** NASA's 3D model of a far spacecraft, if there is one. */
export const farModelFor = (horizonsId: number) => nasaModelFor(NORAD[horizonsId])
