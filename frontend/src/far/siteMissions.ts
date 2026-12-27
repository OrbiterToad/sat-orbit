/**
 * Mission facts for the fixed landing sites in surfaceSites.ts, shown in the side panel the way ESA DISCOS
 * facts are shown for satellites. DISCOS and Horizons don't cover these craft, so the facts are kept by hand
 * from agency mission pages (NASA NSSDCA, ESA, ISRO, JAXA, CNSA) and the linked Wikipedia articles.
 * Keyed by the site's name in surfaceSites.ts.
 */
export type SiteMission = {
  /** Who built and ran it. */
  operator: string
  /** Programme or mission it belongs to. */
  mission: string
  /** Launch date (UTC), YYYY-MM-DD. */
  launched: string
  /** Crew who walked on the surface, for crewed landings. */
  crew?: string
  /** The lander's or rover's own name, when it differs from the site's name. */
  craft?: string
  /** One sentence on how the surface mission went and ended. */
  status: string
  /** English Wikipedia article title, for the mission summary. */
  wiki: string
}

const USSR = 'Soviet Union (Lavochkin)'
const CLPS = 'NASA Commercial Lunar Payload Services'

export const SITE_MISSIONS: Record<string, SiteMission> = {
  // Moon
  'Luna 9': { operator: USSR, mission: 'Luna programme', launched: '1966-01-31', status: 'Sent pictures for three days, until its batteries ran out on 6 February 1966.', wiki: 'Luna 9' },
  'Surveyor 1': { operator: 'NASA (JPL)', mission: 'Surveyor programme', launched: '1966-05-30', status: 'Sent over 11,000 pictures; last contact in January 1967.', wiki: 'Surveyor 1' },
  'Surveyor 3': { operator: 'NASA (JPL)', mission: 'Surveyor programme', launched: '1967-04-17', status: 'First to dig into the lunar soil; last contact in May 1967.', wiki: 'Surveyor 3' },
  'Apollo 11': { operator: 'NASA', mission: 'Apollo programme', launched: '1969-07-16', craft: 'Lunar Module Eagle', crew: 'Neil Armstrong, Buzz Aldrin', status: 'About 21 hours on the surface; the crew returned to Earth on 24 July 1969.', wiki: 'Apollo 11' },
  'Apollo 12': { operator: 'NASA', mission: 'Apollo programme', launched: '1969-11-14', craft: 'Lunar Module Intrepid', crew: 'Pete Conrad, Alan Bean', status: 'About 31 hours on the surface; the crew returned to Earth on 24 November 1969.', wiki: 'Apollo 12' },
  'Luna 16': { operator: USSR, mission: 'Luna programme', launched: '1970-09-12', status: 'Brought 101 g of lunar soil back to Earth on 24 September 1970.', wiki: 'Luna 16' },
  'Lunokhod 1': { operator: USSR, mission: 'Luna programme (Luna 17)', launched: '1970-11-10', status: 'Drove about 10.5 km over ten months; last contact in September 1971.', wiki: 'Lunokhod 1' },
  'Apollo 14': { operator: 'NASA', mission: 'Apollo programme', launched: '1971-01-31', craft: 'Lunar Module Antares', crew: 'Alan Shepard, Edgar Mitchell', status: 'About 33 hours on the surface; the crew returned to Earth on 9 February 1971.', wiki: 'Apollo 14' },
  'Apollo 15': { operator: 'NASA', mission: 'Apollo programme', launched: '1971-07-26', craft: 'Lunar Module Falcon', crew: 'David Scott, James Irwin', status: 'About 67 hours on the surface; the crew returned to Earth on 7 August 1971.', wiki: 'Apollo 15' },
  'Luna 20': { operator: USSR, mission: 'Luna programme', launched: '1972-02-14', status: 'Brought 55 g of highland soil back to Earth on 25 February 1972.', wiki: 'Luna 20' },
  'Apollo 16': { operator: 'NASA', mission: 'Apollo programme', launched: '1972-04-16', craft: 'Lunar Module Orion', crew: 'John Young, Charles Duke', status: 'About 71 hours on the surface; the crew returned to Earth on 27 April 1972.', wiki: 'Apollo 16' },
  'Apollo 17': { operator: 'NASA', mission: 'Apollo programme', launched: '1972-12-07', craft: 'Lunar Module Challenger', crew: 'Eugene Cernan, Harrison Schmitt', status: 'About 75 hours on the surface; the crew returned to Earth on 19 December 1972.', wiki: 'Apollo 17' },
  'Lunokhod 2': { operator: USSR, mission: 'Luna programme (Luna 21)', launched: '1973-01-08', status: 'Drove about 39 km in four months; contact was lost in May 1973.', wiki: 'Lunokhod 2' },
  'Luna 24': { operator: USSR, mission: 'Luna programme', launched: '1976-08-09', status: 'Brought 170 g of soil back to Earth on 22 August 1976.', wiki: 'Luna 24' },
  'Chang’e 3 and Yutu': { operator: 'China National Space Administration', mission: 'Chinese Lunar Exploration Programme', launched: '2013-12-01', status: 'Yutu stopped moving after its second lunar night and was declared ended in 2016.', wiki: 'Chang\'e 3' },
  'Chang’e 4 and Yutu-2': { operator: 'China National Space Administration', mission: 'Chinese Lunar Exploration Programme', launched: '2018-12-07', status: 'Long-lived: CNSA reported the lander and Yutu-2 still working years after landing, relayed via the Queqiao satellite.', wiki: 'Chang\'e 4' },
  'Chang’e 5': { operator: 'China National Space Administration', mission: 'Chinese Lunar Exploration Programme', launched: '2020-11-23', status: 'Its sample capsule landed in Inner Mongolia on 16 December 2020.', wiki: 'Chang\'e 5' },
  'Vikram and Pragyan': { operator: 'ISRO (India)', mission: 'Chandrayaan-3', launched: '2023-07-14', status: 'Worked for one lunar day; put to sleep in September 2023 and never woke up.', wiki: 'Chandrayaan-3' },
  'SLIM': { operator: 'JAXA (Japan)', mission: 'Smart Lander for Investigating Moon', launched: '2023-09-06', status: 'Survived three lunar nights; JAXA ended operations in August 2024.', wiki: 'Smart Lander for Investigating Moon' },
  'Odysseus (IM-1)': { operator: `Intuitive Machines, for ${CLPS}`, mission: 'IM-1', launched: '2024-02-15', status: 'Worked on its side for about a week; ended on 29 February 2024.', wiki: 'IM-1' },
  'Chang’e 6': { operator: 'China National Space Administration', mission: 'Chinese Lunar Exploration Programme', launched: '2024-05-03', status: 'Its sample capsule landed in Inner Mongolia on 25 June 2024.', wiki: 'Chang\'e 6' },
  'Blue Ghost 1': { operator: `Firefly Aerospace, for ${CLPS}`, mission: 'Blue Ghost Mission 1', launched: '2025-01-15', status: 'Worked through a full lunar day; ended on 16 March 2025.', wiki: 'Blue Ghost Mission 1' },
  'Athena (IM-2)': { operator: `Intuitive Machines, for ${CLPS}`, mission: 'IM-2', launched: '2025-02-27', status: 'Lay on its side in a cold crater; ended on 7 March 2025.', wiki: 'IM-2' },
  // Mars
  'Mars 3': { operator: USSR, mission: 'Mars programme', launched: '1971-05-28', status: 'Fell silent about 110 seconds after landing.', wiki: 'Mars 3' },
  'Viking 1': { operator: 'NASA (Langley, JPL)', mission: 'Viking programme', launched: '1975-08-20', status: 'Worked for over six years; last contact in November 1982.', wiki: 'Viking 1' },
  'Viking 2': { operator: 'NASA (Langley, JPL)', mission: 'Viking programme', launched: '1975-09-09', status: 'Worked until its batteries failed in April 1980.', wiki: 'Viking 2' },
  'Pathfinder and Sojourner': { operator: 'NASA (JPL)', mission: 'Mars Pathfinder, Discovery programme', launched: '1996-12-04', craft: 'Carl Sagan Memorial Station, Sojourner rover', status: 'Last contact on 27 September 1997, nearly three months after landing.', wiki: 'Mars Pathfinder' },
  'Beagle 2': { operator: 'UK, carried by ESA’s Mars Express', mission: 'Mars Express', launched: '2003-06-02', status: 'Never made contact; its solar panels did not all unfold.', wiki: 'Beagle 2' },
  'Phoenix': { operator: 'NASA (JPL, University of Arizona)', mission: 'Mars Scout programme', launched: '2007-08-04', status: 'Last contact in November 2008, as the Martian winter set in.', wiki: 'Phoenix (spacecraft)' },
  'Perseverance and Ingenuity': { operator: 'NASA (JPL)', mission: 'Mars 2020', launched: '2020-07-30', status: 'Perseverance is still driving and caching samples; Ingenuity made 72 flights before a rotor broke in January 2024. The marker shows the landing site, not the rover’s current spot.', wiki: 'Perseverance (rover)' },
  'Tianwen-1 and Zhurong': { operator: 'China National Space Administration', mission: 'Tianwen-1', launched: '2020-07-23', status: 'Zhurong went into hibernation in May 2022 and did not wake up.', wiki: 'Zhurong (rover)' },
  // Venus
  'Venera 7': { operator: USSR, mission: 'Venera programme', launched: '1970-08-17', status: 'Sent a faint signal from the surface for about 23 minutes.', wiki: 'Venera 7' },
  'Venera 8': { operator: USSR, mission: 'Venera programme', launched: '1972-03-27', status: 'Sent data from the surface for about 50 minutes.', wiki: 'Venera 8' },
  'Venera 9': { operator: USSR, mission: 'Venera programme', launched: '1975-06-08', status: 'Sent data from the surface for 53 minutes.', wiki: 'Venera 9' },
  'Venera 10': { operator: USSR, mission: 'Venera programme', launched: '1975-06-14', status: 'Sent data from the surface for 65 minutes.', wiki: 'Venera 10' },
  'Venera 11': { operator: USSR, mission: 'Venera programme', launched: '1978-09-09', status: 'Sent data from the surface for 95 minutes.', wiki: 'Venera 11' },
  'Venera 12': { operator: USSR, mission: 'Venera programme', launched: '1978-09-14', status: 'Sent data from the surface for 110 minutes.', wiki: 'Venera 12' },
  'Venera 13': { operator: USSR, mission: 'Venera programme', launched: '1981-10-30', status: 'Sent data from the surface for 127 minutes.', wiki: 'Venera 13' },
  'Venera 14': { operator: USSR, mission: 'Venera programme', launched: '1981-11-04', status: 'Sent data from the surface for 57 minutes.', wiki: 'Venera 14' },
  'Vega 1': { operator: 'Soviet Union, with European partners', mission: 'Vega programme (Venus and Halley’s comet)', launched: '1984-12-15', status: 'The lander touched down; the spacecraft flew on to Halley’s comet in March 1986.', wiki: 'Vega 1' },
  'Vega 2': { operator: 'Soviet Union, with European partners', mission: 'Vega programme (Venus and Halley’s comet)', launched: '1984-12-21', status: 'The lander touched down; the spacecraft flew on to Halley’s comet in March 1986.', wiki: 'Vega 2' },
  // Titan
  'Huygens': { operator: 'ESA, with NASA and ASI', mission: 'Cassini–Huygens', launched: '1997-10-15', status: 'Sent data from Titan’s surface for 72 minutes, relayed by Cassini.', wiki: 'Huygens (spacecraft)' },
}

export const siteMission = (name: string): SiteMission | null => SITE_MISSIONS[name] ?? null
