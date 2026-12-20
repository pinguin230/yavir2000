import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import {
  baseDistrictName,
  buildDistrictShapes,
  districtOf,
  inLvivArea,
  labelPoint,
  LVIV_CENTER,
  type District,
} from '../lib/districts.js';
import { loadMapView, saveMapView } from '../lib/map-view.js';
import { assigneeNames } from '../../shared/schemas.js';
import {
  Check,
  Compass,
  Copy,
  LocateFixed,
  MapPinPlus,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type { ServicePointDto } from '../../shared/schemas.js';
import type { RouteNode } from '../../shared/routing.js';
import {
  UKRAINE_BOUNDS,
} from '../../shared/ukraine.js';
import { getPointStateForMonth, type PointMonthState } from '../lib/months.js';
import { searchUkraineAddress, type GeocodedPlace } from '../lib/geocode.js';
import type { ComputedRoadRoute } from '../lib/route-engine.js';

export type MapLayerStyle = 'clean' | 'streets' | 'satellite';

interface UkraineMapProps {
  viewOwner: string;
  points: ServicePointDto[];
  /** Unfiltered, so that filtering the pins does not move the borders. */
  allLvivPoints: ServicePointDto[];
  districts: District[];
  selectedPointId: string | null;
  selectedMonth: string | 'all';
  isPlacingPoint: boolean;
  routeStops: RouteNode[];
  computedRoute: ComputedRoadRoute | null;
  fitRouteSeq: number;
  isFullscreen: boolean;
  focusTarget: { lat: number; lng: number; zoom?: number; seq: number } | null;
  onSelectPoint: (pointId: string) => void;
  onMapPickCoordinates: (lat: number, lng: number, prefillAddress?: string) => void;
  onCancelPlacing: () => void;
  onToggleFullscreen: () => void;
  onNotify: (msg: string) => void;
}

const cartoApiKey = (import.meta.env.VITE_CARTO_API_KEY as string | undefined)?.trim();
const maptilerApiKey = (import.meta.env.VITE_MAPTILER_API_KEY as string | undefined)?.trim();

const TILE_LAYERS: Record<MapLayerStyle, { url: string; attribution: string; label: string }> = {
  clean: cartoApiKey
    ? {
        label: 'Схема',
        url: `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoApiKey)}`,
        attribution: '&copy; OpenStreetMap &copy; CARTO',
      }
    : maptilerApiKey
      ? {
          label: 'Схема',
          url: `https://api.maptiler.com/maps/positron/{z}/{x}/{y}.png?key=${encodeURIComponent(maptilerApiKey)}`,
          attribution: '&copy; MapTiler &copy; OpenStreetMap',
        }
      : {
          label: 'Схема',
          url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
          attribution: '&copy; OpenStreetMap, HOT',
        },
  streets: {
    label: 'Вулиці',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap',
  },
  satellite: {
    label: 'Супутник',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
  },
};

function buildYavirMarkerHtml(
  state: PointMonthState,
  isSelected: boolean,
  routeOrderNumber: number | null,
): string {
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

  const size = isSelected ? 38 : routeOrderNumber !== null ? 33 : 29;
  const outerRing = isSelected
    ? '0 0 0 3px #111111, 0 0 0 7px rgba(253, 215, 70, 0.8), 0 10px 22px rgba(0,0,0,0.28)'
    : routeOrderNumber !== null
      ? '0 0 0 2.5px #111111, 0 4px 14px rgba(17,17,17,0.3)'
      : '0 3px 10px rgba(17,17,17,0.24)';

  const routeBadge =
    routeOrderNumber !== null
      ? `<span style="
          position:absolute;
          top:-7px;
          right:-7px;
          min-width:18px;
          height:18px;
          padding:0 4px;
          border-radius:999px;
          background:#131515;
          color:#fdd746;
          border:1.5px solid #ffffff;
          font-size:10px;
          font-weight:800;
          display:flex;
          align-items:center;
          justify-content:center;
          font-family:'JetBrains Mono',monospace;
        ">${routeOrderNumber}</span>`
      : '';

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
      ${routeBadge}
    </div>
  `;
}

// Tooltips are built as HTML, and these strings are typed by users.
const DISTRICT_COLORS = [
  '#2563eb', '#dc2626', '#059669', '#9333ea', '#ea580c', '#0891b2', '#be185d', '#65a30d',
];

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

export function UkraineMap({
  viewOwner,
  points,
  allLvivPoints,
  districts,
  selectedPointId,
  selectedMonth,
  isPlacingPoint,
  routeStops,
  computedRoute,
  fitRouteSeq,
  isFullscreen,
  focusTarget,
  onSelectPoint,
  onMapPickCoordinates,
  onCancelPlacing,
  onToggleFullscreen,
  onNotify,
}: UkraineMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const previewPinRef = useRef<L.Marker | null>(null);
  const districtsLayerRef = useRef<L.LayerGroup | null>(null);

  const [savedView] = useState(() => loadMapView(localStorage, viewOwner));
  const [layerStyle, setLayerStyle] = useState<MapLayerStyle>(savedView.layer ?? 'clean');
  const [searchOpenMobile, setSearchOpenMobile] = useState(false);
  const [locatingMe, setLocatingMe] = useState(false);
  const [contextSpot, setContextSpot] = useState<{
    lat: number;
    lng: number;
    region: string;
    address?: string;
    x: number;
    y: number;
  } | null>(null);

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

    // a view saved outside Lviv is not worth returning to
    const startView =
      savedView.lat !== undefined && inLvivArea(savedView.lat, savedView.lng!)
        ? { lat: savedView.lat, lng: savedView.lng!, zoom: savedView.zoom! }
        : LVIV_CENTER;

    const map = L.map(containerRef.current, {
      center: [startView.lat, startView.lng],
      zoom: startView.zoom,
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

    districtsLayerRef.current = L.layerGroup().addTo(map);

    routeLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      setContextSpot(null);
      if (!placingRef.current) return;
      pickCallbackRef.current(
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6)),
      );
    });

    // Right-click (desktop) OR long-press (mobile touch triggers contextmenu in Leaflet!)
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
        region: baseDistrictName(lat, lng) ?? 'Поза областю',
        x: Math.min(containerPt.x, (containerRef.current?.clientWidth ?? 360) - 245),
        y: Math.min(containerPt.y, (containerRef.current?.clientHeight ?? 500) - 140),
      });
    });

    map.on('movestart zoomstart', () => {
      setContextSpot(null);
    });

    mapRef.current = map;

    map.on('moveend', () => {
      const { lat, lng } = map.getCenter();
      saveMapView(localStorage, viewOwner, { lat, lng, zoom: map.getZoom() });
    });

    const ro = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      markersLayerRef.current = null;
      districtsLayerRef.current = null;
      tileLayerRef.current = null;
    };
  }, []);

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
    saveMapView(localStorage, viewOwner, { layer: layerStyle });
  }, [viewOwner, layerStyle]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = isPlacingPoint ? 'crosshair' : '';
  }, [isPlacingPoint]);

  const districtShapes = useMemo(
    () => buildDistrictShapes(districts, allLvivPoints),
    [districts, allLvivPoints],
  );

  useEffect(() => {
    const layer = districtsLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    districtShapes.forEach((shape, index) => {
      if (!shape.polygons.length) return;
      const color = DISTRICT_COLORS[index % DISTRICT_COLORS.length]!;
      L.polygon(
        shape.polygons.map((rings) =>
          rings.map((ring) => ring.map(([lng, lat]) => [lat, lng] as [number, number])),
        ),
        { color, weight: 2, opacity: 0.8, fillColor: color, fillOpacity: 0.07, interactive: false },
      ).addTo(layer);
      L.tooltip({ permanent: true, direction: 'center', className: 'yavir-district' })
        .setLatLng(labelPoint(shape.polygons))
        .setContent(escapeHtml(shape.name))
        .addTo(layer);
    });
  }, [districtShapes]);

  // Draw Multi-Stop Road Route Directly on Our Map!
  useEffect(() => {
    const routeLayer = routeLayerRef.current;
    if (!routeLayer) return;
    routeLayer.clearLayers();

    if (computedRoute && computedRoute.coordinates.length >= 2) {
      // High-contrast dark casing + Yavir yellow route line (visible on Clean, Streets & Satellite)
      L.polyline(computedRoute.coordinates, {
        color: '#131515',
        weight: 8,
        opacity: 0.88,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(routeLayer);

      L.polyline(computedRoute.coordinates, {
        color: '#fdd746',
        weight: 4.5,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(routeLayer);
    }

    // If first stop is engineer's GPS location, render a crisp GPS origin beacon
    const gpsOrigin = routeStops.find((s) => s.isOrigin);
    if (gpsOrigin) {
      const gpsIcon = L.divIcon({
        className: 'yavir-pin-wrapper',
        html: `<div style="
          width:30px;height:30px;border-radius:999px;
          background:#131515;color:#fdd746;border:2.5px solid #fdd746;
          box-shadow:0 4px 14px rgba(0,0,0,0.35);
          display:flex;align-items:center;justify-content:center;
          font-size:9px;font-weight:800;font-family:'JetBrains Mono',monospace;
        ">GPS</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      L.marker([gpsOrigin.lat, gpsOrigin.lng], { icon: gpsIcon, zIndexOffset: 1200 })
        .bindTooltip('Ваша поточна GPS-позиція (Старт)', {
          direction: 'top',
          offset: [0, -14],
          className: 'yavir-tooltip',
        })
        .addTo(routeLayer);
    }
  }, [computedRoute, routeStops]);

  // Fit route bounds when requested
  useEffect(() => {
    if (!fitRouteSeq || !mapRef.current || routeStops.length < 2) return;
    const latLngs =
      computedRoute && computedRoute.coordinates.length >= 2
        ? computedRoute.coordinates
        : routeStops.map((s) => [s.lat, s.lng] as [number, number]);
    mapRef.current.fitBounds(L.latLngBounds(latLngs), {
      padding: [48, 48],
      maxZoom: 14,
    });
  }, [fitRouteSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  // Render object pins with route sequence numbers
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const routeIndexByPointId = new Map<string, number>();
    routeStops.forEach((stop, idx) => {
      if (stop.pointId) {
        routeIndexByPointId.set(stop.pointId, idx + 1);
      }
    });

    for (const point of points) {
      const state = getPointStateForMonth(point, selectedMonth);
      const isSelected = point.id === selectedPointId;
      const routeNum = routeIndexByPointId.get(point.id) ?? null;
      const size = isSelected ? 38 : routeNum !== null ? 33 : 29;

      const icon = L.divIcon({
        className: 'yavir-pin-wrapper',
        html: buildYavirMarkerHtml(state, isSelected, routeNum),
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([point.latitude, point.longitude], {
        icon,
        zIndexOffset: isSelected ? 1100 : routeNum !== null ? 800 : state === 'planned' ? 400 : 100,
      });

      const assigneeLine = point.assignees.length
        ? `<div style="font-size:10px;color:#e2e2dd;margin-top:2px">Інженери: ${escapeHtml(assigneeNames(point.assignees))}</div>`
        : '';

      marker.bindTooltip(
        `<div style="font-weight:600;font-size:12px;line-height:1.3">${routeNum ? `#${routeNum} · ` : ''}${escapeHtml(point.title)}</div>
         <div style="font-size:11px;color:#b8b8b3;margin-top:2px">${escapeHtml(districtOf(point, districts)?.name ?? '')}${point.address ? ` · ${escapeHtml(point.address)}` : ''}</div>
         ${assigneeLine}`,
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
  }, [points, districts, selectedPointId, selectedMonth, routeStops, onSelectPoint]);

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
    setSearchOpenMobile(false);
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
      x: Math.max(16, Math.round((containerRef.current?.clientWidth ?? 360) / 2 - 120)),
      y: Math.max(60, Math.round((containerRef.current?.clientHeight ?? 500) / 2 - 120)),
    });
  }

  function resetLvivView() {
    setContextSpot(null);
    if (previewPinRef.current && mapRef.current) {
      mapRef.current.removeLayer(previewPinRef.current);
      previewPinRef.current = null;
    }
    mapRef.current?.flyTo([LVIV_CENTER.lat, LVIV_CENTER.lng], LVIV_CENTER.zoom, {
      duration: 0.55,
    });
  }

  function locateMeOnMap() {
    if (!navigator.geolocation) {
      onNotify('Геолокація недоступна у браузері');
      return;
    }
    setLocatingMe(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingMe(false);
        const { latitude, longitude } = pos.coords;
        mapRef.current?.flyTo([latitude, longitude], 13, { duration: 0.6 });
      },
      () => {
        setLocatingMe(false);
        onNotify('Дозвольте доступ до GPS у браузері');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  function confirmCenterPlacement() {
    const c = mapRef.current?.getCenter();
    if (!c) return;
    onMapPickCoordinates(Number(c.lat.toFixed(6)), Number(c.lng.toFixed(6)));
  }

  return (
    <div className="relative w-full h-full select-none">
      <div ref={containerRef} className="w-full h-full" />

      {/* Mobile-friendly Center Crosshair Target during Placement Mode */}
      {isPlacingPoint && (
        <>
          <div className="pointer-events-none absolute inset-0 z-[990] flex items-center justify-center">
            <div className="relative flex items-center justify-center -translate-y-3">
              <div className="w-9 h-9 rounded-full bg-[#fdd746] border-[3px] border-[#111111] shadow-xl flex items-center justify-center text-[#111111] font-bold">
                +
              </div>
              <div className="absolute -bottom-2.5 w-2 h-2 rounded-full bg-[#111111]/40" />
            </div>
          </div>

          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-[1020] w-[calc(100%-24px)] max-w-sm rounded-2xl bg-[#131515] text-white p-3 shadow-2xl flex items-center justify-between gap-2">
            <span className="text-xs leading-snug pl-1">
              Наведіть приціл або торкніться місця на карті
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onCancelPlacing}
                className="rounded-full bg-white/15 hover:bg-white/25 px-3 py-2 text-xs font-medium cursor-pointer touch-manipulation"
              >
                Скасувати
              </button>
              <button
                type="button"
                onClick={confirmCenterPlacement}
                className="inline-flex items-center gap-1 rounded-full bg-[#fdd746] text-[#111111] px-3.5 py-2 text-xs font-semibold cursor-pointer touch-manipulation"
              >
                <Check className="w-3.5 h-3.5" />
                Тут
              </button>
            </div>
          </div>
        </>
      )}

      {/* Top Floating Controls: Responsive for Mobile & Desktop */}
      <div className="absolute top-3 left-3 right-3 z-[950] flex items-start justify-between gap-2 pointer-events-none">
        {/* Address Search: compact icon button on mobile unless expanded, full pill on desktop */}
        <div className="pointer-events-auto">
          <div className={`${searchOpenMobile ? 'block w-[calc(100vw-24px)] sm:w-80' : 'hidden sm:block sm:w-80'}`}>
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
                placeholder="Вулиця або місто на карті..."
                className="w-full bg-transparent text-xs text-[#111111] placeholder:text-[#8a8b87] focus:outline-none"
              />
              {(geoQuery || searchOpenMobile) && (
                <button
                  type="button"
                  onClick={() => {
                    setGeoQuery('');
                    setGeoResults([]);
                    setSearchOpenMobile(false);
                  }}
                  className="p-1 text-[#767773] hover:text-[#111111] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={geoLoading}
                className="ml-1 rounded-full bg-[#131515] text-white text-[11px] font-medium px-2.5 py-1 transition cursor-pointer shrink-0"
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
                    className="w-full text-left px-3.5 py-2.5 hover:bg-[#f7f7f4] transition cursor-pointer touch-manipulation"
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

          {!searchOpenMobile && (
            <button
              type="button"
              onClick={() => setSearchOpenMobile(true)}
              title="Пошук адреси на карті"
              className="sm:hidden h-10 w-10 rounded-full bg-white/95 backdrop-blur-md border border-[#dcdcd6] shadow-md flex items-center justify-center text-[#111111] touch-manipulation"
            >
              <Search className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Layer Switcher & GPS Locate */}
        {!searchOpenMobile && (
          <div className="pointer-events-auto min-w-0 flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={locateMeOnMap}
              title="Моя GPS-позиція"
              className="h-9 w-9 rounded-full bg-white/95 backdrop-blur-md border border-[#dcdcd6] hover:border-[#111111] shadow-sm flex items-center justify-center text-[#111111] transition cursor-pointer touch-manipulation"
            >
              <LocateFixed className={`w-4 h-4 ${locatingMe ? 'animate-pulse text-[#c9a200]' : ''}`} />
            </button>

            <button
              type="button"
              onClick={resetLvivView}
              title="Увесь Львів"
              className="h-9 w-9 md:w-auto md:px-3 rounded-full bg-white/95 backdrop-blur-md border border-[#dcdcd6] hover:border-[#111111] shadow-sm inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#111111] transition cursor-pointer touch-manipulation"
            >
              <Compass className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Львів</span>
            </button>

            <div className="inline-flex items-center rounded-full bg-white/95 backdrop-blur-md border border-[#dcdcd6] shadow-sm p-0.5">
              {(['clean', 'streets', 'satellite'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLayerStyle(key)}
                  className={`rounded-full px-2 sm:px-2.5 py-1 text-[11px] font-medium transition cursor-pointer touch-manipulation ${
                    layerStyle === key
                      ? 'bg-[#131515] text-white'
                      : 'text-[#5e5f5c] hover:text-[#111111]'
                  }`}
                >
                  {TILE_LAYERS[key].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Вийти з повноекранного режиму' : 'Повноекранний режим карти'}
              className={`h-9 w-9 rounded-full border shadow-sm flex items-center justify-center transition cursor-pointer touch-manipulation ${
                isFullscreen
                  ? 'bg-[#131515] text-[#fdd746] border-[#131515]'
                  : 'bg-white/95 backdrop-blur-md text-[#111111] border-[#dcdcd6] hover:border-[#111111]'
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          </div>
        )}
      </div>

      {/* Right-click / Long-press Quick Context Card */}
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
              className="text-[#767773] hover:text-[#111111] cursor-pointer p-1"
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
              className="w-full rounded-full bg-[#fdd746] hover:bg-[#f5cb22] text-[#111111] font-semibold text-xs py-2 px-3 flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation"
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
              className="w-full rounded-full bg-[#f3f3f0] hover:bg-[#e8e8e3] text-[#111111] font-medium text-[11px] py-1.5 px-3 flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation"
            >
              <Copy className="w-3 h-3" />
              Копіювати координати
            </button>
          </div>
        </div>
      )}

      {/* Desktop Legend (hidden during mobile placement so map stays uncluttered on phone) */}
      {!isPlacingPoint && (
        <div className="hidden sm:block absolute bottom-4 left-3.5 z-[900] rounded-2xl border border-[#dcdcd6] bg-white/95 backdrop-blur-md px-3.5 py-2.5 shadow-[0_4px_18px_rgba(17,17,17,0.07)] text-[11px] text-[#4a4b48] space-y-1.5">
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
            <span>Правий клік або довге натискання — додати об’єкт у точку</span>
          </div>
        </div>
      )}
    </div>
  );
}
