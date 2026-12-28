/**
 * Most NASA files name their solar cells ("…Solar…", or "shiny_panel" in the JPL set); frames and hinges stay
 * body colour. Shared by the details panel's viewer and the models on the map.
 */
export const isSolarCell = (material: string) => /solar|shiny_panel/i.test(material)
  && !/rail|edge|hinge|bracket|rod|attach|hardware|mount|side|box|pin|metal|trim|connect/i.test(material)

/** Whether a file is repainted in the site's body and panel colours: only when its solar cells are named, or nothing is. */
export const shouldRecolour = (materials: string[], ownColours: boolean) =>
  !ownColours && (materials.some(isSolarCell) || materials.every((name) => !name))
