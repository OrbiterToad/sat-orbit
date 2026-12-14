import type { Satellite } from '../satelliteSearch'
import { noradId, objectKind, orbitCategory, orbitTags, tleAge, type TleRecord } from './elements'

/**
 * The hourly "Refresh CelesTrak catalogue" workflow publishes the backend's TLE cache to the
 * `orbital-data` branch. GitHub serves it with CORS, so the browser can read the same orbital
 * elements the backend uses without waiting for the backend to wake up.
 */
const snapshotUrl = import.meta.env.VITE_TLE_SNAPSHOT_URL ||
  'https://raw.githubusercontent.com/OrbiterToad/sat-orbit/orbital-data/tle_catalog.json'
const storageKey = 'sat-orbit.tle-snapshot'
const fetchTimeoutMs = 8000

// Mirrors backend MISSION_COLLECTION_GROUPS / SAMPLE_COLLECTIONS for the groups the snapshot carries.
const sampleCollections: Record<number, Satellite['mission_collections']> = {
  25544: ['stations'], 33591: ['weather'], 49260: ['earth-observation'], 25994: ['earth-observation'], 32783: ['earth-observation'],
}

export type TleSnapshot = {
  records: Map<number, TleRecord>
  navigationIds: Set<number>
  /** When this browser last fetched the snapshot. */
  fetchedAt: string
  /** True when the network copy failed and a copy saved on an earlier visit is in use. */
  fromStorage: boolean
}

type Stored = { fetchedAt: string; records: TleRecord[]; navigationIds: number[] }

function parse(payload: unknown): Omit<Stored, 'fetchedAt'> | null {
  if (!payload || typeof payload !== 'object') return null
  const { records, groups } = payload as { records?: unknown; groups?: Record<string, { ids?: number[] }> }
  if (!Array.isArray(records)) return null
  const valid = records.filter((record): record is TleRecord => typeof record?.name === 'string' &&
    typeof record.line1 === 'string' && record.line1.length === 69 && typeof record.line2 === 'string' && record.line2.length === 69)
    .map(({ name, line1, line2, is_demo }) => ({ name, line1, line2, is_demo: Boolean(is_demo) }))
  return valid.length ? { records: valid, navigationIds: groups?.['gps-ops']?.ids ?? [] } : null
}

function toSnapshot(stored: Stored, fromStorage: boolean): TleSnapshot {
  return {
    records: new Map(stored.records.map((record) => [noradId(record.line1), record])),
    navigationIds: new Set(stored.navigationIds),
    fetchedAt: stored.fetchedAt,
    fromStorage,
  }
}

function readStored(): Stored | null {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Stored | null
    return value && Array.isArray(value.records) && typeof value.fetchedAt === 'string' ? value : null
  } catch {
    return null
  }
}

let pending: Promise<TleSnapshot | null> | null = null

/** Loads the published TLE snapshot once per page, falling back to the copy saved on the last visit. */
export function loadTleSnapshot() {
  pending ??= (async () => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), fetchTimeoutMs)
    try {
      const response = await fetch(snapshotUrl, { signal: controller.signal })
      const parsed = response.ok ? parse(await response.json()) : null
      if (parsed) {
        const stored = { ...parsed, fetchedAt: new Date().toISOString() }
        try {
          localStorage.setItem(storageKey, JSON.stringify(stored))
        } catch {
          // Storage full or blocked: the next visit fetches again.
        }
        return toSnapshot(stored, false)
      }
    } catch {
      // Offline or blocked; try the saved copy.
    } finally {
      window.clearTimeout(timer)
    }
    const stored = readStored()
    return stored ? toSnapshot(stored, true) : null
  })()
  return pending
}

/** Catalogue entries in the same shape as GET /api/satellites, for the chosen data source. */
export function snapshotCatalogue(snapshot: TleSnapshot, source: string): Satellite[] {
  const entries: Satellite[] = []
  for (const [id, record] of snapshot.records) {
    if (source === 'sample' && !record.is_demo) continue
    const age = tleAge(record.line1)
    const collections = [...(snapshot.navigationIds.has(id) ? ['navigation' as const] : []), ...(sampleCollections[id] ?? [])]
    entries.push({
      id, norad_id: id, name: record.name.trim(), category: orbitCategory(record.line2), orbit_tags: orbitTags(record.line2),
      mission_collections: collections, object_kind: objectKind(record.name),
      tle_epoch: age.epoch.toISOString(), tle_age_hours: age.hours, tle_stale: age.stale, is_demo: record.is_demo,
    })
  }
  return entries
}

/** The orbital elements for one satellite, honouring the data source the way the backend does. */
export function snapshotRecord(snapshot: TleSnapshot, id: number, source: string) {
  const record = snapshot.records.get(id)
  if (!record || (source === 'sample' && !record.is_demo) || (source === 'celestrak' && record.is_demo)) return null
  return record
}
