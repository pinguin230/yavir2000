import { describe, expect, it } from 'vitest';
import {
  baseDistrictName,
  buildDistrictShapes,
  labelPoint,
  districtOf,
  isInLviv,
  shapeContains,
} from '../src/client/lib/districts.js';
import { BASE_DISTRICTS } from '../src/shared/district-names.js';

const districts = [...BASE_DISTRICTS, 'Винники'].map((name, i) => ({ id: i + 1, name }));
const idOf = (name: string) => districts.find((d) => d.name === name)!.id;
const at = (latitude: number, longitude: number, district: string | null = null) => ({
  latitude,
  longitude,
  districtId: district ? idOf(district) : null,
});

const rynok = at(49.8419, 24.0316);

function shapesFor(points: ReturnType<typeof at>[]) {
  const shapes = buildDistrictShapes(districts, points);
  return (name: string, p: { latitude: number; longitude: number }) =>
    shapeContains(shapes.find((s) => s.name === name)!.polygons, p.latitude, p.longitude);
}

describe('Lviv districts', () => {
  it('finds the official district of a place', () => {
    expect(baseDistrictName(rynok.latitude, rynok.longitude)).toBe('Галицький');
    expect(baseDistrictName(50.4378, 30.5267)).toBeNull();
  });

  it('covers the oblast around the city', () => {
    expect(baseDistrictName(49.35, 23.506)).toBe('Дрогобицький');
    expect(baseDistrictName(49.7153, 23.9044)).toBe('Львівський');
    expect(isInLviv(at(49.35, 23.506))).toBe(true);
  });

  it('puts every district label inside its district, the ring around the city included', () => {
    for (const shape of buildDistrictShapes(districts, [])) {
      if (!shape.polygons.length) continue;
      const label = labelPoint(shape.polygons);
      expect(shapeContains(shape.polygons, label.lat, label.lng), shape.name).toBe(true);
    }
  });

  it('binds a point by hand first, then by coordinates', () => {
    expect(districtOf(rynok, districts)?.name).toBe('Галицький');
    expect(districtOf({ ...rynok, districtId: idOf('Сихівський') }, districts)?.name).toBe('Сихівський');
  });

  it('shows only points in or right next to Lviv', () => {
    expect(isInLviv(rynok)).toBe(true);
    expect(isInLviv(at(46.5192, 30.6785))).toBe(false);
    expect(isInLviv(at(46.5192, 30.6785, 'Галицький'))).toBe(false);
  });

  it('keeps official borders while every point is where it lies', () => {
    const has = shapesFor([rynok]);
    expect(has('Галицький', rynok)).toBe(true);
    expect(has('Залізничний', rynok)).toBe(false);
    expect(has('Винники', rynok)).toBe(false);
  });

  it('moves the border so a reassigned point lands in its district', () => {
    const moved = { ...rynok, districtId: idOf('Залізничний') };
    const neighbour = at(49.838, 24.022);
    const has = shapesFor([moved, neighbour]);
    expect(has('Залізничний', moved)).toBe(true);
    expect(has('Галицький', moved)).toBe(false);
    expect(has('Галицький', neighbour)).toBe(true);
  });

  it('builds a custom district around its points', () => {
    const a = at(49.8419, 24.0316, 'Винники');
    const b = at(49.845, 24.04, 'Винники');
    const has = shapesFor([a, b]);
    expect(has('Винники', a)).toBe(true);
    expect(has('Винники', b)).toBe(true);
    expect(has('Галицький', a)).toBe(false);
  });
});
