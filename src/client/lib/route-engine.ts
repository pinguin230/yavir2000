import { haversineDistanceKm, type RouteNode } from '../../shared/routing.js';

export interface RouteLegSummary {
  fromId: string;
  toId: string;
  distanceKm: number;
  durationMin: number;
}

export interface ComputedRoadRoute {
  coordinates: [number, number][]; // [lat, lng][] for Leaflet polyline
  totalDistanceKm: number;
  totalDurationMin: number;
  legs: RouteLegSummary[];
  source: 'osrm-road' | 'air-estimate';
}

interface OsrmRouteResponse {
  code?: string;
  routes?: Array<{
    distance: number; // meters
    duration: number; // seconds
    geometry: {
      type: 'LineString';
      coordinates: [number, number][]; // [lng, lat][]
    };
    legs: Array<{
      distance: number;
      duration: number;
    }>;
  }>;
}

function buildFallbackEstimate(nodes: RouteNode[], roundTrip: boolean): ComputedRoadRoute {
  const seq = roundTrip && nodes.length > 2 ? [...nodes, nodes[0]!] : nodes;
  const legs: RouteLegSummary[] = [];
  let totalKm = 0;
  let totalMin = 0;

  for (let i = 0; i < seq.length - 1; i++) {
    const a = seq[i]!;
    const b = seq[i + 1]!;
    // Approximate road curvature factor 1.27x air distance, avg speed 58 km/h
    const km = Number((haversineDistanceKm(a, b) * 1.27).toFixed(1));
    const min = Math.max(2, Math.round((km / 58) * 60));
    legs.push({
      fromId: a.id,
      toId: b.id,
      distanceKm: km,
      durationMin: min,
    });
    totalKm += km;
    totalMin += min;
  }

  return {
    coordinates: seq.map((n) => [n.lat, n.lng]),
    totalDistanceKm: Number(totalKm.toFixed(1)),
    totalDurationMin: totalMin,
    legs,
    source: 'air-estimate',
  };
}

export async function calculateRoadRoute(
  nodes: RouteNode[],
  options?: { roundTrip?: boolean; signal?: AbortSignal },
): Promise<ComputedRoadRoute | null> {
  if (nodes.length < 2) return null;
  const roundTrip = options?.roundTrip ?? false;
  const seq = roundTrip && nodes.length > 2 ? [...nodes, nodes[0]!] : nodes;

  const coordParam = seq.map((n) => `${n.lng},${n.lat}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/driving/${coordParam}?overview=full&geometries=geojson&steps=false`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6500);
    if (options?.signal) {
      options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return buildFallbackEstimate(nodes, roundTrip);
    }

    const data = (await res.json()) as OsrmRouteResponse;
    const best = data.routes?.[0];
    if (data.code !== 'Ok' || !best) {
      return buildFallbackEstimate(nodes, roundTrip);
    }

    const leafletCoords: [number, number][] = best.geometry.coordinates.map(
      ([lng, lat]) => [lat, lng],
    );

    const legs: RouteLegSummary[] = best.legs.map((leg, idx) => ({
      fromId: seq[idx]!.id,
      toId: seq[idx + 1]!.id,
      distanceKm: Number((leg.distance / 1000).toFixed(1)),
      durationMin: Math.max(1, Math.round(leg.duration / 60)),
    }));

    return {
      coordinates: leafletCoords,
      totalDistanceKm: Number((best.distance / 1000).toFixed(1)),
      totalDurationMin: Math.max(1, Math.round(best.duration / 60)),
      legs,
      source: 'osrm-road',
    };
  } catch {
    return buildFallbackEstimate(nodes, roundTrip);
  }
}

export function formatDurationUk(totalMinutes: number): string {
  if (totalMinutes < 60) return `${totalMinutes} хв`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m === 0 ? `${h} год` : `${h} год ${m} хв`;
}

export function buildGoogleMapsMultiStopUrl(
  nodes: RouteNode[],
  roundTrip: boolean,
): string | null {
  if (nodes.length < 2) return null;
  const seq = roundTrip && nodes.length > 2 ? [...nodes, nodes[0]!] : nodes;
  const origin = `${seq[0]!.lat},${seq[0]!.lng}`;
  const destination = `${seq[seq.length - 1]!.lat},${seq[seq.length - 1]!.lng}`;
  const middle = seq.slice(1, -1).map((n) => `${n.lat},${n.lng}`);

  const params = new URLSearchParams({
    api: '1',
    origin,
    destination,
    travelmode: 'driving',
  });
  if (middle.length > 0) {
    params.set('waypoints', middle.join('|'));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
