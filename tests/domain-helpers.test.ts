import { describe, expect, it } from 'vitest';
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
      assignedToEmail: null,
      assignedToName: null,
      createdByEmail: 'admin@security.ua',
      createdByName: 'Адмін',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      comments: [],
      events: [
        {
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
