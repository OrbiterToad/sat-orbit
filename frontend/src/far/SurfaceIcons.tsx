import type { SurfaceKind } from '../deepSpace'

type IconProps = { size?: number }
const svg = (size: number) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
})

/** A six-wheeled rover with a camera mast, drawn like the lucide icons used elsewhere in the app. */
export function RoverIcon({ size = 16 }: IconProps) {
  return <svg {...svg(size)}>
    <path d="M7 4h4"/>
    <path d="M9 4v7"/>
    <path d="M3 11h16l2 3H3z"/>
    <path d="M5 14v2M12 14v2M19 14v2"/>
    <circle cx="5" cy="18.5" r="2"/>
    <circle cx="12" cy="18.5" r="2"/>
    <circle cx="19" cy="18.5" r="2"/>
  </svg>
}

/** A lander: a body on three splayed legs with a dish on top. */
export function LanderIcon({ size = 16 }: IconProps) {
  return <svg {...svg(size)}>
    <path d="M7 9h10l-1 5H8z"/>
    <path d="M9 14l-4 6M15 14l4 6M12 14v6"/>
    <path d="M3 20h4M17 20h4"/>
    <path d="M12 9V6"/>
    <path d="M9 4a4 4 0 0 0 6 0"/>
  </svg>
}

export function SurfaceIcon({ kind, size }: IconProps & { kind: SurfaceKind }) {
  return kind === 'rover' ? <RoverIcon size={size}/> : <LanderIcon size={size}/>
}

export const surfaceLabel = (kind: SurfaceKind) => kind === 'rover' ? 'Rover' : 'Lander'
