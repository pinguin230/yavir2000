import { isQuickMark } from '../src/client/lib/months.js';
import type { ServiceEventDto } from '../src/shared/schemas.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reverseGeocode } from '../src/client/lib/geocode.js';
import { loadMapView, saveMapView } from '../src/client/lib/map-view.js';
import { detectNearestRegion } from '../src/shared/ukraine.js';
import {
  formatServiceMonth,
  getPointStateForMonth,
  shiftYearMonth,
} from '../src/client/lib/months.js';
import { createDatabase } from '../src/server/db/client.js';
import { seedDemoDataIfEmpty } from '../src/server/db/seed.js';
import { MapRepository } from '../src/server/repositories/map-repository.js';
import type { ServicePointDto } from '../src/shared/schemas.js';

describe('Ukraine Region Detection, Monthly State & Demo Seed', () => {
  it('detects nearest Ukrainian region by coordinates', () => {
    expect(detectNearestRegion(50.4501, 30.5234)).toBe('м. Київ');
    expect(detectNearestRegion(49.8397, 24.0297)).toBe('Львівська');
    expect(detectNearestRegion(46.4825, 30.7233)).toBe('Одеська');
  });

  it('formats YYYY-MM in Ukrainian and computes point monthly status accurately', () => {
    expect(formatServiceMonth('2026-12')).toBe('Грудень 2026');
    expect(formatServiceMonth('2026-01')).toBe('Січень 2026');
    expect(shiftYearMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftYearMonth('2026-01', -1)).toBe('2025-12');

    const samplePoint: ServicePointDto = {
      id: '11111111-1111-1111-1111-111111111111',
      title: 'Тестовий об’єкт',
      region: 'Київська',
      address: '',
      latitude: 50.4,
      longitude: 30.5,
      description: '',
      assignees: [],
      districtId: null,
      createdByEmail: 'admin@security.ua',
      createdByName: 'Адмін',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      comments: [],
      events: [
        {
          customStatusId: null,
          id: 'e1',
          pointId: '11111111-1111-1111-1111-111111111111',
          title: 'ТО листопад',
          serviceMonth: '2026-11',
          scheduledDate: '2026-11-10',
          status: 'completed',
          performedByEmail: 'engineer@security.ua',
          performedByName: 'Тарас',
          completedAt: new Date().toISOString(),
          notes: '',
          createdByEmail: 'admin@security.ua',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: 'e2',
          pointId: '11111111-1111-1111-1111-111111111111',
          title: 'ТО грудень',
          serviceMonth: '2026-12',
          scheduledDate: '2026-12-20',
          status: 'planned',
          customStatusId: null,
          performedByEmail: null,
          performedByName: null,
          completedAt: null,
          notes: '',
          createdByEmail: 'admin@security.ua',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    };

    expect(getPointStateForMonth(samplePoint, '2026-11')).toBe('completed');
    expect(getPointStateForMonth(samplePoint, '2026-12')).toBe('planned');
    expect(getPointStateForMonth(samplePoint, '2026-10')).toBe('none');
  });

  it('seeds demo security objects idempotently only when database is empty', async () => {
    const handle = await createDatabase('memory://');
    try {
      const firstRun = await seedDemoDataIfEmpty(handle.db);
      expect(firstRun).toBe(true);

      const secondRun = await seedDemoDataIfEmpty(handle.db);
      expect(secondRun).toBe(false);

      const points = await new MapRepository(handle.db).listPoints();
      expect(points.length).toBe(5);
    } finally {
      await handle.close();
    }
  });
});

describe('Reverse geocoding of a map click', () => {
  afterEach(() => vi.unstubAllGlobals());

  const answer = (body: unknown, ok = true) =>
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => body })));

  it('returns a short street address and the real region', async () => {
    answer({
      display_name: '10, вулиця Шевченка, Стрий, Львівська область, Україна',
      address: { road: 'вулиця Шевченка', house_number: '10', city: 'Стрий', state: 'Львівська область' },
    });
    expect(await reverseGeocode(49.26, 23.85)).toEqual({
      address: 'вулиця Шевченка, 10, Стрий',
      region: 'Львівська',
    });
  });

  it('recognises Kyiv city, which has no oblast in the answer', async () => {
    answer({ display_name: 'Хрещатик, Київ', address: { road: 'Хрещатик', city: 'Київ' } });
    expect(await reverseGeocode(50.45, 30.52)).toEqual({ address: 'Хрещатик, Київ', region: 'м. Київ' });
  });

  it('returns null when the service has nothing or is unavailable', async () => {
    answer({ error: 'Unable to geocode' });
    expect(await reverseGeocode(45, 31)).toBeNull();
    answer({}, false);
    expect(await reverseGeocode(45, 31)).toBeNull();
  });
});

describe('Remembered map view', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  };

  it('keeps layer and area per user', () => {
    const storage = memory();
    saveMapView(storage, 'A@x.ua', { lat: 49.8, lng: 24, zoom: 13 });
    saveMapView(storage, 'a@x.ua', { layer: 'satellite' });
    expect(loadMapView(storage, 'a@x.ua')).toEqual({ layer: 'satellite', lat: 49.8, lng: 24, zoom: 13 });
    expect(loadMapView(storage, 'b@x.ua')).toEqual({});
  });

  it('ignores damaged saved data', () => {
    const storage = memory();
    storage.setItem('map-view:a@x.ua', '{broken');
    expect(loadMapView(storage, 'a@x.ua')).toEqual({});
  });
});

describe('removing a wrong "done" mark', () => {
  const event = (patch: Partial<ServiceEventDto>): ServiceEventDto => ({
    id: '1',
    pointId: 'p',
    title: 'Планове ТО (Грудень 2026)',
    serviceMonth: '2026-12',
    scheduledDate: '2026-12-19',
    status: 'completed',
    customStatusId: null,
    performedByEmail: 'a@b.ua',
    performedByName: null,
    completedAt: '2026-12-19T10:00:00.500Z',
    notes: '',
    createdByEmail: 'a@b.ua',
    createdAt: '2026-12-19T10:00:00.000Z',
    updatedAt: '2026-12-19T10:00:00.000Z',
    ...patch,
  });

  it('knows a record made by the one-tap button, which can simply be deleted', () => {
    expect(isQuickMark(event({}))).toBe(true);
    expect(isQuickMark(event({ title: 'Планове технічне обслуговування (Грудень 2026)' }))).toBe(true);
  });

  it('keeps a job that was planned earlier or carries its own text', () => {
    expect(isQuickMark(event({ createdAt: '2026-12-01T09:00:00.000Z' }))).toBe(false);
    expect(isQuickMark(event({ title: 'Заміна АКБ' }))).toBe(false);
    expect(isQuickMark(event({ notes: 'замінили датчик' }))).toBe(false);
  });
});
