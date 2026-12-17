/**
 * The site's satellite mark (same drawing as public/favicon.svg, without its tile,
 * because the header's .brand-mark already draws the tile).
 */
export function BrandIcon() {
  const gold = '#e2b867'
  const blue = '#5b84f0'
  const gap = '#17232e'
  // 80% of the tile, so it fits the 36 px desktop tile and the 30 px phone tile.
  return <svg width="80%" height="80%" viewBox="0 0 64 64" aria-hidden="true">
    <g transform="rotate(-40 32 32)">
      <rect x="16" y="30.5" width="32" height="3" fill={gold}/>
      <rect x="3" y="25" width="15" height="14" rx="1.5" fill={blue}/>
      <path d="M8 25v14M13 25v14M3 32h15" stroke={gap} strokeWidth="1.4"/>
      <rect x="46" y="25" width="15" height="14" rx="1.5" fill={blue}/>
      <path d="M51 25v14M56 25v14M46 32h15" stroke={gap} strokeWidth="1.4"/>
      <rect x="24" y="24" width="16" height="17" rx="3" fill={gold}/>
      <path d="M21.5 19 Q32 28 42.5 19 Z" fill={gold}/>
      <path d="M32 23v-6" stroke={gold} strokeWidth="2"/>
      <circle cx="32" cy="16" r="2.2" fill={gold}/>
    </g>
  </svg>
}
