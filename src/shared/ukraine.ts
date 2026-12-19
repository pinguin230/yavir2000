export const UKRAINE_BOUNDS = {
  minLat: 44.0,
  maxLat: 52.6,
  minLng: 22.0,
  maxLng: 40.5,
} as const;

export const UKRAINE_CENTER = {
  lat: 48.55,
  lng: 31.25,
  zoom: 6,
} as const;

export const DEFAULT_UKRAINE_REGION = 'Львівська' as const;
export const DEFAULT_REGION_COORDS = {
  lat: 49.8397,
  lng: 24.0297,
} as const;

export interface RegionCenter {
  name: string;
  lat: number;
  lng: number;
}

export const UKRAINE_REGION_CENTERS: readonly RegionCenter[] = [
  { name: 'Львівська', lat: 49.8397, lng: 24.0297 },
  { name: 'м. Київ', lat: 50.4501, lng: 30.5234 },
  { name: 'Київська', lat: 50.25, lng: 30.35 },
  { name: 'Вінницька', lat: 49.2331, lng: 28.4682 },
  { name: 'Волинська', lat: 50.7472, lng: 25.3254 },
  { name: 'Дніпропетровська', lat: 48.4647, lng: 35.0462 },
  { name: 'Донецька', lat: 48.0159, lng: 37.8028 },
  { name: 'Житомирська', lat: 50.2547, lng: 28.6587 },
  { name: 'Закарпатська', lat: 48.6208, lng: 22.2879 },
  { name: 'Запорізька', lat: 47.8388, lng: 35.1396 },
  { name: 'Івано-Франківська', lat: 48.9226, lng: 24.7111 },
  { name: 'Кіровоградська', lat: 48.5079, lng: 32.2623 },
  { name: 'Луганська', lat: 48.574, lng: 39.3078 },
  { name: 'Миколаївська', lat: 46.975, lng: 31.9946 },
  { name: 'Одеська', lat: 46.4825, lng: 30.7233 },
  { name: 'Полтавська', lat: 49.5883, lng: 34.5514 },
  { name: 'Рівненська', lat: 50.6199, lng: 26.2516 },
  { name: 'Сумська', lat: 50.9077, lng: 34.7981 },
  { name: 'Тернопільська', lat: 49.5535, lng: 25.5948 },
  { name: 'Харківська', lat: 49.9935, lng: 36.2304 },
  { name: 'Херсонська', lat: 46.6354, lng: 32.6169 },
  { name: 'Хмельницька', lat: 49.423, lng: 26.9871 },
  { name: 'Черкаська', lat: 49.4444, lng: 32.0598 },
  { name: 'Чернівецька', lat: 48.2921, lng: 25.9358 },
  { name: 'Чернігівська', lat: 51.4982, lng: 31.2893 },
  { name: 'АР Крим', lat: 44.9521, lng: 34.1024 },
  { name: 'м. Севастополь', lat: 44.6167, lng: 33.5254 },
] as const;

export const UKRAINE_REGIONS = UKRAINE_REGION_CENTERS.map((r) => r.name);

export function detectNearestRegion(lat: number, lng: number): string {
  // Check Kyiv city radius (~18 km) first so clicks inside Kyiv select 'м. Київ'
  const kyivDistSq = (lat - 50.4501) ** 2 + ((lng - 30.5234) * 0.64) ** 2;
  if (kyivDistSq < 0.03) {
    return 'м. Київ';
  }

  let bestName: string = DEFAULT_UKRAINE_REGION;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const r of UKRAINE_REGION_CENTERS) {
    if (r.name === 'м. Київ') continue;
    const dLat = lat - r.lat;
    const dLng = (lng - r.lng) * 0.66;
    const dist = dLat * dLat + dLng * dLng;
    if (dist < bestDist) {
      bestDist = dist;
      bestName = r.name;
    }
  }
  return bestName;
}

// Спрощений контур кордону України для підсвічування робочої зони на карті
export const UKRAINE_OUTLINE_COORDS: [number, number][] = [
  [51.51, 23.62],
  [51.89, 24.98],
  [51.96, 26.55],
  [51.62, 27.95],
  [51.52, 29.18],
  [51.48, 30.58],
  [52.11, 31.78],
  [52.37, 33.29],
  [51.98, 34.15],
  [51.25, 34.42],
  [50.92, 35.42],
  [50.42, 36.15],
  [50.28, 37.55],
  [49.95, 38.28],
  [49.65, 39.62],
  [49.25, 40.18],
  [48.35, 39.95],
  [47.72, 38.92],
  [47.11, 38.23],
  [46.95, 37.15],
  [46.55, 36.25],
  [46.12, 34.95],
  [45.35, 36.48],
  [45.02, 35.38],
  [44.39, 33.78],
  [44.58, 33.42],
  [45.38, 32.51],
  [46.08, 33.52],
  [46.15, 32.15],
  [46.52, 31.42],
  [46.32, 30.68],
  [45.82, 30.15],
  [45.25, 29.68],
  [45.35, 28.82],
  [45.47, 28.21],
  [46.42, 29.05],
  [46.85, 29.95],
  [47.48, 29.25],
  [48.18, 28.55],
  [48.42, 27.55],
  [48.26, 26.62],
  [47.95, 25.95],
  [47.78, 24.85],
  [47.95, 23.85],
  [48.05, 22.88],
  [48.42, 22.15],
  [49.05, 22.56],
  [49.55, 22.72],
  [50.38, 23.95],
  [50.88, 24.08],
  [51.51, 23.62],
];
