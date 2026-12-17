import type { FarSelection } from '../far/useFarView'

const link = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer">{text}</a>

/** The About tab's one-line intro for a far spacecraft, view or landing site. */
export function farAboutIntro(far: FarSelection) {
  return far.surfaceSite
    ? 'Landing sites are drawn at their published landing coordinates, on a planet or moon placed by JPL Horizons.'
    : far.deepSpacecraft || far.farSpacecraft ? 'Far spacecraft positions shown here come from JPL Horizons ephemerides, not live telemetry.'
    : 'Planets, moons and far spacecraft in this view are placed by JPL Horizons ephemerides, not live telemetry.'
}

/**
 * The About tab's explanation cards for far spacecraft, L1/L2 and planet views, and landing sites,
 * in place of the satellite cards about TLEs, SGP4 and the ground track.
 */
export function FarAboutCards({ far }: { far: FarSelection }) {
  const site = far.surfaceSite
  const onSurface = site || far.deepSpacecraft?.surface
  // A planet, moon, Lagrange point or overview: no single craft is selected.
  const view = !site && !far.deepSpacecraft && !far.farSpacecraft
  return <>
    <section className="about-card"><h3>How positions work</h3>
      {site
        ? <p>A landing site doesn’t move on its own. It sits at the latitude and longitude published for the landing and turns with its planet or moon, using the IAU WGCCRE 2015 rotation model. The planet or moon itself is placed by NASA JPL’s Horizons ephemerides, so the site is where it would be at the selected time.</p>
        : <p>NASA JPL’s {link('https://ssd.jpl.nasa.gov/horizons/', 'Horizons')} system publishes ephemerides: tables of where a spacecraft, planet or moon is over time, worked out from mission tracking and navigation data. The backend fetches position samples for a window around now, and the app interpolates between samples to place the craft at the selected time. Trajectories are cached and refreshed weekly.</p>}
      {onSurface && !site && <p>Rovers and landers sit still on their planet. Horizons gives the landing spot, and the craft turns with the planet using the IAU WGCCRE 2015 rotation model.</p>}
    </section>
    {view ? <section className="about-card"><h3>Sizes and limits</h3>
      <p>Planets and moons are true-size globes, lit by the Sun and turning at their real rate. From far away they would be too small to see, so each shows as a dot until you fly close. Spacecraft markers are sized for visibility, not to scale.</p>
      <p>Positions outside the loaded Horizons window aren’t shown. Lagrange-point halo loops are idealised shapes, not any spacecraft’s actual path.</p>
    </section> : <section className="about-card"><h3>Marker scale and limits</h3>
      <p>The marker is sized for visibility on your screen. Its size and glow don’t represent the spacecraft’s dimensions or the uncertainty of its position.</p>
      {site
        ? <p>Landing coordinates are as published by each mission, refined for many Moon sites from Lunar Reconnaissance Orbiter images. A rover that drove after landing is shown where it landed, not where it is now.</p>
        : <p>Horizons trajectories are as good as the mission’s latest navigation solution. Future positions are predictions and can shift after a course correction, so times outside the loaded window show no position. There is no ground track: these craft are too far from Earth to pass over a spot on the ground.</p>}
    </section>}
    <section className="about-card"><h3>Data sources</h3>
      <p>{link('https://ssd.jpl.nasa.gov/horizons/', 'JPL Horizons')} supplies the positions of planets, moons and far spacecraft. {site && 'Landing coordinates come from mission publications, and from LRO images for many Moon sites. '}Spacecraft facts come from {link('https://discosweb.esoc.esa.int/', 'ESA DISCOSweb')}; sat-orbit acknowledges ESA’s work maintaining this catalogue. Mission summaries come from Wikipedia, and mission status is checked by hand. NASA’s {link('https://images.nasa.gov/', 'Image and Video Library')} and {link('https://commons.wikimedia.org/', 'Wikimedia Commons')} provide mission photos, loaded only when requested.</p>
    </section>
  </>
}
