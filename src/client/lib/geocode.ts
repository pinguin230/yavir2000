import { LVIV_AREA } from './districts.js';
import { UKRAINE_BOUNDS, UKRAINE_REGIONS, detectNearestRegion } from '../../shared/ukraine.js';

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
    // only Lviv oblast
    viewbox: `${LVIV_AREA.minLng},${LVIV_AREA.maxLat},${LVIV_AREA.maxLng},${LVIV_AREA.minLat}`,
    bounded: '1',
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

      return {
        displayName: item.display_name,
        shortAddress: shortAddressOf(item),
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

function shortAddressOf(item: Pick<NominatimItem, 'address' | 'display_name'>): string {
  const addr = item.address;
  const street = [addr?.road, addr?.house_number].filter(Boolean).join(', ');
  const locality = addr?.city ?? addr?.town ?? addr?.village ?? '';
  return (
    [street, locality].filter(Boolean).join(', ') ||
    item.display_name.split(',').slice(0, 2).join(',').trim()
  );
}

export async function reverseGeocode(
  lat: number,
  lng: number,
): Promise<{ address: string; region: string } | null> {
  const params = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    format: 'jsonv2',
    addressdetails: '1',
    zoom: '18',
    'accept-language': 'uk',
  });

  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
    headers: {
      Accept: 'application/json',
    },
  });

  if (!res.ok) return null;
  const item = (await res.json()) as Partial<NominatimItem>;
  if (!item.display_name) return null;

  const stateName = item.address?.state?.replace(' область', '');
  const region =
    item.address?.city === 'Київ'
      ? 'м. Київ'
      : (UKRAINE_REGIONS.find((r) => r === stateName) ?? detectNearestRegion(lat, lng));

  return {
    address: shortAddressOf({ address: item.address, display_name: item.display_name }),
    region,
  };
}
