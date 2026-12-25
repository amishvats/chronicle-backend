// Map geometry: a plain lat/long projection of the subcontinent into a 600×700 SVG.

export const MAP_W = 600
export const MAP_H = 700
const PAD = 40
const BOUNDS = { latMax: 35.5, latMin: 7.5, lonMin: 67.5, lonMax: 92 }

export type LatLng = [number, number]
export type Point = [number, number]

export function project([lat, lon]: LatLng): Point {
  return [
    PAD + ((lon - BOUNDS.lonMin) / (BOUNDS.lonMax - BOUNDS.lonMin)) * (MAP_W - PAD * 2),
    PAD + ((BOUNDS.latMax - lat) / (BOUNDS.latMax - BOUNDS.latMin)) * (MAP_H - PAD * 2),
  ]
}

export interface Place {
  name: string
  coord: LatLng
  /** Year it was founded (or became a real town). Missing = already old by 1200. */
  from?: number
  /** Year it was destroyed or abandoned. */
  until?: number
  /** Labelled on the full map; the rest show their name on hover or when zoomed in. */
  major?: boolean
}

/** Historical towns of the subcontinent. Every one can be a home, in the years it existed. */
export const PLACES: Place[] = [
  // northwest
  { name: 'Peshawar', coord: [34.01, 71.58] },
  { name: 'Srinagar', coord: [34.08, 74.8], major: true },
  { name: 'Lahore', coord: [31.55, 74.34], major: true },
  { name: 'Amritsar', coord: [31.63, 74.87], from: 1577 },
  { name: 'Multan', coord: [30.2, 71.47], major: true },
  { name: 'Thatta', coord: [24.75, 67.92] },
  { name: 'Sirhind', coord: [30.64, 76.39] },
  // Gangetic plain
  { name: 'Panipat', coord: [29.39, 76.97] },
  { name: 'Haridwar', coord: [29.95, 78.16] },
  { name: 'Delhi', coord: [28.61, 77.21], major: true },
  { name: 'Mathura', coord: [27.49, 77.67] },
  { name: 'Agra', coord: [27.18, 78.01], major: true },
  { name: 'Fatehpur Sikri', coord: [27.09, 77.66], from: 1571 },
  { name: 'Kannauj', coord: [27.05, 79.92] },
  { name: 'Lucknow', coord: [26.85, 80.95], major: true },
  { name: 'Faizabad', coord: [26.77, 82.14], from: 1730 },
  { name: 'Allahabad', coord: [25.44, 81.85] },
  { name: 'Varanasi', coord: [25.32, 82.97], major: true },
  { name: 'Patna', coord: [25.59, 85.14], major: true },
  { name: 'Kathmandu', coord: [27.71, 85.32] },
  // Bengal and the east
  { name: 'Rajmahal', coord: [25.05, 87.84], from: 1595 },
  { name: 'Gaur', coord: [24.87, 88.13], until: 1575 },
  { name: 'Murshidabad', coord: [24.18, 88.27], from: 1704 },
  { name: 'Hooghly', coord: [22.91, 88.39], from: 1579 },
  { name: 'Calcutta', coord: [22.57, 88.36], from: 1690, major: true },
  { name: 'Dhaka', coord: [23.81, 90.41], major: true },
  { name: 'Sylhet', coord: [24.89, 91.87] },
  { name: 'Chittagong', coord: [22.36, 91.78] },
  { name: 'Guwahati', coord: [26.14, 91.74] },
  { name: 'Cuttack', coord: [20.46, 85.88], major: true },
  { name: 'Puri', coord: [19.81, 85.83] },
  // Rajputana and central India
  { name: 'Ajmer', coord: [26.45, 74.64], major: true },
  { name: 'Amber', coord: [26.99, 75.85] },
  { name: 'Jaipur', coord: [26.91, 75.79], from: 1727 },
  { name: 'Jodhpur', coord: [26.24, 73.02], from: 1459 },
  { name: 'Bikaner', coord: [28.02, 73.31], from: 1488 },
  { name: 'Jaisalmer', coord: [26.92, 70.91] },
  { name: 'Chittor', coord: [24.88, 74.62] },
  { name: 'Udaipur', coord: [24.59, 73.71], from: 1559 },
  { name: 'Gwalior', coord: [26.22, 78.18], major: true },
  { name: 'Orchha', coord: [25.35, 78.64], from: 1531 },
  { name: 'Jhansi', coord: [25.45, 78.57], from: 1613 },
  { name: 'Ujjain', coord: [23.18, 75.78] },
  { name: 'Mandu', coord: [22.35, 75.39] },
  { name: 'Burhanpur', coord: [21.31, 76.23] },
  { name: 'Nagpur', coord: [21.15, 79.09], from: 1702 },
  // Gujarat and the west coast
  { name: 'Ahmedabad', coord: [23.02, 72.57], from: 1411, major: true },
  { name: 'Cambay', coord: [22.31, 72.62] },
  { name: 'Diu', coord: [20.71, 70.98] },
  { name: 'Surat', coord: [21.17, 72.83], major: true },
  { name: 'Bombay', coord: [18.94, 72.84], from: 1534, major: true },
  { name: 'Nashik', coord: [19.99, 73.79] },
  { name: 'Pune', coord: [18.52, 73.86], major: true },
  { name: 'Satara', coord: [17.69, 74.0] },
  { name: 'Kolhapur', coord: [16.7, 74.24] },
  { name: 'Goa', coord: [15.49, 73.82], major: true },
  { name: 'Mangalore', coord: [12.91, 74.86] },
  { name: 'Calicut', coord: [11.25, 75.78], major: true },
  { name: 'Cochin', coord: [9.93, 76.27] },
  { name: 'Quilon', coord: [8.89, 76.61] },
  // Deccan and the south
  { name: 'Daulatabad', coord: [19.94, 75.21] },
  { name: 'Aurangabad', coord: [19.88, 75.34], from: 1610 },
  { name: 'Bidar', coord: [17.91, 77.52] },
  { name: 'Gulbarga', coord: [17.33, 76.83] },
  { name: 'Golconda', coord: [17.38, 78.4] },
  { name: 'Hyderabad', coord: [17.36, 78.47], from: 1591, major: true },
  { name: 'Masulipatnam', coord: [16.19, 81.14] },
  { name: 'Bijapur', coord: [16.83, 75.71], major: true },
  { name: 'Vijayanagara', coord: [15.33, 76.46], from: 1336, until: 1565, major: true },
  { name: 'Mysore', coord: [12.3, 76.64], major: true },
  { name: 'Madras', coord: [13.08, 80.27], from: 1639, major: true },
  { name: 'Kanchipuram', coord: [12.83, 79.7] },
  { name: 'Pondicherry', coord: [11.93, 79.83], from: 1674 },
  { name: 'Thanjavur', coord: [10.79, 79.14] },
  { name: 'Madurai', coord: [9.93, 78.12], major: true },
]

export const CITIES: Record<string, LatLng> = Object.fromEntries(PLACES.map((p) => [p.name, p.coord]))
export const MAJOR = new Set(PLACES.filter((p) => p.major).map((p) => p.name))

/** Did this town exist in that year? */
export const existed = (p: Place, year: number) => (p.from ?? 0) <= year && year <= (p.until ?? 9999)
export const placesIn = (year: number) => PLACES.filter((p) => existed(p, year))
export const findPlace = (name: string) => PLACES.find((p) => p.name.toLowerCase() === name.trim().toLowerCase())

export const MIN_YEAR = 1200
export const MAX_YEAR = 1946
/** Years a random life can start in: each sits just before something worth living through. */
export const START_YEARS = [1520, 1550, 1556, 1600, 1627, 1650, 1680, 1700, 1735, 1750, 1790, 1830, 1850, 1885, 1905, 1919, 1930]
export const ROLES = ['Merchant', 'Weaver', 'Soldier', 'Scribe', 'Farmer', 'Potter', 'Priest', 'Physician', 'Boatman', 'Goldsmith', 'Poet', 'Horse trader']
export const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)]

/** Label offsets for crowded spots: [dx, dy, anchor, short name]. */
export const LABELS: Record<string, [number, number, 'start' | 'end', string?]> = {
  'Fatehpur Sikri': [-6, -6, 'end', 'Sikri'],
  Agra: [9, -9, 'start'],
  Kannauj: [8, 12, 'start'],
  Delhi: [-8, 4, 'end'],
  Panipat: [-8, 4, 'end'],
  Golconda: [-7, 4, 'end'],
  Lucknow: [7, -7, 'start'],
  Lahore: [-8, 4, 'end'],
  Bombay: [-7, 4, 'end'],
  Patna: [7, -5, 'start'],
  Varanasi: [-7, 10, 'end'],
  Amber: [7, -6, 'start'],
  Jaipur: [-7, 6, 'end'],
  Hooghly: [-7, 0, 'end'],
  Aurangabad: [7, 8, 'start'],
  Daulatabad: [-7, -2, 'end'],
  Jhansi: [-7, 0, 'end'],
}

export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = (v: number) => (v * Math.PI) / 180
  const [la1, lo1] = a.map(rad)
  const [la2, lo2] = b.map(rad)
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

/** Rough days for news to travel by rider (~35 km a day). */
export const newsDays = (km: number) => Math.max(1, Math.round(km / 35))

/** Find coordinates for an event: a known city by name first, then the backend's lat/lng. */
export function locate(place?: string | null, lat?: number | null, lng?: number | null): LatLng | null {
  if (place) {
    const known = Object.keys(CITIES).find((c) => c.toLowerCase() === place.toLowerCase())
    if (known) return CITIES[known]
  }
  if (lat != null && lng != null) return [lat, lng]
  return null
}
