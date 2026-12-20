import polygonClipping, { type MultiPolygon, type Pair } from 'polygon-clipping';
import cityBorders from '../../shared/lviv-districts.json';
import oblastBorders from '../../shared/lviv-oblast-districts.json';

export interface District {
  id: number;
  name: string;
}

export interface DistrictPoint {
  latitude: number;
  longitude: number;
  districtId: number | null;
}

export interface DistrictShape extends District {
  polygons: MultiPolygon;
}

export const LVIV_CENTER = { lat: 49.836, lng: 24.02, zoom: 12 };

/** Bounding box of Lviv oblast. */
export const LVIV_AREA = { minLat: 48.71, maxLat: 50.65, minLng: 22.63, maxLng: 25.45 };

export const inLvivArea = (lat: number, lng: number) =>
  lat >= LVIV_AREA.minLat &&
  lat <= LVIV_AREA.maxLat &&
  lng >= LVIV_AREA.minLng &&
  lng <= LVIV_AREA.maxLng;

const toPolygons = (geometry: { type: string; coordinates: unknown }) =>
  (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as MultiPolygon;

const CITY = cityBorders.features.map((f) => [f.properties.name, toPolygons(f.geometry)] as const);
const cityArea = polygonClipping.union(CITY[0]![1], ...CITY.slice(1).map(([, p]) => p));

const BASE = new Map<string, MultiPolygon>([
  ...CITY,
  // Lviv raion includes the city, which has districts of its own
  ...oblastBorders.features.map((f) => {
    const polygons = toPolygons(f.geometry);
    const name = f.properties.name;
    return [
      name,
      name === 'Львівський' ? polygonClipping.difference(polygons, cityArea) : polygons,
    ] as const;
  }),
]);

function ringContains(ring: Pair[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function shapeContains(polygons: MultiPolygon, lat: number, lng: number): boolean {
  return polygons.some(
    ([outer, ...holes]) =>
      ringContains(outer!, lng, lat) && !holes.some((hole) => ringContains(hole, lng, lat)),
  );
}

function distanceToBorder(polygons: MultiPolygon, lat: number, lng: number): number {
  const [x, y] = nearestOnBorder(polygons, [lng, lat]);
  return Math.hypot((lng - x) * LNG_SCALE, lat - y);
}

/** A spot well inside the shape: the middle of a ring-shaped district lies outside it. */
export function labelPoint(polygons: MultiPolygon): { lat: number; lng: number } {
  const coords = polygons.flat(2);
  const lngs = coords.map((c) => c[0]);
  const lats = coords.map((c) => c[1]);
  const [west, east, south, north] = [
    Math.min(...lngs),
    Math.max(...lngs),
    Math.min(...lats),
    Math.max(...lats),
  ];
  let best = { lat: (south + north) / 2, lng: (west + east) / 2 };
  let bestDistance = 0;
  for (let i = 1; i < 16; i++) {
    for (let j = 1; j < 16; j++) {
      const lng = west + ((east - west) * i) / 16;
      const lat = south + ((north - south) * j) / 16;
      if (!shapeContains(polygons, lat, lng)) continue;
      const distance = distanceToBorder(polygons, lat, lng);
      if (distance > bestDistance) {
        bestDistance = distance;
        best = { lat, lng };
      }
    }
  }
  return best;
}

export function baseDistrictName(lat: number, lng: number): string | null {
  for (const [name, polygons] of BASE) {
    if (shapeContains(polygons, lat, lng)) return name;
  }
  return null;
}

export function districtOf(point: DistrictPoint, districts: District[]): District | null {
  const chosen = districts.find((d) => d.id === point.districtId);
  if (chosen) return chosen;
  const name = baseDistrictName(point.latitude, point.longitude);
  return districts.find((d) => d.name === name) ?? null;
}

export function isInLviv(point: DistrictPoint): boolean {
  if (baseDistrictName(point.latitude, point.longitude)) return true;
  return point.districtId !== null && inLvivArea(point.latitude, point.longitude);
}

export const isCityDistrict = (district: District | undefined) =>
  CITY.some(([name]) => name === district?.name);

/** Where to fly when a district is picked: its official area, or its points for a custom one. */
export function districtCenter(
  district: District | undefined,
  points: DistrictPoint[],
): { lat: number; lng: number } {
  const base = district && BASE.get(district.name);
  const coords: Pair[] = base
    ? base.flat(2)
    : points.filter((p) => p.districtId === district?.id).map((p) => [p.longitude, p.latitude]);
  if (coords.length === 0) return LVIV_CENTER;
  const lngs = coords.map((c) => c[0]);
  const lats = coords.map((c) => c[1]);
  return {
    lat: (Math.min(...lats) + Math.max(...lats)) / 2,
    lng: (Math.min(...lngs) + Math.max(...lngs)) / 2,
  };
}

const METERS_PER_DEGREE = 111_320;
const LNG_SCALE = Math.cos((LVIV_CENTER.lat * Math.PI) / 180);
// polygon-clipping is unstable on almost-equal floats
const round = (n: number) => Math.round(n * 1e6) / 1e6;

function circle([lng, lat]: Pair, meters: number): Pair[] {
  return Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 16) * 2 * Math.PI;
    return [
      round(lng + (Math.cos(angle) * meters) / (METERS_PER_DEGREE * LNG_SCALE)),
      round(lat + (Math.sin(angle) * meters) / METERS_PER_DEGREE),
    ] as Pair;
  });
}

/** Convex hull (monotone chain) as a closed polygon. */
function hull(points: Pair[]): MultiPolygon {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Pair, a: Pair, b: Pair) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Pair[]) => {
    const out: Pair[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  const ring = [...half(sorted), ...half([...sorted].reverse())];
  return [[[...ring, ring[0]!]]];
}

function nearestOnBorder(polygons: MultiPolygon, [lng, lat]: Pair): Pair {
  let best: Pair = [lng, lat];
  let bestDistance = Infinity;
  for (const ring of polygons.flat()) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1]!;
      const [bx, by] = ring[i]!;
      const dx = (bx - ax) * LNG_SCALE;
      const dy = by - ay;
      const length = dx * dx + dy * dy;
      const t = length
        ? Math.max(0, Math.min(1, ((lng - ax) * LNG_SCALE * dx + (lat - ay) * dy) / length))
        : 0;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const distance = ((lng - x) * LNG_SCALE) ** 2 + (lat - y) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = [x, y];
      }
    }
  }
  return best;
}

/**
 * Official borders reshaped to fit the points: the area around a point bound to another
 * district moves there, and a custom district is the area around its own points.
 */
export function buildDistrictShapes(districts: District[], points: DistrictPoint[]): DistrictShape[] {
  const shapes: DistrictShape[] = districts.map((d) => ({ ...d, polygons: BASE.get(d.name) ?? [] }));

  function claim(owner: DistrictShape, piece: MultiPolygon) {
    for (const shape of shapes) {
      if (shape === owner) shape.polygons = polygonClipping.union(shape.polygons, piece);
      else if (shape.polygons.length) shape.polygons = polygonClipping.difference(shape.polygons, piece);
    }
  }

  const at = (p: DistrictPoint): Pair => [p.longitude, p.latitude];
  const near = points.filter((p) => inLvivArea(p.latitude, p.longitude));

  for (const shape of shapes) {
    const own = near.filter((p) => p.districtId === shape.id);
    const base = BASE.get(shape.name);
    if (!base) {
      if (own.length) claim(shape, hull(own.flatMap((p) => circle(at(p), 400))));
      continue;
    }
    for (const p of own) {
      if (shapeContains(base, p.latitude, p.longitude)) continue;
      const border = nearestOnBorder(base, at(p));
      claim(shape, hull([...circle(at(p), 300), ...circle(border, 300)]));
    }
  }

  // A neighbour's reshaping must not swallow a point that belongs elsewhere.
  for (const p of near) {
    const id = districtOf(p, districts)?.id;
    const owner = shapes.find((s) => s.id === id);
    if (!owner) continue;
    const misplaced = shapes.some(
      (s) => shapeContains(s.polygons, p.latitude, p.longitude) !== (s === owner),
    );
    if (misplaced) claim(owner, hull(circle(at(p), 80)));
  }

  return shapes;
}
