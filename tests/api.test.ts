import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { buildApp } from '../src/server/app.js';
import { createDatabase, type AppDatabase } from '../src/server/db/client.js';
import type { TokenVerifier, VerifiedIdentity } from '../src/server/auth/verifier.js';
import type { FastifyInstance } from 'fastify';

class FakeFirebaseVerifier implements TokenVerifier {
  private tokens = new Map<string, VerifiedIdentity>();

  register(token: string, identity: VerifiedIdentity) {
    this.tokens.set(token, identity);
  }

  async verifyToken(token: string): Promise<VerifiedIdentity> {
    const found = this.tokens.get(token);
    if (!found) {
      throw new Error('Invalid Firebase ID token');
    }
    return found;
  }
}

describe('HTTP API, Firebase Email Access Gate & Shared State', () => {
  let dbHandle: AppDatabase;
  let verifier: FakeFirebaseVerifier;
  let app: FastifyInstance;

  beforeEach(async () => {
    dbHandle = await createDatabase('memory://');
    verifier = new FakeFirebaseVerifier();

    verifier.register('token-admin', {
      uid: 'uid-1',
      email: 'admin@security.ua',
      name: 'Сергій Адмін',
    });
    verifier.register('token-engineer', {
      uid: 'uid-2',
      email: 'engineer@security.ua',
      name: 'Тарас Інженер',
    });
    verifier.register('token-stranger', {
      uid: 'uid-3',
      email: 'stranger@gmail.com',
      name: 'Сторонній Користувач',
    });

    app = await buildApp({
      db: dbHandle.db,
      tokenVerifier: verifier,
      allowedEmails: ['admin@security.ua', 'engineer@security.ua'],
    });
  });

  afterEach(async () => {
    await app.close();
    await dbHandle.close();
  });

  it('rejects unauthenticated requests with 401 and non-allowlisted Firebase users with 403', async () => {
    const unauth = await app.inject({
      method: 'GET',
      url: '/api/points',
    });
    expect(unauth.statusCode).toBe(401);

    const strangerMe = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: 'Bearer token-stranger' },
    });
    expect(strangerMe.statusCode).toBe(200);
    expect(strangerMe.json()).toMatchObject({
      authenticated: true,
      hasAccess: false,
      email: 'stranger@gmail.com',
    });

    const strangerPoints = await app.inject({
      method: 'GET',
      url: '/api/points',
      headers: { authorization: 'Bearer token-stranger' },
    });
    expect(strangerPoints.statusCode).toBe(403);
    expect(strangerPoints.json().code).toBe('ACCESS_DENIED');
  });

  it('shares points, monthly service completion, and notes across authorized users and emits live updates', async () => {
    const broadcastedEvents: string[] = [];
    const unsubscribe = app.broadcaster.subscribe((evt) => {
      broadcastedEvents.push(evt.type);
    });

    // Admin creates a security object in Lviv
    const createPointRes = await app.inject({
      method: 'POST',
      url: '/api/points',
      headers: { authorization: 'Bearer token-admin' },
      payload: {
        title: 'Ювелірний салон Львів-Центр',
        region: 'Львівська',
        address: 'пл. Ринок, 10',
        latitude: 49.8419,
        longitude: 24.0315,
        description: 'Тривожна кнопка + датчики розбиття скла',
      },
    });
    expect(createPointRes.statusCode).toBe(201);
    const createdPoint = createPointRes.json();

    // Admin schedules maintenance for December 2026
    const createEventRes = await app.inject({
      method: 'POST',
      url: `/api/points/${createdPoint.id}/events`,
      headers: { authorization: 'Bearer token-admin' },
      payload: {
        title: 'Регламентне ТО тривожної кнопки',
        serviceMonth: '2026-12',
        scheduledDate: '2026-12-19',
        notes: 'Узгодити візит з адміністратором залу',
      },
    });
    expect(createEventRes.statusCode).toBe(201);
    const createdEvent = createEventRes.json();

    // Engineer marks maintenance completed and leaves a comment
    const completeRes = await app.inject({
      method: 'PATCH',
      url: `/api/events/${createdEvent.id}`,
      headers: { authorization: 'Bearer token-engineer' },
      payload: {
        status: 'completed',
        notes: 'Перевірено передачу сигналу на ПЦС — час реакції 1.2с',
      },
    });
    expect(completeRes.statusCode).toBe(200);
    expect(completeRes.json()).toMatchObject({
      status: 'completed',
      serviceMonth: '2026-12',
      performedByEmail: 'engineer@security.ua',
      performedByName: 'Тарас Інженер',
    });

    const commentRes = await app.inject({
      method: 'POST',
      url: `/api/points/${createdPoint.id}/comments`,
      headers: { authorization: 'Bearer token-engineer' },
      payload: {
        content: 'Датчик біля вхідних дверей перенесено вище на 15 см.',
      },
    });
    expect(commentRes.statusCode).toBe(201);

    // Admin fetches shared map and sees engineer's changes
    const sharedListRes = await app.inject({
      method: 'GET',
      url: '/api/points',
      headers: { authorization: 'Bearer token-admin' },
    });
    expect(sharedListRes.statusCode).toBe(200);
    const points = sharedListRes.json();
    expect(points).toHaveLength(1);
    expect(points[0].events[0].status).toBe('completed');
    expect(points[0].events[0].performedByName).toBe('Тарас Інженер');
    expect(points[0].comments[0].authorName).toBe('Тарас Інженер');

    expect(broadcastedEvents).toEqual([
      'point:created',
      'event:created',
      'event:updated',
      'comment:created',
    ]);
    unsubscribe();
  });

  it('allows only admins to grant access to new company emails', async () => {
    verifier.register('token-new', {
      uid: 'uid-4',
      email: 'newcolleague@security.ua',
      name: 'Марія Оператор',
    });

    const forbiddenAttempt = await app.inject({
      method: 'POST',
      url: '/api/access/users',
      headers: { authorization: 'Bearer token-engineer' },
      payload: {
        email: 'newcolleague@security.ua',
        displayName: 'Марія Оператор',
        role: 'member',
      },
    });
    expect(forbiddenAttempt.statusCode).toBe(403);

    const adminGrant = await app.inject({
      method: 'POST',
      url: '/api/access/users',
      headers: { authorization: 'Bearer token-admin' },
      payload: {
        email: 'newcolleague@security.ua',
        displayName: 'Марія Оператор',
        role: 'member',
      },
    });
    expect(adminGrant.statusCode).toBe(201);

    const newColleagueAccess = await app.inject({
      method: 'GET',
      url: '/api/points',
      headers: { authorization: 'Bearer token-new' },
    });
    expect(newColleagueAccess.statusCode).toBe(200);
  });

  it('puts an admin-defined status on an unfinished job and clears it on completion', async () => {
    const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, token: string, payload?: object) =>
      app.inject({ method, url, payload, headers: { authorization: `Bearer ${token}` } });

    const defaults = (await call('GET', '/api/statuses', 'token-engineer')).json();
    const parts = defaults.find((s: { name: string }) => s.name === 'Чекає запчастини').id;
    const extra = (await call('POST', '/api/statuses', 'token-admin', { name: 'Немає доступу' })).json().id;

    const point = (
      await call('POST', '/api/points', 'token-engineer', {
        title: 'Офіс', region: 'Львівська', latitude: 49.8, longitude: 24,
      })
    ).json();
    const event = (
      await call('POST', `/api/points/${point.id}/events`, 'token-engineer', {
        title: 'Заміна АКБ', serviceMonth: '2026-12', customStatusId: parts,
      })
    ).json();
    expect(event).toMatchObject({ status: 'planned', customStatusId: parts });

    const patch = async (body: object) =>
      (await call('PATCH', `/api/events/${event.id}`, 'token-engineer', body)).json();
    expect((await patch({ notes: 'чекаємо' })).customStatusId).toBe(parts);
    expect((await patch({ customStatusId: extra })).customStatusId).toBe(extra);

    await call('DELETE', `/api/statuses/${extra}`, 'token-admin');
    const reloaded = (await call('GET', `/api/points/${point.id}`, 'token-engineer')).json();
    expect(reloaded.events[0]).toMatchObject({ status: 'planned', customStatusId: null });

    await patch({ customStatusId: parts });
    expect(await patch({ status: 'completed' })).toMatchObject({ status: 'completed', customStatusId: null });
    expect((await patch({ customStatusId: parts })).customStatusId).toBeNull();
  });
});
