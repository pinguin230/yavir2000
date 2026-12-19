import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { createDatabase, type AppDatabase } from '../src/server/db/client.js';
import { AccessRepository } from '../src/server/repositories/access-repository.js';
import { MapRepository } from '../src/server/repositories/map-repository.js';
import { createPointSchema, createEventSchema } from '../src/shared/schemas.js';

describe('Domain Schemas & PostgreSQL Repositories', () => {
  let dbHandle: AppDatabase;
  let accessRepo: AccessRepository;
  let mapRepo: MapRepository;

  beforeEach(async () => {
    dbHandle = await createDatabase('memory://');
    accessRepo = new AccessRepository(dbHandle.db);
    mapRepo = new MapRepository(dbHandle.db);
  });

  afterEach(async () => {
    await dbHandle.close();
  });

  describe('Zod validation for Ukraine map coordinates and service months', () => {
    it('accepts valid coordinates inside Ukraine and rejects coordinates outside Ukraine', () => {
      const validKyiv = createPointSchema.safeParse({
        title: 'Офіс Пульт-Центр',
        region: 'Київська',
        address: 'вул. Хрещатик, 22',
        latitude: 50.4501,
        longitude: 30.5234,
        description: 'Ajax Hub 2 Plus + 12 камер',
      });
      expect(validKyiv.success).toBe(true);

      const outsideUkraine = createPointSchema.safeParse({
        title: 'Точка поза Україною',
        region: 'Київська',
        address: 'Невідомо',
        latitude: 35.6762,
        longitude: 139.6503,
        description: '',
      });
      expect(outsideUkraine.success).toBe(false);
    });

    it('validates YYYY-MM format for serviceMonth', () => {
      const validEvent = createEventSchema.safeParse({
        title: 'Планове ТО сигналізації',
        serviceMonth: '2026-12',
        scheduledDate: '2026-12-21',
        notes: 'Перевірити резервне живлення',
      });
      expect(validEvent.success).toBe(true);

      const invalidMonth = createEventSchema.safeParse({
        title: 'Планове ТО',
        serviceMonth: '12/2026',
      });
      expect(invalidMonth.success).toBe(false);
    });
  });

  describe('AccessRepository (email allowlist)', () => {
    it('seeds allowed emails with normalized lowercase and grants admin to first email', async () => {
      await accessRepo.seedAllowedEmails(['Admin@Security.UA', ' Tech1@Security.ua ']);

      const admin = await accessRepo.findByEmail('admin@security.ua');
      expect(admin).not.toBeNull();
      expect(admin?.role).toBe('admin');

      const tech = await accessRepo.findByEmail('TECH1@security.ua');
      expect(tech).not.toBeNull();
      expect(tech?.role).toBe('member');

      const stranger = await accessRepo.findByEmail('random@gmail.com');
      expect(stranger).toBeNull();
    });

    it('allows adding new users and prevents deleting the last admin', async () => {
      await accessRepo.seedAllowedEmails(['admin@security.ua']);
      const admin = await accessRepo.findByEmail('admin@security.ua');
      expect(admin).not.toBeNull();

      await expect(accessRepo.removeUser(admin!.id)).rejects.toThrow(/останнього адміністратора/i);

      const added = await accessRepo.addUser({
        email: 'engineer2@security.ua',
        displayName: 'Іван Петренко',
        role: 'member',
      });
      expect(added.email).toBe('engineer2@security.ua');
      expect(added.displayName).toBe('Іван Петренко');

      await accessRepo.removeUser(added.id);
      expect(await accessRepo.findByEmail('engineer2@security.ua')).toBeNull();
    });
  });

  describe('MapRepository (points, service events by month/person/time, comments)', () => {
    it('creates a point, tracks service event completion with who & when, and stores comments', async () => {
      const point = await mapRepo.createPoint({
        title: 'Логістичний склад Бровари',
        region: 'Київська',
        address: 'Броварська кільцева, 14',
        latitude: 50.5114,
        longitude: 30.7903,
        description: 'Периметральна охорона + СКУД',
        createdByEmail: 'dispatcher@security.ua',
        createdByName: 'Олена Диспетчер',
      });

      expect(point.id).toBeTruthy();
      expect(point.events).toEqual([]);
      expect(point.comments).toEqual([]);

      const plannedEvent = await mapRepo.createEvent(point.id, {
        title: 'Щомісячне обслуговування грудень',
        serviceMonth: '2026-12',
        scheduledDate: '2026-12-22',
        notes: 'Взяти акумулятор 12V 7Ah',
        createdByEmail: 'dispatcher@security.ua',
      });

      expect(plannedEvent.status).toBe('planned');
      expect(plannedEvent.completedAt).toBeNull();
      expect(plannedEvent.serviceMonth).toBe('2026-12');

      const completedEvent = await mapRepo.updateEvent(plannedEvent.id, {
        status: 'completed',
        notes: 'АКБ замінено, шлейфи перевірено — норма',
        performedByEmail: 'engineer@security.ua',
        performedByName: 'Андрій Інженер',
      });

      expect(completedEvent.status).toBe('completed');
      expect(completedEvent.completedAt).toBeTruthy();
      expect(completedEvent.performedByEmail).toBe('engineer@security.ua');
      expect(completedEvent.performedByName).toBe('Андрій Інженер');
      expect(completedEvent.notes).toContain('АКБ замінено');

      const comment = await mapRepo.addComment(point.id, {
        content: 'Код доступу до серверної оновлено у картці об’єкта.',
        authorEmail: 'engineer@security.ua',
        authorName: 'Андрій Інженер',
      });
      expect(comment.content).toContain('Код доступу');

      const allPoints = await mapRepo.listPoints();
      expect(allPoints).toHaveLength(1);
      expect(allPoints[0].events).toHaveLength(1);
      expect(allPoints[0].events[0].status).toBe('completed');
      expect(allPoints[0].comments).toHaveLength(1);

      await mapRepo.deletePoint(point.id);
      expect(await mapRepo.listPoints()).toHaveLength(0);
    });
  });
});
