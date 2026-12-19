import { UKRAINE_BOUNDS, detectNearestRegion } from '../../shared/ukraine.js';

export interface GeocodedPlace {
  displayName: string;
  shortAddress: string;
  region: string;
  lat: number;
  lng: number;
}

interface NominatimItem {
  display_name: string;
  lat: string;
  lon: string;
  address?: {
    road?: string;
    house_number?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
  };
}

export async function searchUkraineAddress(query: string): Promise<GeocodedPlace[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    countrycodes: 'ua',
    addressdetails: '1',
    limit: '6',
    'accept-language': 'uk',
  });

  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: {
      Accept: 'application/json',
    },
  });

  if (!res.ok) return [];
  const raw = (await res.json()) as NominatimItem[];

  return raw
    .map((item) => {
      const lat = Number(Number(item.lat).toFixed(6));
      const lng = Number(Number(item.lon).toFixed(6));
      const addr = item.address;
      const street = [addr?.road, addr?.house_number].filter(Boolean).join(', ');
      const locality = addr?.city ?? addr?.town ?? addr?.village ?? '';
      const shortAddress =
        [street, locality].filter(Boolean).join(', ') ||
        item.display_name.split(',').slice(0, 2).join(',').trim();

      return {
        displayName: item.display_name,
        shortAddress,
        region: detectNearestRegion(lat, lng),
        lat,
        lng,
      };
    })
    .filter(
      (p) =>
        p.lat >= UKRAINE_BOUNDS.minLat &&
        p.lat <= UKRAINE_BOUNDS.maxLat &&
        p.lng >= UKRAINE_BOUNDS.minLng &&
        p.lng <= UKRAINE_BOUNDS.maxLng,
    );
}
