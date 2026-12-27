/**
 * Friendly names for far spacecraft. JPL Horizons names objects by their official or engineering
 * designation ("Mars Science Laboratory", "ExoMars16 TGO", "EscaPADE STAGE"); the app shows the name
 * people know, everywhere (catalogue, header, labels, share links). The Horizons name stays searchable.
 */
const FRIENDLY_NAMES: Record<number, string> = {
  [-9]: 'ESCAPADE Blue',
  [-10]: 'ESCAPADE Gold',
  [-37]: 'Hayabusa2',
  [-62]: 'Hope (Emirates Mars Mission)',
  [-64]: 'OSIRIS-APEX',
  [-76]: 'Curiosity',
  [-85]: 'Lunar Reconnaissance Orbiter',
  [-121]: 'BepiColombo',
  [-143]: 'ExoMars Trace Gas Orbiter',
  [-152]: 'Chandrayaan-2',
  [-176]: 'GRAIL Delta II upper stage',
  [-189]: 'InSight',
  [-211]: 'Nancy Grace Roman Space Telescope',
  [-489]: 'Planck',
  [-231]: 'SOLAR-1',
  [-486]: 'Herschel',
  [-490]: 'Lucy Centaur upper stage',
  [-610]: 'Juno Centaur upper stage',
  [-40000]: 'Clementine',
  [-143205]: 'Tesla Roadster',
  [-149498]: 'DART Falcon 9 upper stage',
  [-1100533]: 'Roman Falcon Heavy upper stage',
  [-9901495]: 'ESCAPADE New Glenn upper stage',
}

export const friendlyFarName = (id: number, horizonsName: string) => FRIENDLY_NAMES[id] ?? horizonsName

/** Swap in friendly names, keeping the Horizons name as a search alias. */
export function withFriendlyNames<T extends { id: number; name: string; aliases: string }>(list: T[]): T[] {
  return list.map((item) => {
    const name = friendlyFarName(item.id, item.name)
    return name === item.name ? item : { ...item, name, aliases: [item.aliases, item.name].filter(Boolean).join(' ') }
  })
}
