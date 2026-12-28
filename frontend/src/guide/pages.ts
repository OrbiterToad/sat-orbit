/**
 * The guide pages: plain HTML pages about sat-orbit and what it shows, written at build time (see guidePlugin.ts).
 *
 * The app itself is an empty page until its scripts run, and most AI assistants and some search engines never run them.
 * These pages give them, and people, something to read and link to. The tables come from the same lists the app uses,
 * so a new landing site or planet appears here on its own. Keep a page only while it says something the others don't.
 */
import { formatDate, formatLatLon, formatNumber } from '../format'
import { missionStatusText } from '../far/missionStatus'
import { formatRotation, formatYear, PLANET_FACTS } from '../far/planetFacts'
import { siteMission } from '../far/siteMissions'
import { siteId, sitesOn } from '../far/surfaceSites'

export type GuidePage = {
  /** Folder name, so the address is `<site>/<slug>/`. */
  slug: string
  /** Browser tab and search result title. */
  title: string
  /** Search result summary. */
  description: string
  heading: string
  /** File name in src/places/images, with what it shows. */
  image: { file: string; alt: string }
  /** The matching view in the app: link text and address query. */
  open: { label: string; query: string }
  /** Main content as HTML. */
  body: string
}

export const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** A link into the app. Guide pages sit one folder below it. */
const view = (query: string, label: string) => `<a href="../?${escapeHtml(query)}">${escapeHtml(label)}</a>`

/** A table from rows of ready HTML cells; the first cell of each row is its heading. */
const table = (caption: string, columns: string[], rows: string[][]) => `<div class="table" role="region" aria-label="${escapeHtml(caption)}" tabindex="0"><table>
<caption>${escapeHtml(caption)}</caption>
<thead><tr>${columns.map((column) => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead>
<tbody>
${rows.map(([first, ...rest]) => `<tr><th scope="row">${first}</th>${rest.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('\n')}
</tbody>
</table></div>`

type Landing = { landed: string; row: string[] }

const landing = (name: string, query: string, landed: string, lat: number, lon: number, operator: string, note: string, outcome: string): Landing => ({
  landed,
  row: [view(query, name), escapeHtml(formatDate(landed)), escapeHtml(operator), escapeHtml(formatLatLon(lat, lon)), escapeHtml(note), escapeHtml(outcome)],
})

const siteLandings = (body: string): Landing[] => sitesOn(body).map((site) => {
  const mission = siteMission(site.name)
  return landing(site.name, `far=site:${siteId(site)}`, site.landed, site.lat, site.lon, mission?.operator ?? '', site.note, mission?.status ?? '')
})

const landingTable = (caption: string, landings: Landing[]) => table(caption, ['Mission', 'Landed', 'Operator', 'Where', 'Known for', 'Outcome'],
  [...landings].sort((first, second) => first.landed.localeCompare(second.landed)).map(({ row }) => row))

/** Mars craft the app places from JPL Horizons, so they aren't in surfaceSites.ts. Coordinates as Horizons gives them. */
const HORIZONS_MARS: Landing[] = [
  landing('Spirit', 'far=deep:-254', '2004-01-04', -14.57, 175.48, 'NASA (JPL)', 'Explored Gusev crater for six years.', 'Last heard from in 2010, stuck in soft sand.'),
  landing('Opportunity', 'far=deep:-253', '2004-01-25', -1.95, -5.52, 'NASA (JPL)', 'Drove about 45 km across Meridiani Planum.', 'Last heard from in 2018, during a planet-wide dust storm.'),
  landing('Curiosity', 'far=deep:-76', '2012-08-06', -4.59, 137.44, 'NASA (JPL)', 'Climbing Mount Sharp in Gale crater to study its rock layers.', 'Still working, more than ten years after landing.'),
  landing('InSight', 'far=deep:-189', '2018-11-26', 4.5, 135.63, 'NASA (JPL)', 'Listened for marsquakes in Elysium Planitia.', 'Ended in December 2022 when dust covered its solar panels.'),
]

type Craft = { name: string; id: number; kind?: 'deep' | 'lagrange'; launched: string; about: string }

const craftTable = (caption: string, craft: Craft[]) => table(caption, ['Spacecraft', 'Launched', 'What it does', 'Status'],
  craft.map(({ name, id, kind = 'deep', launched, about }) =>
    [view(`far=${kind}:${id}`, name), launched, escapeHtml(about), escapeHtml(missionStatusText(id, null).replace(/^Status: (.)/, (_, letter: string) => letter.toUpperCase()))]))

const PLANETS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']
const DWARFS = ['ceres', 'pluto', 'makemake', 'eris']
const MOONS: [string, string[]][] = [
  ['Earth', ['moon']],
  ['Mars', ['phobos', 'deimos']],
  ['Jupiter', ['io', 'europa', 'ganymede', 'callisto']],
  ['Saturn', ['mimas', 'enceladus', 'tethys', 'dione', 'rhea', 'titan', 'iapetus']],
  ['Pluto', ['charon']],
]
const bodyName = (key: string) => `${key.charAt(0).toUpperCase()}${key.slice(1)}`
const bodyRow = (key: string) => {
  const facts = PLANET_FACTS[key]
  return [view(`far=planet:${key}`, bodyName(key)), `${formatNumber(facts.diameterKm, facts.diameterKm < 100 ? 1 : 0)} km`,
    escapeHtml(formatRotation(facts.rotationHours)), escapeHtml(formatYear(facts.yearDays)), String(facts.moons), escapeHtml(facts.summary)]
}
const moonRow = (planet: string) => (key: string) => {
  const facts = PLANET_FACTS[key]
  return [view(`far=planet:${key}`, bodyName(key)), planet, `${formatNumber(facts.diameterKm, facts.diameterKm < 100 ? 1 : 0)} km`,
    `${formatNumber(facts.yearDays, facts.yearDays < 10 ? 2 : 1)} days`, escapeHtml(facts.summary)]
}

export const GUIDE_PAGES: GuidePage[] = [
  {
    slug: 'about',
    title: 'What is sat-orbit? A free 3D satellite and spacecraft tracker',
    description: 'sat-orbit is a free website that shows satellites, spacecraft, planets and landing sites on a 3D map. What it can do, where its data comes from and how accurate it is.',
    heading: 'What is sat-orbit?',
    image: { file: 'saturn.webp', alt: 'Saturn with its rings and moons in sat-orbit' },
    open: { label: 'Open sat-orbit', query: 'sat=25544' },
    body: `<p>sat-orbit is a free website that shows where satellites and spacecraft are, on a 3D map that reaches from Earth’s surface to Voyager 1. It runs in the browser on phones and computers. There is no account, no payment and nothing to install.</p>
<h2>What you can do</h2>
<ul>
<li>Follow more than 1,000 satellites around a 3D globe, including the <a href="../space-station/">International Space Station</a>, Hubble, Tiangong, GPS and weather satellites.</li>
<li>See when a satellite next passes over your location in the coming 24 hours, where to look, and whether it will be sunlit in a dark sky.</li>
<li>Visit <a href="../deep-space/">spacecraft far from Earth</a>, such as Voyager 1 and 2, the James Webb Space Telescope, Parker Solar Probe and the Mars orbiters.</li>
<li>Fly to the <a href="../planets/">planets, dwarf planets and larger moons</a> as 3D globes.</li>
<li>Stand over the landing sites on the <a href="../moon-landings/">Moon</a>, <a href="../mars-landings/">Mars</a>, and <a href="../venus-landings/">Venus and Titan</a>.</li>
<li>Move time forwards or backwards and watch the orbits change.</li>
</ul>
<h2>How accurate is it?</h2>
<p>Positions are calculated, not received live from the satellites. For Earth satellites, sat-orbit takes published orbital elements (TLEs) from CelesTrak and works out the position with the standard SGP4 model. That is usually good to a few kilometres when the elements are fresh, and gets worse as they age or when a satellite fires its engines. The app shows the age of the elements and marks those older than three days.</p>
<p>Spacecraft beyond Earth orbit follow the trajectories published by NASA JPL’s Horizons system.</p>
<h2>Where the data comes from</h2>
<ul>
<li>Satellite orbits: <a href="https://celestrak.org/">CelesTrak</a></li>
<li>Spacecraft and planet positions: <a href="https://ssd.jpl.nasa.gov/horizons/">NASA JPL Horizons</a></li>
<li>Spacecraft size, mass and operator: <a href="https://discosweb.esoc.esa.int/">ESA DISCOSweb</a></li>
<li>Photos: NASA Image and Video Library and Wikimedia Commons</li>
</ul>
<h2>What it doesn’t do</h2>
<p>sat-orbit doesn’t list every object in orbit: most Starlink satellites and most debris are left out. It is an independent project, not run by NASA, ESA or any satellite operator, and shouldn’t be used for navigation or collision warnings.</p>
<p>The source code is on <a href="https://github.com/OrbiterToad/sat-orbit">GitHub</a>.</p>`,
  },
  {
    slug: 'space-station',
    title: 'Where is the Space Station now, and when can I see it? | sat-orbit',
    description: 'See where the International Space Station is right now on a 3D globe, and find out when it next flies over you and whether you will be able to see it.',
    heading: 'Where is the Space Station, and when can I see it?',
    image: { file: 'space-station.webp', alt: 'The International Space Station above Earth in sat-orbit' },
    open: { label: 'See the Space Station now', query: 'sat=25544' },
    body: `<p>The International Space Station circles Earth about every 93 minutes, some 420 km up, at about 7.7 km/s (27,600 km/h). It crosses a continent in minutes, so any written position is out of date at once. The live map shows where it is now, the path it has just flown and where it goes next.</p>
<h2>When does it fly over me?</h2>
<ol>
<li>${view('sat=25544', 'Open the Space Station in sat-orbit')}.</li>
<li>Open the Passes tab and choose “Use my location”, pick a spot on the map or type coordinates.</li>
<li>You get every pass in the next 24 hours, with its rise, highest point and set, a chart of its path across the sky, and whether it can be seen.</li>
</ol>
<p>You can set a reminder or add a pass to your calendar. Your location is saved only in your browser. The server uses it to work out the passes and doesn’t save it.</p>
<h2>Why can I see it on some passes and not on others?</h2>
<p>The station doesn’t shine by itself. You see sunlight reflected from it, so two things must be true at once: your sky is dark, and the station, high above you, is still in sunlight. That happens in the hours after sunset and before sunrise. In the middle of the night it is usually in Earth’s shadow, and by day the sky is too bright.</p>
<p>It looks like a very bright star that moves steadily and doesn’t blink. A pass takes a few minutes. The higher it climbs above your horizon, the closer and brighter it is.</p>
<h2>Which places does it fly over?</h2>
<p>Its orbit is tilted 51.6° to the equator, so it passes directly overhead only between about 52° north and 52° south. From somewhat farther north or south you can still see it low in the sky.</p>
<h2>Other satellites you can spot by eye</h2>
<p>China’s ${view('sat=48274', 'Tiangong space station')} and the ${view('sat=20580', 'Hubble Space Telescope')} are bright enough too. Hubble’s orbit is tilted only 28.5°, so it is best seen from the tropics and subtropics.</p>`,
  },
  {
    slug: 'deep-space',
    title: 'Where are Voyager 1, James Webb and other deep-space probes? | sat-orbit',
    description: 'Where Voyager 1 and 2, the James Webb Space Telescope, New Horizons, Parker Solar Probe and other spacecraft are now, whether they still work, and a 3D map of each.',
    heading: 'Where are Voyager, James Webb and the other deep-space probes?',
    image: { file: 'voyager-1.webp', alt: 'Voyager 1 up close in sat-orbit' },
    open: { label: 'Fly to Voyager 1', query: 'far=deep:-31' },
    body: `<p>Voyager 1 is the farthest spacecraft from Earth. In December 2026 it was about 26 billion km away, 174 times the distance from Earth to the Sun, and its radio signal took about 24 hours to arrive. Each link below opens that spacecraft on a 3D map with its distance right now.</p>
${craftTable('Leaving the solar system', [
    { name: 'Voyager 1', id: -31, launched: '1977', about: 'Flew past Jupiter and Saturn. The first spacecraft to reach interstellar space, in 2012.' },
    { name: 'Voyager 2', id: -32, launched: '1977', about: 'The only spacecraft to have visited Uranus and Neptune. In interstellar space since 2018.' },
    { name: 'Pioneer 10', id: -23, launched: '1972', about: 'The first spacecraft to fly past Jupiter.' },
    { name: 'Pioneer 11', id: -24, launched: '1973', about: 'The first spacecraft to fly past Saturn.' },
    { name: 'New Horizons', id: -98, launched: '2006', about: 'Flew past Pluto in 2015 and the Kuiper Belt object Arrokoth in 2019.' },
  ])}
<h2>Telescopes and solar watchers near Earth</h2>
<p>L1 and L2 are two points about 1.5 million km from Earth, roughly four times as far as the Moon. A spacecraft near them keeps pace with Earth around the Sun. L1 lies towards the Sun, which suits solar observatories. L2 lies on the opposite side, which suits telescopes that need cold and dark.</p>
${craftTable('Around L1 and L2', [
    { name: 'James Webb Space Telescope', id: -170, kind: 'lagrange', launched: '2021', about: 'Infrared telescope circling L2.' },
    { name: 'Euclid', id: -680, kind: 'lagrange', launched: '2023', about: 'ESA telescope mapping galaxies to study dark matter and dark energy, circling L2.' },
    { name: 'Roman Space Telescope', id: -211, kind: 'lagrange', launched: '2026', about: 'NASA telescope with a wide field of view, circling L2.' },
    { name: 'SOHO', id: -21, kind: 'lagrange', launched: '1995', about: 'Watches the Sun from L1.' },
  ])}
<h2>Travelling between the planets</h2>
${craftTable('On their way or at work', [
    { name: 'Parker Solar Probe', id: -96, launched: '2018', about: 'Flies closer to the Sun than any other spacecraft.' },
    { name: 'Solar Orbiter', id: -144, launched: '2020', about: 'Photographs the Sun, including its poles.' },
    { name: 'BepiColombo', id: -121, launched: '2018', about: 'European and Japanese mission to Mercury.' },
    { name: 'Juno', id: -61, launched: '2011', about: 'Orbits Jupiter from pole to pole.' },
    { name: 'JUICE', id: -28, launched: '2023', about: 'ESA mission on its way to Jupiter’s icy moons.' },
    { name: 'Europa Clipper', id: -159, launched: '2024', about: 'On its way to Jupiter to study the moon Europa, arriving in 2030.' },
    { name: 'Lucy', id: -49, launched: '2021', about: 'Heading for the Trojan asteroids that share Jupiter’s orbit.' },
    { name: 'Psyche', id: -255, launched: '2023', about: 'On its way to the metal-rich asteroid Psyche.' },
    { name: 'Hera', id: -91, launched: '2024', about: 'ESA mission to Dimorphos, the asteroid NASA’s DART hit in 2022.' },
    { name: 'Tesla Roadster', id: -143205, launched: '2018', about: 'The car SpaceX launched on the first Falcon Heavy.' },
  ])}
<p>Positions come from NASA JPL’s Horizons system. For spacecraft that no longer answer, the position is a calculated continuation of their last known path.</p>`,
  },
  {
    slug: 'moon-landings',
    title: 'Moon landing sites on a 3D map: Apollo, Luna, Chang’e and more | sat-orbit',
    description: 'The Apollo landing sites and the main robotic landings on the Moon, with date, coordinates and what happened. Each one opens on a 3D Moon.',
    heading: 'Moon landing sites',
    image: { file: 'apollo-11.webp', alt: 'The Apollo 11 landing site on the 3D Moon in sat-orbit' },
    open: { label: 'Fly to Apollo 11', query: 'far=site:moon-apollo-11' },
    body: `<p>Six crewed missions landed on the Moon, all of them Apollo flights between July 1969 and December 1972. Twelve astronauts walked on it. Robotic landers came before and after, starting with Luna 9 in 1966. Choose a mission to see where it stands on a 3D Moon.</p>
${landingTable('Soft landings on the Moon', siteLandings('moon'))}
<p>This is a selection, not every landing; crashes and deliberate impacts are left out. Coordinates are in degrees, mostly as located in pictures from NASA’s Lunar Reconnaissance Orbiter.</p>`,
  },
  {
    slug: 'mars-landings',
    title: 'Mars landing sites and rovers: list and 3D map | sat-orbit',
    description: 'Where the Mars rovers and landers are, from Mars 3 and Viking to Curiosity, Perseverance and Zhurong, with dates, coordinates and what became of them.',
    heading: 'Mars landing sites and rovers',
    image: { file: 'curiosity.webp', alt: 'The Curiosity rover’s place on the 3D globe of Mars in sat-orbit' },
    open: { label: 'Fly to Curiosity', query: 'far=deep:-76' },
    body: `<p>Six rovers have driven on Mars: Sojourner, Spirit, Opportunity, Curiosity, Perseverance and Zhurong. Two of them, Curiosity and Perseverance, were still working in December 2026. Choose a mission to see where it landed on a 3D Mars.</p>
${landingTable('Landings on Mars', [...siteLandings('mars'), ...HORIZONS_MARS])}
<p>Crashes are left out. The coordinates mark the landing sites; the rovers have since driven on.</p>`,
  },
  {
    slug: 'venus-landings',
    title: 'Venus landing sites, and Huygens on Titan | sat-orbit',
    description: 'The Soviet Venera and Vega landers on Venus and ESA’s Huygens probe on Titan: dates, coordinates and how long each one survived, on 3D globes.',
    heading: 'Landings on Venus and Titan',
    image: { file: 'saturn.webp', alt: 'Saturn, whose moon Titan the Huygens probe landed on, in sat-orbit' },
    open: { label: 'Fly to Venera 13', query: 'far=site:venus-venera-13' },
    body: `<p>The surface of Venus is about 464 °C hot, under a crushing atmosphere. No lander there has worked for much longer than two hours. Every one in this list was Soviet, and nothing has landed since Vega 2 in 1985.</p>
${landingTable('Landings on Venus', siteLandings('venus'))}
<p>These sites are known only to within about 150 km, from radio tracking during the descent.</p>
<h2>Titan</h2>
<p>Saturn’s largest moon is the most distant world anything has landed on.</p>
${landingTable('Landing on Titan', siteLandings('titan'))}`,
  },
  {
    slug: 'planets',
    title: 'Planets, dwarf planets and moons in 3D, with key facts | sat-orbit',
    description: 'Fly to the planets, four dwarf planets and the larger moons as 3D globes. Size, day length, year and number of moons of each, side by side.',
    heading: 'Planets, dwarf planets and moons',
    image: { file: 'saturn.webp', alt: 'Saturn with its rings and moons in sat-orbit' },
    open: { label: 'Fly to Saturn', query: 'far=planet:saturn' },
    body: `<p>sat-orbit places the planets where they are today and turns them at their real rate, with maps made from spacecraft pictures. Choose one to fly there.</p>
${table('Planets', ['Planet', 'Diameter', 'One turn', 'One year', 'Moons', 'About'], PLANETS.map(bodyRow))}
${table('Dwarf planets', ['Dwarf planet', 'Diameter', 'One turn', 'One year', 'Moons', 'About'], DWARFS.map(bodyRow))}
${table('Moons', ['Moon', 'Orbits', 'Diameter', 'One orbit', 'About'], MOONS.flatMap(([planet, moons]) => moons.map(moonRow(planet))))}
<p>Diameters are at the equator. One turn is measured against the stars, not the Sun. Sources: <a href="https://nssdc.gsfc.nasa.gov/planetary/factsheet/">NASA Planetary Fact Sheet</a> and <a href="https://ssd.jpl.nasa.gov/planets/phys_par.html">JPL Solar System Dynamics</a>. Moon counts are confirmed moons as of March 2026.</p>`,
  },
]
