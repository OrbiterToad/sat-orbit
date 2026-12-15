/**
 * Facts shown when a circled star is clicked, keyed by the name in starCatalogue.ts.
 * `id` is the star's SIMBAD identifier (Bayer letter or Gliese number), used both as the short
 * designation and for the SIMBAD link. `wiki` is the English Wikipedia article title.
 * Sources: SIMBAD (CDS, Strasbourg) for spectral types and Wikipedia for the notes.
 */
export type StarFacts = {
  id: string
  constellation: string
  spectralType: string
  about: string
  wiki: string
}

export const STAR_FACTS: Record<string, StarFacts> = {
  Sirius: { id: 'alf CMa', constellation: 'Canis Major', spectralType: 'A1V', wiki: 'Sirius',
    about: 'The brightest star in the night sky: a white star about twice the Sun’s mass, orbited by a faint white dwarf, Sirius B.' },
  Canopus: { id: 'alf Car', constellation: 'Carina', spectralType: 'A9II', wiki: 'Canopus',
    about: 'The second-brightest star, a bright giant about 10,000 times as luminous as the Sun. Many spacecraft use it as a reference to keep their orientation.' },
  'Alpha Centauri': { id: 'alf Cen', constellation: 'Centaurus', spectralType: 'G2V + K1V', wiki: 'Alpha_Centauri',
    about: 'The nearest star system to the Sun: two Sun-like stars that orbit each other every 80 years, with the red dwarf Proxima Centauri far out.' },
  Arcturus: { id: 'alf Boo', constellation: 'Boötes', spectralType: 'K1.5III', wiki: 'Arcturus',
    about: 'An orange giant about 25 times the Sun’s width, and the brightest star north of the celestial equator. Follow the arc of the Plough’s handle to find it.' },
  Vega: { id: 'alf Lyr', constellation: 'Lyra', spectralType: 'A0V', wiki: 'Vega',
    about: 'A young white star that long served as the zero point of the magnitude scale. One corner of the Summer Triangle, with Altair and Deneb.' },
  Capella: { id: 'alf Aur', constellation: 'Auriga', spectralType: 'G3III + G8III', wiki: 'Capella',
    about: 'Two yellow giant stars orbiting each other every 104 days, with a faint pair of red dwarfs farther out.' },
  Rigel: { id: 'bet Ori', constellation: 'Orion', spectralType: 'B8Ia', wiki: 'Rigel',
    about: 'A blue-white supergiant marking Orion’s foot, around 100,000 times as luminous as the Sun.' },
  Procyon: { id: 'alf CMi', constellation: 'Canis Minor', spectralType: 'F5IV-V', wiki: 'Procyon',
    about: 'A yellow-white star with a white dwarf companion. With Sirius and Betelgeuse it forms the Winter Triangle.' },
  Achernar: { id: 'alf Eri', constellation: 'Eridanus', spectralType: 'B6Vep', wiki: 'Achernar',
    about: 'A hot blue star that spins so fast it is about a third wider at its equator than from pole to pole.' },
  Betelgeuse: { id: 'alf Ori', constellation: 'Orion', spectralType: 'M1-2Ia-ab', wiki: 'Betelgeuse',
    about: 'A red supergiant near the end of its life. Put in place of the Sun, it would reach past the orbit of Mars. It dimmed visibly in 2019–2020.' },
  Hadar: { id: 'bet Cen', constellation: 'Centaurus', spectralType: 'B1III', wiki: 'Beta_Centauri',
    about: 'A system of three hot blue stars. With Alpha Centauri it forms the Pointers that lead to the Southern Cross.' },
  Altair: { id: 'alf Aql', constellation: 'Aquila', spectralType: 'A7V', wiki: 'Altair',
    about: 'A white star that turns once in about 9 hours, so fast it is visibly flattened. One corner of the Summer Triangle.' },
  Acrux: { id: 'alf Cru', constellation: 'Crux', spectralType: 'B0.5IV + B1V', wiki: 'Acrux',
    about: 'The brightest star of the Southern Cross, a multiple system of hot blue stars. It is on the flag of Brazil.' },
  Aldebaran: { id: 'alf Tau', constellation: 'Taurus', spectralType: 'K5III', wiki: 'Aldebaran',
    about: 'An orange giant marking the eye of the Bull. It seems part of the Hyades cluster but is less than half as far away.' },
  Antares: { id: 'alf Sco', constellation: 'Scorpius', spectralType: 'M1.5Iab-Ib', wiki: 'Antares',
    about: 'A red supergiant at the heart of the Scorpion. Its name means “rival of Mars”, after its colour.' },
  Spica: { id: 'alf Vir', constellation: 'Virgo', spectralType: 'B1III-IV + B2V', wiki: 'Spica',
    about: 'Two hot blue stars orbiting each other every four days, so close that their pull stretches both into egg shapes.' },
  Pollux: { id: 'bet Gem', constellation: 'Gemini', spectralType: 'K0III', wiki: 'Pollux_(star)',
    about: 'An orange giant, the brighter of the Gemini twins, with a giant planet named Thestias.' },
  Fomalhaut: { id: 'alf PsA', constellation: 'Piscis Austrinus', spectralType: 'A3V', wiki: 'Fomalhaut',
    about: 'A young white star surrounded by a wide ring of dust and debris, imaged by Hubble and the James Webb Space Telescope.' },
  Deneb: { id: 'alf Cyg', constellation: 'Cygnus', spectralType: 'A2Ia', wiki: 'Deneb',
    about: 'A white supergiant and one of the most luminous stars visible to the eye, the tail of the Swan and a corner of the Summer Triangle. Its distance is uncertain.' },
  Mimosa: { id: 'bet Cru', constellation: 'Crux', spectralType: 'B0.5III', wiki: 'Beta_Crucis',
    about: 'A blue giant, the second-brightest star of the Southern Cross.' },
  Regulus: { id: 'alf Leo', constellation: 'Leo', spectralType: 'B8IVn', wiki: 'Regulus',
    about: 'The heart of the Lion, a fast-spinning hot star in a system of four. It sits almost on the ecliptic, so the Moon often passes in front of it.' },
  Adhara: { id: 'eps CMa', constellation: 'Canis Major', spectralType: 'B2II', wiki: 'Epsilon_Canis_Majoris',
    about: 'A blue bright giant. About 4.7 million years ago it passed within 34 light-years and was the brightest star in our sky.' },
  Castor: { id: 'alf Gem', constellation: 'Gemini', spectralType: 'A1V + A2Vm', wiki: 'Castor_(star)',
    about: 'Six stars in one: three pairs orbiting each other. One of the Gemini twins.' },
  Shaula: { id: 'lam Sco', constellation: 'Scorpius', spectralType: 'B2IV', wiki: 'Lambda_Scorpii',
    about: 'The sting in the Scorpion’s tail, a multiple system of hot blue stars.' },
  Bellatrix: { id: 'gam Ori', constellation: 'Orion', spectralType: 'B2III', wiki: 'Bellatrix',
    about: 'A hot blue giant marking one of Orion’s shoulders, opposite Betelgeuse.' },
  'Alnilam (Orion’s Belt)': { id: 'eps Ori', constellation: 'Orion', spectralType: 'B0Ia', wiki: 'Alnilam',
    about: 'The middle star of Orion’s Belt, a blue supergiant hundreds of thousands of times as luminous as the Sun.' },
  Dubhe: { id: 'alf UMa', constellation: 'Ursa Major', spectralType: 'K0III', wiki: 'Dubhe',
    about: 'An orange giant at the front of the Plough (Big Dipper). With Merak it points the way to Polaris.' },
  Alkaid: { id: 'eta UMa', constellation: 'Ursa Major', spectralType: 'B3V', wiki: 'Alkaid',
    about: 'A hot blue star at the end of the Plough’s handle.' },
  Polaris: { id: 'alf UMi', constellation: 'Ursa Minor', spectralType: 'F7Ib', wiki: 'Polaris',
    about: 'The North Star. It lies within a degree of the north celestial pole, so it barely moves as the sky turns. A pulsating Cepheid supergiant.' },
  'Proxima Centauri': { id: 'GJ 551', constellation: 'Centaurus', spectralType: 'M5.5Ve', wiki: 'Proxima_Centauri',
    about: 'The nearest known star to the Sun, a small red dwarf with at least two planets. Proxima b orbits in its habitable zone. Too faint to see without a telescope.' },
  "Barnard's Star": { id: 'GJ 699', constellation: 'Ophiuchus', spectralType: 'M4V', wiki: "Barnard's_Star",
    about: 'The star with the fastest motion across our sky: it moves the width of the Moon in about 180 years. Four small planets were found around it in 2024–2025.' },
  'Wolf 359': { id: 'GJ 406', constellation: 'Leo', spectralType: 'M6V', wiki: 'Wolf_359',
    about: 'One of the smallest and faintest stars near the Sun, a red dwarf that often flares.' },
  'Lalande 21185': { id: 'GJ 411', constellation: 'Ursa Major', spectralType: 'M2V', wiki: 'Lalande_21185',
    about: 'The brightest red dwarf in the northern sky, just too faint for the naked eye, with at least two known planets.' },
  'Luyten 726-8': { id: 'GJ 65', constellation: 'Cetus', spectralType: 'M5.5Ve + M6Ve', wiki: 'Luyten_726-8',
    about: 'A pair of red dwarfs. The fainter one, UV Ceti, is the prototype of flare stars and can brighten sharply within minutes.' },
  'Ross 154': { id: 'GJ 729', constellation: 'Sagittarius', spectralType: 'M3.5Ve', wiki: 'Ross_154',
    about: 'A young red dwarf that flares often.' },
  'Epsilon Eridani': { id: 'eps Eri', constellation: 'Eridanus', spectralType: 'K2V', wiki: 'Epsilon_Eridani',
    about: 'A young star a little smaller than the Sun, with dust belts and a Jupiter-like planet. One of the two targets of the first SETI search, Project Ozma, in 1960.' },
  '61 Cygni': { id: '61 Cyg', constellation: 'Cygnus', spectralType: 'K5V + K7V', wiki: '61_Cygni',
    about: 'A pair of orange dwarfs, and the first star to have its distance measured, by Friedrich Bessel in 1838.' },
  'Tau Ceti': { id: 'tau Cet', constellation: 'Cetus', spectralType: 'G8V', wiki: 'Tau_Ceti',
    about: 'A Sun-like star visible to the naked eye, with candidate planets and a heavy debris disc. The other target of Project Ozma.' },
  'Epsilon Indi': { id: 'eps Ind', constellation: 'Indus', spectralType: 'K5V', wiki: 'Epsilon_Indi',
    about: 'An orange dwarf with a pair of brown dwarfs and a cold giant planet, Epsilon Indi Ab, imaged by the James Webb Space Telescope in 2024.' },
}

const GREEK: Record<string, string> = {
  alf: 'α', bet: 'β', gam: 'γ', del: 'δ', eps: 'ε', zet: 'ζ', eta: 'η', the: 'θ', iot: 'ι', kap: 'κ', lam: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', omi: 'ο', pi: 'π', rho: 'ρ', sig: 'σ', tau: 'τ', ups: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', ome: 'ω',
}

/** "alf CMa" → "α CMa"; Gliese and Flamsteed numbers stay as they are. */
export function displayDesignation(id: string) {
  const [first, ...rest] = id.split(' ')
  return GREEK[first] ? [GREEK[first], ...rest].join(' ') : id
}

/** The colour a star of this spectral class shows, for the dot beside its type. */
export function spectralColour(spectralType: string) {
  switch (spectralType[0]) {
    case 'O': case 'B': return { colour: '#9bb8ff', name: 'Blue-white' }
    case 'A': return { colour: '#d8e4ff', name: 'White' }
    case 'F': return { colour: '#f6f2e4', name: 'Yellow-white' }
    case 'G': return { colour: '#ffe9a8', name: 'Yellow' }
    case 'K': return { colour: '#ffc178', name: 'Orange' }
    default: return { colour: '#ff9466', name: 'Red' }
  }
}

/** How a star of this apparent magnitude can be seen from a dark site. */
export function visibilityNote(magnitude: number) {
  if (magnitude < 6) return 'Visible to the naked eye'
  if (magnitude < 9.5) return 'Needs binoculars'
  return 'Needs a telescope'
}
