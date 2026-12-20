import { PGlite } from '@electric-sql/pglite';
import { runMigrations } from '../src/server/db/client.js';
import { describe, expect, it } from 'vitest';
import {
  haversineDistanceKm,
  optimizeRouteStops,
  type RouteNode,
} from '../src/shared/routing.js';
import { createDatabase } from '../src/server/db/client.js';
import { buildApp } from '../src/server/app.js';
import type { TokenVerifier, VerifiedIdentity } from '../src/server/auth/verifier.js';

class StaticVerifier implements TokenVerifier {
  constructor(private readonly map: Record<string, VerifiedIdentity>) {}
  async verifyToken(token: string): Promise<VerifiedIdentity> {
    const id = this.map[token];
    if (!id) throw new Error('Invalid token');
    return id;
  }
}

describe('Optimal Multi-Stop Routing & Colleague Assignment', () => {
  describe('Multi-stop route optimization (Nearest-Neighbor + 2-Opt)', () => {
    it('computes realistic distance in km between Ukrainian coordinates', () => {
      // Kyiv to Poltava ~ 300-310 km air distance
      const dist = haversineDistanceKm(
        { lat: 50.4501, lng: 30.5234 },
        { lat: 49.5895, lng: 34.5512 },
      );
      expect(dist).toBeGreaterThan(280);
      expect(dist).toBeLessThan(330);
    });

    it('reorders zig-zag stops into an optimal geographic sequence starting from the first stop', () => {
      // Along West -> East corridor: Lviv -> Rivne -> Zhytomyr -> Kyiv -> Poltava
      // Scrambled input starting at Lviv: Lviv -> Poltava -> Rivne -> Kyiv -> Zhytomyr
      const scrambled: RouteNode[] = [
        { id: 'lviv', label: 'Львів', lat: 49.8397, lng: 24.0297 },
        { id: 'poltava', label: 'Полтава', lat: 49.5895, lng: 34.5512 },
        { id: 'rivne', label: 'Рівне', lat: 50.6199, lng: 26.2516 },
        { id: 'kyiv', label: 'Київ', lat: 50.4501, lng: 30.5234 },
        { id: 'zhytomyr', label: 'Житомир', lat: 50.2547, lng: 28.6587 },
      ];

      const result = optimizeRouteStops(scrambled);
      expect(result.ordered.map((n) => n.id)).toEqual([
        'lviv',
        'rivne',
        'zhytomyr',
        'kyiv',
        'poltava',
      ]);
      expect(result.totalAirDistanceKm).toBeLessThan(900);
    });
  });

  describe('Assigning objects to colleagues via PostgreSQL & API', () => {
    it('creates, reassigns, and unassigns responsible colleagues on map points', async () => {
      const dbHandle = await createDatabase('memory://');
      const verifier = new StaticVerifier({
        'tok-admin': { uid: 'u1', email: 'admin@security.ua', name: 'Олександр Коваль' },
        'tok-tech': { uid: 'u2', email: 'engineer@security.ua', name: 'Тарас Мельник' },
      });

      const app = await buildApp({
        db: dbHandle.db,
        tokenVerifier: verifier,
        allowedEmails: ['admin@security.ua', 'engineer@security.ua'],
      });

      try {
        const engineer = { email: 'engineer@security.ua', name: 'Тарас Мельник' };
        const admin = { email: 'admin@security.ua', name: 'Олександр Коваль' };
        const call = (method: 'GET' | 'POST' | 'PATCH', url: string, payload?: object) =>
          app.inject({ method, url, payload, headers: { authorization: 'Bearer tok-admin' } });
        const countFor = async (who: string) => (await call('GET', `/api/points?assignedTo=${who}`)).json().length;

        // Two colleagues on one object; a repeated email counts once
        const createRes = await call('POST', '/api/points', {
          title: 'Аптека Полтава-Центр',
          region: 'Полтавська',
          latitude: 49.588,
          longitude: 34.554,
          assignees: [engineer, admin, { ...engineer, email: 'ENGINEER@security.ua' }],
        });
        expect(createRes.statusCode).toBe(201);
        const created = createRes.json();
        expect(created.assignees).toEqual([engineer, admin]);
        expect(await countFor(engineer.email)).toBe(1);
        expect(await countFor(admin.email)).toBe(1);
        expect(await countFor('unassigned')).toBe(0);

        // An unrelated update keeps them
        const renamed = await call('PATCH', `/api/points/${created.id}`, { title: 'Аптека' });
        expect(renamed.json().assignees).toEqual([engineer, admin]);

        const one = await call('PATCH', `/api/points/${created.id}`, { assignees: [admin] });
        expect(one.json().assignees).toEqual([admin]);
        expect(await countFor(engineer.email)).toBe(0);

        const none = await call('PATCH', `/api/points/${created.id}`, { assignees: [] });
        expect(none.json().assignees).toEqual([]);
        expect(await countFor('unassigned')).toBe(1);
      } finally {
        await app.close();
        await dbHandle.close();
      }
    });
  });
});

describe('Upgrading a database that had one assignee per point', () => {
  it('carries the existing assignment over, only once', async () => {
    const client = new PGlite();
    await runMigrations((q) => client.exec(q));
    await client.exec(`
      DROP TABLE point_assignees;
      INSERT INTO service_points (title, region, latitude, longitude, assigned_to_email, assigned_to_name, created_by_email, created_by_name)
      VALUES ('Старий', 'Львівська', 49.8, 24, 'engineer@security.ua', 'Тарас', 'a@x.ua', 'A');
    `);
    await runMigrations((q) => client.exec(q));
    const rows = async () => (await client.query('SELECT email, name FROM point_assignees')).rows;
    expect(await rows()).toEqual([{ email: 'engineer@security.ua', name: 'Тарас' }]);

    await client.exec('DELETE FROM point_assignees');
    await runMigrations((q) => client.exec(q));
    expect(await rows()).toEqual([]);
    await client.close();
  });

  describe('Binding objects to Lviv districts', () => {
    it('stores a chosen district and falls back when it is removed', async () => {
      const dbHandle = await createDatabase('memory://');
      const app = await buildApp({
        db: dbHandle.db,
        tokenVerifier: new StaticVerifier({
          'tok-admin': { uid: 'u1', email: 'admin@security.ua', name: 'Олександр Коваль' },
        }),
        allowedEmails: ['admin@security.ua'],
      });

      try {
        const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
          app.inject({ method, url, payload, headers: { authorization: 'Bearer tok-admin' } });

        const list = (await call('GET', '/api/districts')).json() as { id: number; name: string }[];
        expect(list.map((d) => d.name)).toContain('Галицький');
        expect((await call('DELETE', `/api/districts/${list[0]!.id}`)).statusCode).toBe(400);

        const custom = (await call('POST', '/api/districts', { name: 'Винники' })).json();
        const created = (
          await call('POST', '/api/points', {
            title: 'Склад у Винниках',
            region: 'Львівська',
            latitude: 49.815,
            longitude: 24.13,
            districtId: custom.id,
          })
        ).json();
        expect(created.districtId).toBe(custom.id);

        const renamed = await call('PATCH', `/api/points/${created.id}`, { title: 'Склад №2' });
        expect(renamed.json().districtId).toBe(custom.id);

        expect((await call('DELETE', `/api/districts/${custom.id}`)).statusCode).toBe(204);
        expect((await call('GET', `/api/points/${created.id}`)).json().districtId).toBeNull();
      } finally {
        await app.close();
        await dbHandle.close();
      }
    });
  });
});
