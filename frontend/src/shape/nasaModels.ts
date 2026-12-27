/**
 * Real 3D models from NASA 3D Resources (https://github.com/nasa/NASA-3D-Resources, free to use),
 * by NORAD ID. Files load straight from GitHub only when someone opens the 3D view.
 * The names were checked against the repository's file list and ESA's name for each ID (Dec 2026).
 */
const REPO = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/3D%20Models/'

export type NasaModel = { url: string; title: string; mb: number; page: string; ownColours: boolean
  /** Names of leftover parts in the file that aren't part of the craft. */
  stray?: RegExp
  /** Set when the model stands for the craft's platform, not the craft itself. */
  platform?: string }

// Folder name -> [file size in MB, NORAD IDs, keep the file's own colours, file name when it isn't "<folder>.glb"].
const MODELS: [string, number, number[], boolean?, string?][] = [
  ['Hubble Space Telescope (A)', 1.7, [20580]],
  ['International Space Station (ISS) (B)', 0.5, [25544]],
  ['Landsat 7', 0.2, [25682]],
  ['Landsat 8', 0.8, [39084]],
  ['Terra', 2.2, [25994]],
  ['Aqua (A)', 2.0, [27424]],
  ['Aura (A)', 0.5, [28376]],
  ['Cloud-Aerosol Lidar and Infrared Pathfinder Satellite (CALIPSO)', 0.5, [29108]],
  ['CloudSat (A)', 0.3, [29107]],
  ['Global Precipitation Measurement', 2.3, [39574]],
  ['Ice, Clouds, and Land Elevation Satellite-2 (ICESat-2) (A)', 1.5, [43613]],
  ['Jason Continuity of Service (Sentinel-6)', 2.1, [46984]],
  ['Ocean Surface Topography Mission (OSTM Jason-2)', 0.9, [33105]],
  ['Jason 1', 0.6, [26997]],
  ['Orbiting Carbon Observatory (OCO) 2', 0.3, [40059]],
  ['Suomi National Polar-orbiting Partnership (Suomi NPP)', 2.3, [37849]],
  ['Solar Radiation and Climate Experiment (SORCE)', 0.4, [27651]],
  ['Solar Dynamics Observatory', 0.5, [36395]],
  ['Fermi Gamma-ray Large Area Space Telescope', 1.4, [33053]],
  ['Swift', 0.2, [28485]],
  ['Transiting Exoplanet Survey Satellite (TESS) (A)', 0.2, [43435]],
  ['Chandra X-ray Observatory', 1.0, [25867]],
  ['Cyclone Global Navigation Satellite System (CYGNSS)', 1.6, [41884, 41885, 41886, 41887, 41888, 41889, 41890, 41891]],
  ['Ionospheric Connection Explorer (ICON)', 2.6, [44628]],
  ['Van Allen Probes', 0.9, [38752, 38753]],
  ['Time History of Events and Macroscale Interactions During Substorms (THEMIS)', 0.7, [30580, 30581, 30582, 30583, 30584]],
  ['Interstellar Boundary Explorer (IBEX)', 1.3, [33401]],
  ['Hinode (Solar-B)', 0.3, [29479]],
  ['Quick Scatterometer (QuikSCAT)', 4.5, [25789]],
  ['TOPEX-Poseidon', 0.2, [22076]],
  ['Radar Satellite-1 (RADARSAT-1)', 0.1, [23710]],
  ['Satellite for Scientific Applications (SAC-C)', 0.1, [26620]],
  ['Polar Operational Environmental Satellite (POES)', 1.2, [25338, 28654, 33591]],
  ['Aquarius (A)', 1.1, [37673]],
  ['Cluster II', 0.8, [26410, 26411, 26463, 26464]],
  ['Submillimeter Wave Astronomy Satellite (SWAS)', 0.2, [25560]],
  ['Far Ultraviolet Spectroscopic Explorer', 0.2, [25791]],
  ['High Energy Transient Explorer', 0.1, [26561]],
  ['SeaStar', 0.1, [24883]],
  ['Earth Observing-1 (EO-1)', 0.2, [26619]],
  ['Aeronomy of Ice in the Mesosphere', 0.3, [31304]],
  ['Active Cavity Irradiance Monitor Satellite (AcrimSAT) (A)', 2.1, [26033]],
  ['Magnetospheric Multiscale (MMS) (A)', 0.3, [40482, 40483, 40484, 40485]],
  ['GeoTailSAT', 0.1, [22049]],
  // L1 / L2 craft.
  ['James Webb Space Telescope (B)', 1.0, [50463], true], // gold mirror and purple sunshield say more than two colours
  ['Solar and Heliospheric Observatory', 0.1, [23726]],
  ['Wind', 0.2, [23333]],
  ['Advanced Composition Explorer', 2.0, [24912]],
  ['Deep Space Climate Observatory (DSCOVR) (Triana)', 0.1, [40390]],
  ['Nancy Grace Roman Space Telescope (A)', 2.7, [100532]],
  // NASA's relay satellites: first generation (TDRS 1–7, three dishes) and the Boeing 601 ones (TDRS 8–13).
  ['Tracking and Data Relay Satellites (TDRS) (D)', 1.8, [19548, 21639, 22314, 23613]],
  ['Tracking and Data Relay Satellites (TDRS) (B)', 1.0, [26388, 39070, 39504, 42915]],
  // Deep space, planet orbiters and landers (their details panels carry ESA's NORAD ID too).
  ['Pioneer 10', 2.0, [5860, 6421]], // Pioneer 11 is the same design
  ['Voyager Probe (A)', 0.3, [10321, 10271]],
  ['Mars Odyssey', 5.8, [26734]],
  ['Juno (B)', 0.3, [37773]],
  ['Origins, Spectral Interpretation, Resource Identification, and Security - Regolith Explorer (OSIRIS-REx)', 1.3, [41757], false, 'OSIRIS-REx.glb'],
  ['Mars Reconnaissance Orbiter (MRO) (A)', 2.7, [28788]],
  ['Spitzer Space Telescope', 0.3, [27871]],
  ['Lunar Reconnaissance Orbiter (A)', 0.7, [35315]],
  ['Parker Solar Probe', 0.4, [43592]],
  ['InSight Cruise Lander', 3.9, [43457], false, 'InSight Cruise Lander (panels deployed).glb'],
  ['Dawn', 0.9, [32249]],
  ['Kepler (A)', 2.0, [34380]],
  ['Solar TErrestrial RElations Observatory (STEREO)', 0.4, [29510, 29511]],
  ['Mars Exploration Rover - Opportunity (MER-B)', 0.1, [27849, 27827]], // Spirit is its twin
  ['Mars 2020 Perseverance Rover', 5.0, [45983]],
  ['Clementine', 3.0, [22973]],
]

// The station's file has seven loose discs floating well away from it.
const STRAY: Record<string, RegExp> = { 'International Space Station (ISS) (B)': /^(bendedtr|pCylinder)/ }

// Models that stand for a whole platform ("bus", from GCAT), for satellites without their own.
const BUS_MODELS: [RegExp, string, number][] = [
  [/^(SSL|LS|FS)-1300/i, 'Space Systems Loral (SSL-1300)', 0.5],
  [/^Tselina-2/i, 'Tselina-2', 0.6],
]

export function model(folder: string, mb: number, ownColours = false, file?: string): NasaModel {
  const path = encodeURIComponent(folder)
  return { url: `${REPO}${path}/${encodeURIComponent(file ?? `${folder}.glb`)}`, title: folder, mb,
    page: `https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/${path}`, ownColours, stray: STRAY[folder] }
}

const BY_ID = new Map<number, NasaModel>()
for (const [folder, mb, ids, ownColours = false, file] of MODELS) {
  const entry = model(folder, mb, ownColours, file)
  for (const id of ids) BY_ID.set(id, entry)
}
const BY_BUS = BUS_MODELS.map(([pattern, folder, mb]) => [pattern, { ...model(folder, mb), platform: folder.match(/\(([^)]+)\)$/)?.[1] ?? folder }] as const)

/** NASA's model for this craft, or else for its platform. */
export function nasaModelFor(noradId: number | null | undefined, bus?: string | null): NasaModel | null {
  const own = noradId != null ? BY_ID.get(noradId) : undefined
  if (own) return own
  return bus ? BY_BUS.find(([pattern]) => pattern.test(bus))?.[1] ?? null : null
}
