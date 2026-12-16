/**
 * Tidy display names for Earth satellites. CelesTrak names everything in capitals ("ATLAS CENTAUR 2",
 * "CARTOSAT-2A"), while far spacecraft use normal casing, so the catalogue looked inconsistent.
 * This turns plain words into Title Case and keeps acronyms, designators and codes as they are
 * ("GPS BIIR-2 (PRN 13)", "SL-16 R/B", "NOAA 19"). The raw CelesTrak name stays in the data, so
 * search and the About tab's "Name in the TLE" still use it.
 */

/** Acronyms of four or more letters that would otherwise read as words. Short words (3 letters or fewer) stay capitals anyway. */
const ACRONYMS = new Set([
  'AEHF', 'ALOS', 'BRITE', 'CALIPSO', 'COSMO', 'CYGNSS', 'DMSP', 'EGNOS', 'EUMETSAT', 'GAGAN', 'GLONASS', 'GOES',
  'GOSAT', 'GRACE', 'GSAT', 'BSAT', 'HXMT', 'IGSO', 'INSAT', 'IRNSS', 'ISIS', 'IXPE', 'JCSAT', 'JPSS', 'KOMPSAT',
  'MEASAT', 'MUOS', 'NASA', 'NAVIC', 'NISAR', 'NOAA', 'NROL', 'OSCAR', 'PRSC', 'QZSS', 'SAOCOM', 'SBIRS', 'SDCM',
  'SERT', 'SMAP', 'SWOT', 'TDRS', 'TEMPO', 'TESS', 'TIROS', 'TROPICS', 'TUBSAT', 'WAAS', 'ARSAT', 'ASTEX', 'ADEOS',
  'ORBCOMM', 'SPOT', 'BIIA', 'BIIF', 'BIII', 'BIIR', 'BIIRM', 'CSES', 'DAMPE', 'EDRS', 'GCOM', 'GLAST', 'HYSIS', 'IRIS',
  'LAPAN', 'LDPE', 'SARAL', 'SMILE', 'SMOS', 'SORCE', 'SWAS', 'THEOS', 'TIMED', 'XRISM', 'ASNARO', 'STSAT',
])

/** Short words that are ordinary words, not acronyms. */
const SHORT_WORDS = new Map([['ONE', 'One'], ['SKY', 'Sky'], ['SAT', 'Sat'], ['NEW', 'New'], ['SUN', 'Sun'], ['SEA', 'Sea']])

/** Brand names with capitals inside the word. */
const SPECIAL = new Map(Object.entries({
  ASIASAT: 'AsiaSat', APSTAR: 'APStar', BEIDOU: 'BeiDou', BLUEBIRD: 'BlueBird', CHINASAT: 'ChinaSat', CLOUDSAT: 'CloudSat',
  COMSATBW: 'COMSATBw', DIRECTV: 'DirecTV', DUBAISAT: 'DubaiSat', ECHOSTAR: 'EchoStar', GEOEYE: 'GeoEye', ICESAT: 'ICESat',
  KAZEOSAT: 'KazEOSat', KAZSAT: 'KazSat', METOP: 'MetOp', NUSTAR: 'NuSTAR', NUVIEW: 'NuView', ONEWEB: 'OneWeb',
  ORBVIEW: 'OrbView', SAUDISAT: 'SaudiSat', SKYMED: 'SkyMed', SKYSAT: 'SkySat', SPACEMOBILE: 'SpaceMobile',
  VIASAT: 'ViaSat', WORLDVIEW: 'WorldView', ASTROSAT: 'AstroSat', SIRIUSXM: 'SiriusXM', SEASTAR: 'SeaStar',
  KAZSTSAT: 'KazSTSat', NEOSSAT: 'NEOSSat', SRMSAT: 'SRMSat', STPSAT: 'STPSat', TERRASAR: 'TerraSAR',
}))

const ROMAN = /^(?=[IVXL]+$)L?X{0,3}(IX|IV|V?I{0,3})$/

function tidyWord(word: string) {
  if (SPECIAL.has(word)) return SPECIAL.get(word)!
  if (SHORT_WORDS.has(word)) return SHORT_WORDS.get(word)!
  if (word.length <= 3 || /\d/.test(word) || ACRONYMS.has(word) || ROMAN.test(word) || !/[AEIOUY]/.test(word)) return word
  return word[0] + word.slice(1).toLowerCase()
}

/** "ATLAS CENTAUR 2" → "Atlas Centaur 2". Names that already have lower-case letters are left alone. */
export function tidyName(name: string) {
  if (/[a-z]/.test(name)) return name
  return name.replace(/\s+/g, ' ').trim().replace(/[A-Z][A-Z0-9]*/g, tidyWord)
}
