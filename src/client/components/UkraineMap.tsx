import { useEffect, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import {
  Compass,
  Copy,
  MapPinPlus,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { ServicePointDto } from '../../shared/schemas.js';
import {
  UKRAINE_BOUNDS,
  UKRAINE_CENTER,
  UKRAINE_OUTLINE_COORDS,
  detectNearestRegion,
} from '../../shared/ukraine.js';
import { getPointStateForMonth, type PointMonthState } from '../lib/months.js';
import { searchUkraineAddress, type GeocodedPlace } from '../lib/geocode.js';

export type MapLayerStyle = 'clean' | 'streets' | 'satellite';

interface UkraineMapProps {
  points: ServicePointDto[];
  selectedPointId: string | null;
  selectedMonth: string | 'all';
  isPlacingPoint: boolean;
  focusTarget: { lat: number; lng: number; zoom?: number; seq: number } | null;
  onSelectPoint: (pointId: string) => void;
  onMapPickCoordinates: (lat: number, lng: number, prefillAddress?: string) => void;
  onCancelPlacing: () => void;
  onNotify: (msg: string) => void;
}

const TILE_LAYERS: Record<MapLayerStyle, { url: string; attribution: string; label: string }> = {
  clean: {
    label: 'Схема',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
  streets: {
    label: 'Вулиці',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap',
  },
  satellite: {
    label: 'Супутник',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
  },
};

function buildYavirMarkerHtml(state: PointMonthState, isSelected: boolean): string {
  // Architectural tactile pins tailored to Yavir-2000 identity
  const spec =
    state === 'completed'
      ? {
          bg: '#15803d',
          fg: '#ffffff',
          border: '#ffffff',
          icon: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
        }
      : state === 'planned'
        ? {
            bg: '#fdd746',
            fg: '#111111',
            border: '#111111',
            icon: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`,
          }
        : {
            bg: '#262726',
            fg: '#ffffff',
            border: '#ffffff',
            icon: `<span style="width:6px;height:6px;border-radius:999px;background:#ffffff;display:block"></span>`,
          };

  const size = isSelected ? 36 : 28;
  const outerRing = isSelected
    ? '0 0 0 3px #111111, 0 0 0 7px rgba(253, 215, 70, 0.75), 0 10px 22px rgba(0,0,0,0.28)'
    : '0 3px 10px rgba(17,17,17,0.24)';

  return `
    <div class="yavir-pin" style="
      width:${size}px;
      height:${size}px;
      border-radius:9999px;
      background:${spec.bg};
      color:${spec.fg};
      border:2px solid ${spec.border};
      box-shadow:${outerRing};
    ">
      ${spec.icon}
    </div>
  `;
}

export function UkraineMap({
  points,
  selectedPointId,
  selectedMonth,
  isPlacingPoint,
  focusTarget,
  onSelectPoint,
  onMapPickCoordinates,
  onCancelPlacing,
  onNotify,
}: UkraineMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const previewPinRef = useRef<L.Marker | null>(null);

  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>('clean');
  const [contextSpot, setContextSpot] = useState<{
    lat: number;
    lng: number;
    region: string;
    address?: string;
    x: number;
    y: number;
  } | null>(null);

  // Floating address finder on map
  const [geoQuery, setGeoQuery] = useState('');
  const [geoResults, setGeoResults] = useState<GeocodedPlace[]>([]);
  const [geoLoading, setGeoLoading] = useState(false);

  const placingRef = useRef(isPlacingPoint);
  const pickCallbackRef = useRef(onMapPickCoordinates);
  placingRef.current = isPlacingPoint;
  pickCallbackRef.current = onMapPickCoordinates;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const maxBounds = L.latLngBounds(
      [UKRAINE_BOUNDS.minLat - 1.8, UKRAINE_BOUNDS.minLng - 2.8],
      [UKRAINE_BOUNDS.maxLat + 1.8, UKRAINE_BOUNDS.maxLng + 2.8],
    );

    const map = L.map(containerRef.current, {
      center: [UKRAINE_CENTER.lat, UKRAINE_CENTER.lng],
      zoom: UKRAINE_CENTER.zoom,
      minZoom: 5,
      maxZoom: 19,
      maxBounds,
      maxBoundsViscosity: 0.75,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    const initialTile = TILE_LAYERS.clean;
    tileLayerRef.current = L.tileLayer(initialTile.url, {
      attribution: initialTile.attribution,
      maxZoom: 19,
    }).addTo(map);

    // Стриманий контур кордону України у стилі Yavir
    L.polyline(UKRAINE_OUTLINE_COORDS, {
      color: '#131515',
      weight: 1.75,
      opacity: 0.35,
      dashArray: '5 5',
      interactive: false,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      setContextSpot(null);
      if (!placingRef.current) return;
      pickCallbackRef.current(
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6)),
      );
    });

    // Right-click anywhere on Ukraine map opens quick action menu!
    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      if (
        lat < UKRAINE_BOUNDS.minLat ||
        lat > UKRAINE_BOUNDS.maxLat ||
        lng < UKRAINE_BOUNDS.minLng ||
        lng > UKRAINE_BOUNDS.maxLng
      ) {
        return;
      }
      const containerPt = map.latLngToContainerPoint(e.latlng);
      setContextSpot({
        lat,
        lng,
        region: detectNearestRegion(lat, lng),
        x: Math.min(containerPt.x, (containerRef.current?.clientWidth ?? 500) - 240),
        y: Math.min(containerPt.y, (containerRef.current?.clientHeight ?? 500) - 130),
      });
    });

    map.on('movestart zoomstart', () => {
      setContextSpot(null);
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

  // Switch tile layer cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_LAYERS[layerStyle];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(map);
  }, [layerStyle]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = isPlacingPoint ? 'crosshair' : '';
  }, [isPlacingPoint]);

  // Render object pins
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const point of points) {
      const state = getPointStateForMonth(point, selectedMonth);
      const isSelected = point.id === selectedPointId;
      const size = isSelected ? 36 : 28;

      const icon = L.divIcon({
        className: 'yavir-pin-wrapper',
        html: buildYavirMarkerHtml(state, isSelected),
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([point.latitude, point.longitude], {
        icon,
        zIndexOffset: isSelected ? 1000 : state === 'planned' ? 400 : 100,
      });

      const statusText =
        state === 'completed'
          ? 'ТО виконано'
          : state === 'planned'
            ? 'У графіку ТО'
            : 'Без робіт за період';

      marker.bindTooltip(
        `<div style="font-weight:600;font-size:12px;line-height:1.3">${point.title}</div>
         <div style="font-size:11px;color:#b8b8b3;margin-top:2px">${point.region}${point.address ? ` · ${point.address}` : ''}</div>
         <div style="font-size:10px;color:#fdd746;font-weight:600;margin-top:3px">${statusText}</div>`,
        {
          direction: 'top',
          offset: [0, -16],
          className: 'yavir-tooltip',
        },
      );

      marker.on('click', () => {
        if (placingRef.current) return;
        setContextSpot(null);
        onSelectPoint(point.id);
      });

      marker.addTo(layer);
    }
  }, [points, selectedPointId, selectedMonth, onSelectPoint]);

  useEffect(() => {
    if (!focusTarget || !mapRef.current) return;
    mapRef.current.flyTo(
      [focusTarget.lat, focusTarget.lng],
      focusTarget.zoom ?? Math.max(mapRef.current.getZoom(), 12),
      { duration: 0.55 },
    );
  }, [focusTarget]);

  async function handleGeoSearch(e: FormEvent) {
    e.preventDefault();
    if (geoQuery.trim().length < 2) return;
    setGeoLoading(true);
    try {
      const found = await searchUkraineAddress(geoQuery);
      setGeoResults(found);
      if (found.length === 0) {
        onNotify('Адресу в межах України не знайдено');
      }
    } catch {
      onNotify('Не вдалося виконати пошук адреси');
    } finally {
      setGeoLoading(false);
    }
  }

  function selectGeocodedPlace(place: GeocodedPlace) {
    setGeoResults([]);
    const map = mapRef.current;
    if (!map) return;

    if (previewPinRef.current) {
      map.removeLayer(previewPinRef.current);
      previewPinRef.current = null;
    }

    map.flyTo([place.lat, place.lng], 15, { duration: 0.6 });

    const pin = L.marker([place.lat, place.lng], {
      icon: L.divIcon({
        className: 'yavir-pin-wrapper',
        html: `<div style="width:22px;height:22px;border-radius:999px;background:#fdd746;border:3px solid #111111;box-shadow:0 4px 14px rgba(0,0,0,0.3)"></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      }),
    }).addTo(map);
    previewPinRef.current = pin;

    setContextSpot({
      lat: place.lat,
      lng: place.lng,
      region: place.region,
      address: place.shortAddress,
      x: Math.round((containerRef.current?.clientWidth ?? 600) / 2 - 115),
      y: Math.round((containerRef.current?.clientHeight ?? 500) / 2 - 115),
    });
  }

  function resetUkraineView() {
    setContextSpot(null);
    if (previewPinRef.current && mapRef.current) {
      mapRef.current.removeLayer(previewPinRef.current);
      previewPinRef.current = null;
    }
    mapRef.current?.flyTo([UKRAINE_CENTER.lat, UKRAINE_CENTER.lng], UKRAINE_CENTER.zoom, {
      duration: 0.55,
    });
  }

  return (
    <div className="relative w-full h-full select-none">
      <div ref={containerRef} className="w-full h-full" />

      {/* Top-left floating Address Finder on Map */}
      <div className="absolute top-3.5 left-3.5 z-[950] w-72 sm:w-80">
        <form
          onSubmit={handleGeoSearch}
          className="flex items-center bg-white/95 backdrop-blur-md border border-[#dcdcd6] rounded-full shadow-[0_4px_20px_rgba(17,17,17,0.08)] px-3 py-1.5 transition focus-within:border-[#111111]"
        >
          <Search className="w-3.5 h-3.5 text-[#767773] shrink-0 mr-2" />
          <input
            type="text"
            value={geoQuery}
            onChange={(e) => {
              setGeoQuery(e.target.value);
              if (!e.target.value.trim()) setGeoResults([]);
            }}
            placeholder="Знайти місто або вулицю на карті..."
            className="w-full bg-transparent text-xs text-[#111111] placeholder:text-[#8a8b87] focus:outline-none"
          />
          {geoQuery && (
            <button
              type="button"
              onClick={() => {
                setGeoQuery('');
                setGeoResults([]);
                if (previewPinRef.current && mapRef.current) {
                  mapRef.current.removeLayer(previewPinRef.current);
                  previewPinRef.current = null;
                }
              }}
              className="p-0.5 text-[#767773] hover:text-[#111111] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            disabled={geoLoading}
            className="ml-1.5 rounded-full bg-[#131515] hover:bg-black text-white text-[11px] font-medium px-2.5 py-1 transition cursor-pointer shrink-0"
          >
            {geoLoading ? '...' : 'Знайти'}
          </button>
        </form>

        {geoResults.length > 0 && (
          <div className="mt-1.5 rounded-2xl bg-white border border-[#dcdcd6] shadow-xl overflow-hidden divide-y divide-[#efefe9]">
            {geoResults.map((place, idx) => (
              <button
                key={`${place.lat}-${place.lng}-${idx}`}
                type="button"
                onClick={() => selectGeocodedPlace(place)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-[#f7f7f4] transition cursor-pointer"
              >
                <div className="text-xs font-medium text-[#111111] truncate">
                  {place.shortAddress}
                </div>
                <div className="text-[11px] text-[#767773] truncate">{place.displayName}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Top-right Map Layer & Reset Controls */}
      <div className="absolute top-3.5 right-3.5 z-[950] flex items-center gap-2">
        <button
          type="button"
          onClick={resetUkraineView}
          title="Показати всю Україну"
          className="inline-flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-md border border-[#dcdcd6] hover:border-[#111111] shadow-[0_4px_16px_rgba(17,17,17,0.07)] px-3 py-1.5 text-xs font-medium text-[#111111] transition cursor-pointer"
        >
          <Compass className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Вся Україна</span>
        </button>

        <div className="inline-flex items-center rounded-full bg-white/95 backdrop-blur-md border border-[#dcdcd6] shadow-[0_4px_16px_rgba(17,17,17,0.07)] p-0.5">
          {(['clean', 'streets', 'satellite'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setLayerStyle(key)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                layerStyle === key
                  ? 'bg-[#131515] text-white'
                  : 'text-[#5e5f5c] hover:text-[#111111]'
              }`}
            >
              {TILE_LAYERS[key].label}
            </button>
          ))}
        </div>
      </div>

      {/* Placement Mode Banner */}
      {isPlacingPoint && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-[1000] rounded-full bg-[#131515] text-white pl-4 pr-2 py-1.5 text-xs font-medium shadow-xl flex items-center gap-3 border border-black/10">
          <span className="inline-block w-2 h-2 rounded-full bg-[#fdd746]" />
          <span>Клікніть у потрібне місце на карті України, щоб поставити об’єкт</span>
          <button
            type="button"
            onClick={onCancelPlacing}
            className="rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-0.5 text-[11px] cursor-pointer"
          >
            Скасувати (Esc)
          </button>
        </div>
      )}

      {/* Right-click / Geocode Quick Context Card */}
      {contextSpot && (
        <div
          style={{ left: Math.max(12, contextSpot.x), top: Math.max(12, contextSpot.y) }}
          className="absolute z-[1050] w-60 rounded-2xl bg-white border border-[#dcdcd6] shadow-[0_14px_34px_rgba(17,17,17,0.18)] p-3"
        >
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#111111] truncate">
                {contextSpot.address ?? contextSpot.region}
              </div>
              <div className="text-[11px] text-[#767773] font-mono-num">
                {contextSpot.lat}, {contextSpot.lng}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setContextSpot(null);
                if (previewPinRef.current && mapRef.current) {
                  mapRef.current.removeLayer(previewPinRef.current);
                  previewPinRef.current = null;
                }
              }}
              className="text-[#767773] hover:text-[#111111] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => {
                const { lat, lng, address } = contextSpot;
                setContextSpot(null);
                if (previewPinRef.current && mapRef.current) {
                  mapRef.current.removeLayer(previewPinRef.current);
                  previewPinRef.current = null;
                }
                onMapPickCoordinates(lat, lng, address);
              }}
              className="w-full rounded-full bg-[#fdd746] hover:bg-[#f5cb22] text-[#111111] font-semibold text-xs py-1.5 px-3 flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Додати об’єкт тут
            </button>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(`${contextSpot.lat}, ${contextSpot.lng}`);
                onNotify('Координати скопійовано');
                setContextSpot(null);
              }}
              className="w-full rounded-full bg-[#f3f3f0] hover:bg-[#e8e8e3] text-[#111111] font-medium text-[11px] py-1.5 px-3 flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              Копіювати координати
            </button>
          </div>
        </div>
      )}

      {/* Bottom-left Legend + Right-click hint */}
      <div className="absolute bottom-4 left-3.5 z-[900] rounded-2xl border border-[#dcdcd6] bg-white/95 backdrop-blur-md px-3.5 py-2.5 shadow-[0_4px_18px_rgba(17,17,17,0.07)] text-[11px] text-[#4a4b48] space-y-1.5">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#15803d] inline-block" />
            <span className="font-medium text-[#111111]">ТО виконано</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#fdd746] border border-[#111111] inline-block" />
            <span className="font-medium text-[#111111]">У плані</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#262726] inline-block" />
            <span>Без ТО</span>
          </span>
        </div>
        <div className="text-[10px] text-[#767773] flex items-center gap-1 pt-0.5 border-t border-[#ecece7]">
          <MapPinPlus className="w-3 h-3 text-[#4a4b48]" />
          <span>Правий клік по карті — швидке додавання об’єкта в точку</span>
        </div>
      </div>
    </div>
  );
}
