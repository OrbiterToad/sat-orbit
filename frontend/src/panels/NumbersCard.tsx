const TERMS: [string, string][] = [
  ['SSO', 'Sun-synchronous orbit: it passes over each place at about the same local solar time.'],
  ['PO', 'Polar orbit: it passes near both poles, so it covers almost all of Earth.'],
  ['Stale TLE', 'The orbit data is more than three days old, so the position shown can be off.'],
  ['Inclination', 'Tilt of the orbit relative to the equator of the body it circles.'],
  ['Eccentricity', 'How elongated the orbit is. A circle has a value of 0.'],
  ['Apogee and perigee', 'Estimated altitude at the farthest and closest points of an Earth orbit.'],
  ['Semi-major axis', 'Average distance from the centre of the body it circles.'],
  ['Node drift', 'How fast Earth’s bulge turns the orbit plane. The Sun moves +0.986° a day, so an orbit that matches it is sun-synchronous.'],
  ['Node local time', 'Local solar time where the orbit crosses the equator northbound and southbound, at TLE epoch.'],
  ['Orbit width, height and depth', 'Size of a path around L1 or L2 over ±60 days. Depth is along the Sun–Earth line.'],
  ['Height of a lander', 'Above or below the planet’s mean radius.'],
  ['Day', 'One turn relative to the stars. Diameter is at the equator; gravity and temperature are at the surface or cloud tops.'],
  ['Axial tilt', 'Over 90° means the planet spins backwards.'],
  ['Scale bar', 'Measured at the distance of the object in the centre of the view.'],
]

/** A closed About-tab card explaining the numbers in Selected object, so the panels don't have to. */
export function NumbersCard() {
  return <details className="about-card numbers-card">
    <summary><h3>What the numbers mean</h3></summary>
    <dl>{TERMS.map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}</dl>
  </details>
}
