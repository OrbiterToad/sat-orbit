import { formatLatLon as formatCoordinates } from '../format'
import type { SurfaceKind } from '../deepSpace'

/**
 * Landers and rovers placed at their published landing coordinates, for craft JPL Horizons has no current
 * positions for. Each entry names its body (a PLANET_BODIES key); the 3D globe of that body shows the sites
 * (see surfaceSiteMarkers) and a planet's Selected object tab lists them (see panels/SurfaceSites). Crashes and impacts are left out.
 *
 * Latitude is planetocentric and longitude is east-positive (degrees), in the body-fixed frame the 3D globes
 * turn with. Moon sites use the mean Earth/polar axis frame, mostly as located in LRO (LROC) images.
 */
export type SurfaceSite = {
  /** The body it is on, a PLANET_BODIES key such as 'moon'. */
  body: string
  name: string
  kind: SurfaceKind
  /** Landing date (UTC), YYYY-MM-DD. */
  landed: string
  lat: number
  lon: number
  crewed?: boolean
  note: string
}

const MOON_SITES: Omit<SurfaceSite, 'body'>[] = [
  { name: 'Luna 9', kind: 'lander', landed: '1966-02-03', lat: 7.08, lon: -64.37, note: 'First soft landing on the Moon (USSR).' },
  { name: 'Surveyor 1', kind: 'lander', landed: '1966-06-02', lat: -2.474, lon: -43.339, note: 'First US soft landing.' },
  { name: 'Surveyor 3', kind: 'lander', landed: '1967-04-20', lat: -3.016, lon: -23.418, note: 'Apollo 12 astronauts brought parts of it home.' },
  { name: 'Apollo 11', kind: 'lander', landed: '1969-07-20', lat: 0.6741, lon: 23.473, crewed: true, note: 'First crewed landing, in the Sea of Tranquillity.' },
  { name: 'Apollo 12', kind: 'lander', landed: '1969-11-19', lat: -3.0124, lon: -23.4216, crewed: true, note: 'Landed within walking distance of Surveyor 3.' },
  { name: 'Luna 16', kind: 'lander', landed: '1970-09-20', lat: -0.513, lon: 56.364, note: 'First robotic sample return (USSR).' },
  { name: 'Lunokhod 1', kind: 'rover', landed: '1970-11-17', lat: 38.315, lon: -35.008, note: 'First rover on another world, delivered by Luna 17.' },
  { name: 'Apollo 14', kind: 'lander', landed: '1971-02-05', lat: -3.6453, lon: -17.4714, crewed: true, note: 'Fra Mauro highlands.' },
  { name: 'Apollo 15', kind: 'lander', landed: '1971-07-30', lat: 26.1322, lon: 3.6339, crewed: true, note: 'First Lunar Roving Vehicle, at Hadley Rille.' },
  { name: 'Luna 20', kind: 'lander', landed: '1972-02-21', lat: 3.787, lon: 56.623, note: 'Robotic sample return from the highlands.' },
  { name: 'Apollo 16', kind: 'lander', landed: '1972-04-21', lat: -8.973, lon: 15.5002, crewed: true, note: 'Descartes highlands.' },
  { name: 'Apollo 17', kind: 'lander', landed: '1972-12-11', lat: 20.1908, lon: 30.7717, crewed: true, note: 'Last crewed landing, in Taurus–Littrow.' },
  { name: 'Lunokhod 2', kind: 'rover', landed: '1973-01-15', lat: 25.832, lon: 30.922, note: 'Drove about 39 km, delivered by Luna 21.' },
  { name: 'Luna 24', kind: 'lander', landed: '1976-08-18', lat: 12.7145, lon: 62.2129, note: 'Last Soviet sample return, from Mare Crisium.' },
  { name: 'Chang’e 3 and Yutu', kind: 'rover', landed: '2013-12-14', lat: 44.1214, lon: -19.5116, note: 'China’s first lunar landing, with the Yutu rover.' },
  { name: 'Chang’e 4 and Yutu-2', kind: 'rover', landed: '2019-01-03', lat: -45.4446, lon: 177.5991, note: 'First landing on the far side, in Von Kármán crater.' },
  { name: 'Chang’e 5', kind: 'lander', landed: '2020-12-01', lat: 43.0576, lon: -51.9161, note: 'Returned 1.7 kg of samples from Oceanus Procellarum.' },
  { name: 'Vikram and Pragyan', kind: 'rover', landed: '2023-08-23', lat: -69.373, lon: 32.319, note: 'Chandrayaan-3, the first landing near the south pole (India).' },
  { name: 'SLIM', kind: 'lander', landed: '2024-01-19', lat: -13.316, lon: 25.251, note: 'Japan’s precision lander; it came to rest on its nose but still worked.' },
  { name: 'Odysseus (IM-1)', kind: 'lander', landed: '2024-02-22', lat: -80.13, lon: 1.437, note: 'First commercial landing, near the south pole; it tipped on its side.' },
  { name: 'Chang’e 6', kind: 'lander', landed: '2024-06-01', lat: -41.6385, lon: -153.9852, note: 'First samples from the far side, in the South Pole–Aitken basin.' },
  { name: 'Blue Ghost 1', kind: 'lander', landed: '2025-03-02', lat: 18.562, lon: 61.81, note: 'Firefly’s commercial lander, in Mare Crisium.' },
  { name: 'Athena (IM-2)', kind: 'lander', landed: '2025-03-06', lat: -84.79, lon: 29.196, note: 'Landed near the south pole and tipped over in a crater.' },
]

// Mars sites JPL Horizons doesn't track (Spirit, Opportunity, Curiosity and InSight come from Horizons, see
// backend surface_craft.py). Sources: NSSDCA (Viking; nssdc.gsfc.nasa.gov/planetary/viking.html), the Mars Orbital Data
// Explorer (Pathfinder, as found in images from orbit), HiRISE (Zhurong, ESP_069665_2055; Beagle 2, found 2015; Mars 3, candidate site) and NASA's
// Perseverance touchdown point; Phoenix as located after landing. Planetocentric, east-positive.
const MARS_SITES: Omit<SurfaceSite, 'body'>[] = [
  { name: 'Mars 3', kind: 'lander', landed: '1971-12-02', lat: -45.0445, lon: -157.9807, note: 'First soft landing on Mars (USSR); it fell silent after 110 seconds. Site from a candidate found in HiRISE images.' },
  { name: 'Viking 1', kind: 'lander', landed: '1976-07-20', lat: 22.27, lon: -47.95, note: 'First fully successful Mars landing, in Chryse Planitia; worked until 1982.' },
  { name: 'Viking 2', kind: 'lander', landed: '1976-09-03', lat: 47.64, lon: 134.29, note: 'Utopia Planitia; it saw frost on the ground in winter.' },
  { name: 'Pathfinder and Sojourner', kind: 'rover', landed: '1997-07-04', lat: 19.095, lon: -33.253, note: 'Airbag landing in Ares Vallis with Sojourner, the first Mars rover.' },
  { name: 'Beagle 2', kind: 'lander', landed: '2003-12-25', lat: 11.5288, lon: 90.4314, note: 'Landed on Isidis Planitia but its solar panels never fully opened; found in HiRISE images in 2015.' },
  { name: 'Phoenix', kind: 'lander', landed: '2008-05-25', lat: 68.22, lon: -125.7, note: 'Dug up water ice near the north pole.' },
  { name: 'Perseverance and Ingenuity', kind: 'rover', landed: '2021-02-18', lat: 18.4446, lon: 77.4509, note: 'Landing site in Jezero crater, where it collects samples; Ingenuity made the first powered flights on another planet.' },
  { name: 'Tianwen-1 and Zhurong', kind: 'rover', landed: '2021-05-14', lat: 25.102, lon: 109.914, note: 'China’s first Mars landing, in Utopia Planitia, with the Zhurong rover.' },
]

// Venus: soft landings by the Soviet Venera and Vega landers. Their sites are only known to within about
// 150 km (from radio tracking during descent). Sources: NSSDCA / NASA mission summaries for Venera 9 and 10
// and the published lander coordinates for the rest. East-positive longitude (IAU).
const VENUS_SITES: Omit<SurfaceSite, 'body'>[] = [
  { name: 'Venera 7', kind: 'lander', landed: '1970-12-15', lat: -5, lon: 351, note: 'First spacecraft to send data from the surface of another planet.' },
  { name: 'Venera 8', kind: 'lander', landed: '1972-07-22', lat: -10.7, lon: 335.25, note: 'Measured the sunlight reaching the surface and the soil’s make-up.' },
  { name: 'Venera 9', kind: 'lander', landed: '1975-10-22', lat: 31.01, lon: 291.64, note: 'Sent the first pictures from the surface of another planet.' },
  { name: 'Venera 10', kind: 'lander', landed: '1975-10-25', lat: 15.42, lon: 291.51, note: 'Pictured flat rock slabs near Beta Regio.' },
  { name: 'Venera 12', kind: 'lander', landed: '1978-12-21', lat: -7, lon: 294, note: 'Worked for 110 minutes on the surface.' },
  { name: 'Venera 11', kind: 'lander', landed: '1978-12-25', lat: -14, lon: 299, note: 'Landed about 800 km from Venera 12.' },
  { name: 'Venera 13', kind: 'lander', landed: '1982-03-01', lat: -7.5, lon: 303, note: 'First colour pictures and sound recording from Venus; it lasted 127 minutes.' },
  { name: 'Venera 14', kind: 'lander', landed: '1982-03-05', lat: -13.25, lon: 310, note: 'Landed about 950 km from Venera 13, on basalt.' },
  { name: 'Vega 1', kind: 'lander', landed: '1985-06-11', lat: 8.05, lon: 176.89, note: 'Dropped a lander and a balloon on its way to Halley’s comet.' },
  { name: 'Vega 2', kind: 'lander', landed: '1985-06-15', lat: -7.14, lon: 177.67, note: 'The last spacecraft so far to land on Venus.' },
]

// Titan: ESA's Huygens probe, carried by Cassini. Site from ESA (sci.esa.int/cassini-huygens), 10.3° S, 192.3° W.
const TITAN_SITES: Omit<SurfaceSite, 'body'>[] = [
  { name: 'Huygens', kind: 'lander', landed: '2005-01-14', lat: -10.3, lon: -192.3, note: 'The most distant landing so far, on Saturn’s moon Titan; it sent data for 72 minutes.' },
]

export const SURFACE_SITES: SurfaceSite[] = [
  ...MOON_SITES.map((site) => ({ ...site, body: 'moon' })),
  ...VENUS_SITES.map((site) => ({ ...site, body: 'venus' })),
  ...MARS_SITES.map((site) => ({ ...site, body: 'mars' })),
  ...TITAN_SITES.map((site) => ({ ...site, body: 'titan' })),
]

export const sitesOn = (body: string) => SURFACE_SITES.filter((site) => site.body === body)

/** A stable id for links and selection, such as `mars-viking-1`. */
export const siteId = (site: Pick<SurfaceSite, 'body' | 'name'>) =>
  `${site.body}-${site.name.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/[\s_]+/g, '-')}`
export const siteById = (id: string) => SURFACE_SITES.find((site) => siteId(site) === id) ?? null

/** A site's body-fixed position (km) on a sphere of `radiusKm`: x towards the prime meridian, z north. */
export function siteBodyFixed({ lat, lon }: Pick<SurfaceSite, 'lat' | 'lon'>, radiusKm: number) {
  const radius = radiusKm
  const phi = lat * Math.PI / 180
  const lambda = lon * Math.PI / 180
  return [radius * Math.cos(phi) * Math.cos(lambda), radius * Math.cos(phi) * Math.sin(lambda), radius * Math.sin(phi)]
}

export const formatLatLon = ({ lat, lon }: Pick<SurfaceSite, 'lat' | 'lon'>) => formatCoordinates(lat, lon)
