/**
 * Real 3D models from NASA 3D Resources (https://github.com/nasa/NASA-3D-Resources, free to use),
 * by NORAD ID. Files load straight from GitHub only when someone opens the 3D view.
 * The names were checked against the repository's file list and ESA's name for each ID (Dec 2026).
 */
const REPO = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/3D%20Models/'

export type NasaModel = { url: string; title: string; mb: number; page: string; ownColours: boolean }

// Folder name -> [file size in MB, NORAD IDs, keep the file's own colours]. The file is "<folder>/<folder>.glb".
const MODELS: [string, number, number[], boolean?][] = [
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
  // L1 / L2 craft (their ESA codes can't describe a sunshield or a big mirror, so the model matters most here).
  ['James Webb Space Telescope (B)', 1.0, [50463], true], // gold mirror and purple sunshield say more than two colours
  ['Solar and Heliospheric Observatory', 0.1, [23726]],
  ['Wind', 0.2, [23333]],
  ['Advanced Composition Explorer', 2.0, [24912]],
]

const BY_ID = new Map<number, NasaModel>()
for (const [folder, mb, ids, ownColours = false] of MODELS) {
  const path = encodeURIComponent(folder)
  const model = { url: `${REPO}${path}/${path}.glb`, title: folder, mb, page: `https://github.com/nasa/NASA-3D-Resources/tree/master/3D%20Models/${path}`, ownColours }
  for (const id of ids) BY_ID.set(id, model)
}

export const nasaModelFor = (noradId: number | null | undefined) => (noradId != null ? BY_ID.get(noradId) ?? null : null)
