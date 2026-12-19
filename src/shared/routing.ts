export interface GeoCoord {
  lat: number;
  lng: number;
}

export interface RouteNode extends GeoCoord {
  id: string;
  label: string;
  sublabel?: string;
  pointId?: string;
  isOrigin?: boolean;
}

const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(a: GeoCoord, b: GeoCoord): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

function computePathDistance(nodes: RouteNode[], roundTrip: boolean): number {
  if (nodes.length < 2) return 0;
  let sum = 0;
  for (let i = 0; i < nodes.length - 1; i++) {
    sum += haversineDistanceKm(nodes[i]!, nodes[i + 1]!);
  }
  if (roundTrip && nodes.length > 2) {
    sum += haversineDistanceKm(nodes[nodes.length - 1]!, nodes[0]!);
  }
  return sum;
}

/**
 * Optimizes multi-stop visit sequence keeping `nodes[0]` as the fixed start point.
 * Uses Nearest-Neighbor initialization + 2-Opt local search refinement.
 */
export function optimizeRouteStops(
  nodes: RouteNode[],
  options?: { roundTrip?: boolean },
): { ordered: RouteNode[]; totalAirDistanceKm: number } {
  const roundTrip = options?.roundTrip ?? false;
  if (nodes.length <= 2) {
    return {
      ordered: [...nodes],
      totalAirDistanceKm: Number(computePathDistance(nodes, roundTrip).toFixed(2)),
    };
  }

  // Step 1: Nearest-Neighbor starting at index 0
  const remaining = nodes.slice(1);
  const route: RouteNode[] = [nodes[0]!];

  while (remaining.length > 0) {
    const current = route[route.length - 1]!;
    let bestIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineDistanceKm(current, remaining[i]!);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    route.push(remaining.splice(bestIdx, 1)[0]!);
  }

  // Step 2: 2-Opt refinement keeping route[0] fixed
  let improved = true;
  let guard = 0;
  while (improved && guard < 200) {
    improved = false;
    guard++;
    const currentBest = computePathDistance(route, roundTrip);

    for (let i = 1; i < route.length - 1; i++) {
      for (let k = i + 1; k < route.length; k++) {
        const candidate = [
          ...route.slice(0, i),
          ...route.slice(i, k + 1).reverse(),
          ...route.slice(k + 1),
        ];
        const candidateDist = computePathDistance(candidate, roundTrip);
        if (candidateDist + 1e-6 < currentBest) {
          route.splice(0, route.length, ...candidate);
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
  }

  return {
    ordered: route,
    totalAirDistanceKm: Number(computePathDistance(route, roundTrip).toFixed(2)),
  };
}
