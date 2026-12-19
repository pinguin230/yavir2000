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
        // Create point assigned initially to engineer@security.ua
        const createRes = await app.inject({
          method: 'POST',
          url: '/api/points',
          headers: { authorization: 'Bearer tok-admin' },
          payload: {
            title: 'Аптека Полтава-Центр',
            region: 'Полтавська',
            address: 'вул. Соборності, 12',
            latitude: 49.588,
            longitude: 34.554,
            description: 'ППК Yavir Hub',
            assignedToEmail: 'engineer@security.ua',
            assignedToName: 'Тарас Мельник',
          },
        });
        expect(createRes.statusCode).toBe(201);
        const created = createRes.json();
        expect(created.assignedToEmail).toBe('engineer@security.ua');
        expect(created.assignedToName).toBe('Тарас Мельник');

        // Reassign to admin
        const patchRes = await app.inject({
          method: 'PATCH',
          url: `/api/points/${created.id}`,
          headers: { authorization: 'Bearer tok-admin' },
          payload: {
            assignedToEmail: 'admin@security.ua',
            assignedToName: 'Олександр Коваль',
          },
        });
        expect(patchRes.statusCode).toBe(200);
        expect(patchRes.json().assignedToEmail).toBe('admin@security.ua');

        // Filter points by assignee query param
        const filteredTech = await app.inject({
          method: 'GET',
          url: '/api/points?assignedTo=engineer@security.ua',
          headers: { authorization: 'Bearer tok-tech' },
        });
        expect(filteredTech.json()).toHaveLength(0);

        const filteredAdmin = await app.inject({
          method: 'GET',
          url: '/api/points?assignedTo=admin@security.ua',
          headers: { authorization: 'Bearer tok-tech' },
        });
        expect(filteredAdmin.json()).toHaveLength(1);

        // Unassign colleague (set null)
        const unassignRes = await app.inject({
          method: 'PATCH',
          url: `/api/points/${created.id}`,
          headers: { authorization: 'Bearer tok-admin' },
          payload: {
            assignedToEmail: null,
            assignedToName: null,
          },
        });
        expect(unassignRes.statusCode).toBe(200);
        expect(unassignRes.json().assignedToEmail).toBeNull();
      } finally {
        await app.close();
        await dbHandle.close();
      }
    });
  });
});
