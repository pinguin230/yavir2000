import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { ServicePointDto } from '../../shared/schemas.js';
import {
  UKRAINE_BOUNDS,
  UKRAINE_CENTER,
  UKRAINE_OUTLINE_COORDS,
} from '../../shared/ukraine.js';
import { getPointStateForMonth, type PointMonthState } from '../lib/months.js';

interface UkraineMapProps {
  points: ServicePointDto[];
  selectedPointId: string | null;
  selectedMonth: string | 'all';
  isPlacingPoint: boolean;
  focusTarget: { lat: number; lng: number; zoom?: number; seq: number } | null;
  onSelectPoint: (pointId: string) => void;
  onMapPickCoordinates: (lat: number, lng: number) => void;
}

function buildMarkerHtml(state: PointMonthState, isSelected: boolean): string {
  const palette =
    state === 'completed'
      ? { bg: '#10b981', ring: 'rgba(16,185,129,0.35)', glyph: '✓' }
      : state === 'planned'
        ? { bg: '#f59e0b', ring: 'rgba(245,158,11,0.38)', glyph: '!' }
        : { bg: '#3b82f6', ring: 'rgba(59,130,246,0.32)', glyph: '•' };

  const size = isSelected ? 38 : 30;
  const border = isSelected ? '3px solid #ffffff' : '2px solid #0f172a';
  const shadow = isSelected
    ? `0 0 0 7px ${palette.ring}, 0 8px 18px rgba(0,0,0,0.55)`
    : `0 0 0 4px ${palette.ring}, 0 4px 10px rgba(0,0,0,0.45)`;

  return `
    <div style="
      width:${size}px;
      height:${size}px;
      border-radius:9999px;
      background:${palette.bg};
      border:${border};
      box-shadow:${shadow};
      display:flex;
      align-items:center;
      justify-content:center;
      color:#020617;
      font-weight:800;
      font-size:${isSelected ? 16 : 13}px;
      transition:transform 120ms ease;
    ">${palette.glyph}</div>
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
}: UkraineMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const placingRef = useRef(isPlacingPoint);
  const pickCallbackRef = useRef(onMapPickCoordinates);

  placingRef.current = isPlacingPoint;
  pickCallbackRef.current = onMapPickCoordinates;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const maxBounds = L.latLngBounds(
      [UKRAINE_BOUNDS.minLat - 1.5, UKRAINE_BOUNDS.minLng - 2.5],
      [UKRAINE_BOUNDS.maxLat + 1.5, UKRAINE_BOUNDS.maxLng + 2.5],
    );

    const map = L.map(containerRef.current, {
      center: [UKRAINE_CENTER.lat, UKRAINE_CENTER.lng],
      zoom: UKRAINE_CENTER.zoom,
      minZoom: 5,
      maxZoom: 18,
      maxBounds,
      maxBoundsViscosity: 0.75,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    // Підсвічування контуру України
    L.polyline(UKRAINE_OUTLINE_COORDS, {
      color: '#10b981',
      weight: 2,
      opacity: 0.55,
      dashArray: '6 4',
      interactive: false,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    markersLayerRef.current = markersLayer;

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!placingRef.current) return;
      pickCallbackRef.current(
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6)),
      );
    });

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Cursor feedback during placement mode
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = isPlacingPoint ? 'crosshair' : '';
  }, [isPlacingPoint]);

  // Render markers whenever points, selectedPointId or selectedMonth change
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    for (const point of points) {
      const state = getPointStateForMonth(point, selectedMonth);
      const isSelected = point.id === selectedPointId;
      const size = isSelected ? 38 : 30;

      const icon = L.divIcon({
        className: 'security-marker-icon',
        html: buildMarkerHtml(state, isSelected),
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([point.latitude, point.longitude], {
        icon,
        zIndexOffset: isSelected ? 1000 : 0,
      });

      marker.bindTooltip(
        `<div style="font-weight:600">${point.title}</div><div style="font-size:11px;opacity:0.8">${point.region}</div>`,
        { direction: 'top', offset: [0, -14] },
      );

      marker.on('click', () => {
        if (placingRef.current) return;
        onSelectPoint(point.id);
      });

      marker.addTo(layer);
    }
  }, [points, selectedPointId, selectedMonth, onSelectPoint]);

  // Smooth flyTo when user picks a point or region
  useEffect(() => {
    if (!focusTarget || !mapRef.current) return;
    mapRef.current.flyTo(
      [focusTarget.lat, focusTarget.lng],
      focusTarget.zoom ?? Math.max(mapRef.current.getZoom(), 11),
      { duration: 0.6 },
    );
  }, [focusTarget]);

  return <div ref={containerRef} className="w-full h-full" />;
}
