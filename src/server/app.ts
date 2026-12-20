import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import type { DrizzleDb } from './db/client.js';
import { AccessRepository } from './repositories/access-repository.js';
import { MapRepository, NotFoundError } from './repositories/map-repository.js';
import { NamedListRepository } from './repositories/named-list-repository.js';
import { districts, eventStatuses } from './db/schema.js';
import { BASE_DISTRICTS } from '../shared/district-names.js';
import type { TokenVerifier, VerifiedIdentity } from './auth/verifier.js';
import { EventBroadcaster } from './realtime/broadcaster.js';
import {
  addAuthorizedUserSchema,
  addListItemSchema,
  isAssignedTo,
  createCommentSchema,
  createEventSchema,
  createPointSchema,
  updateEventSchema,
  updatePointSchema,
  type AuthSessionDto,
  type AuthorizedUserDto,
} from '../shared/schemas.js';

declare module 'fastify' {
  interface FastifyInstance {
    broadcaster: EventBroadcaster;
  }
  interface FastifyRequest {
    verifiedIdentity?: VerifiedIdentity;
    authorizedUser?: AuthorizedUserDto;
  }
}

export interface BuildAppOptions {
  db: DrizzleDb;
  tokenVerifier: TokenVerifier;
  allowedEmails?: string[];
  serveStaticClient?: boolean;
}

function extractBearerToken(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  if (header && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  const query = req.query as Record<string, unknown> | undefined;
  if (query && typeof query.token === 'string' && query.token.trim()) {
    return query.token.trim();
  }
  return null;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  const broadcaster = new EventBroadcaster();
  app.decorate('broadcaster', broadcaster);

  await app.register(cors, {
    origin: true,
    credentials: true,
  });

  const accessRepo = new AccessRepository(options.db);
  const mapRepo = new MapRepository(options.db);

  if (options.allowedEmails && options.allowedEmails.length > 0) {
    await accessRepo.seedAllowedEmails(options.allowedEmails);
  }

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply.status(400).send({
        code: 'VALIDATION_ERROR',
        message: error.issues[0]?.message ?? 'Помилка валідації даних',
        issues: error.issues,
      });
    }

    if (error instanceof NotFoundError) {
      return reply.status(404).send({
        code: 'NOT_FOUND',
        message: error.message,
      });
    }

    const message = error instanceof Error ? error.message : 'Внутрішня помилка сервера';
    return reply.status(500).send({
      code: 'INTERNAL_ERROR',
      message,
    });
  });

  async function authenticateOnly(req: FastifyRequest, reply: FastifyReply) {
    const token = extractBearerToken(req);
    if (!token) {
      return reply.status(401).send({
        code: 'UNAUTHENTICATED',
        message: 'Необхідно увійти в систему за електронною поштою',
      });
    }

    try {
      req.verifiedIdentity = await options.tokenVerifier.verifyToken(token);
    } catch (err) {
      return reply.status(401).send({
        code: 'INVALID_TOKEN',
        message: err instanceof Error ? err.message : 'Недійсний токен авторизації',
      });
    }
  }

  async function requireAuthorizedUser(req: FastifyRequest, reply: FastifyReply) {
    await authenticateOnly(req, reply);
    if (reply.sent || !req.verifiedIdentity) return;

    await accessRepo.updateDisplayNameIfDefault(
      req.verifiedIdentity.email,
      req.verifiedIdentity.name,
    );

    const allowed = await accessRepo.findByEmail(req.verifiedIdentity.email);
    if (!allowed) {
      return reply.status(403).send({
        code: 'ACCESS_DENIED',
        message: `Пошта ${req.verifiedIdentity.email} не має доступу до карти охоронної компанії. Зверніться до адміністратора.`,
      });
    }

    req.authorizedUser = allowed;
  }

  async function requireAdmin(req: FastifyRequest, reply: FastifyReply) {
    await requireAuthorizedUser(req, reply);
    if (reply.sent || !req.authorizedUser) return;

    if (req.authorizedUser.role !== 'admin') {
      return reply.status(403).send({
        code: 'ADMIN_REQUIRED',
        message: 'Ця дія доступна лише адміністратору компанії',
      });
    }
  }

  // Healthcheck
  app.get('/api/health', async () => ({
    status: 'ok',
    connectedClients: broadcaster.clientCount,
    timestamp: new Date().toISOString(),
  }));

  // Session & Access verification
  app.get('/api/auth/me', { preHandler: authenticateOnly }, async (req): Promise<AuthSessionDto> => {
    const identity = req.verifiedIdentity!;
    await accessRepo.updateDisplayNameIfDefault(identity.email, identity.name);
    const allowed = await accessRepo.findByEmail(identity.email);

    return {
      authenticated: true,
      hasAccess: Boolean(allowed),
      email: identity.email,
      displayName: allowed?.displayName ?? identity.name ?? identity.email,
      role: allowed?.role ?? null,
      authMode: options.tokenVerifier.mode ?? 'firebase',
    };
  });

  // SSE Realtime Synchronization Stream
  app.get('/api/stream', { preHandler: requireAuthorizedUser }, async (req, reply) => {
    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': req.headers.origin ?? '*',
    });

    raw.write(
      `data: ${JSON.stringify({
        type: 'connected',
        timestamp: new Date().toISOString(),
      })}\n\n`,
    );

    const unsubscribe = broadcaster.subscribe((event) => {
      raw.write(`data: ${JSON.stringify(event)}\n\n`);
    });

    const heartbeat = setInterval(() => {
      raw.write(': heartbeat\n\n');
    }, 20000);

    req.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  // Map Points CRUD
  app.get('/api/points', { preHandler: requireAuthorizedUser }, async (req) => {
    const points = await mapRepo.listPoints();
    const query = req.query as
      | { region?: string; month?: string; assignedTo?: string }
      | undefined;

    return points.filter((p) => {
      if (query?.region && p.region !== query.region) return false;
      if (query?.month && !p.events.some((e) => e.serviceMonth === query.month)) return false;
      if (query?.assignedTo) {
        if (query.assignedTo === 'unassigned') {
          if (p.assignees.length > 0) return false;
        } else if (!isAssignedTo(p, query.assignedTo)) {
          return false;
        }
      }
      return true;
    });
  });

  app.get('/api/points/:id', { preHandler: requireAuthorizedUser }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const point = await mapRepo.getPointById(id);
    if (!point) {
      return reply.status(404).send({ code: 'NOT_FOUND', message: 'Об’єкт не знайдено' });
    }
    return point;
  });

  app.post('/api/points', { preHandler: requireAuthorizedUser }, async (req, reply) => {
    const user = req.authorizedUser!;
    const identity = req.verifiedIdentity!;
    const body = createPointSchema.parse(req.body);

    const created = await mapRepo.createPoint({
      ...body,
      createdByEmail: user.email,
      createdByName: identity.name?.trim() || user.displayName,
    });

    broadcaster.emit('point:created', { pointId: created.id, actorEmail: user.email });
    return reply.status(201).send(created);
  });

  app.patch('/api/points/:id', { preHandler: requireAuthorizedUser }, async (req) => {
    const user = req.authorizedUser!;
    const { id } = req.params as { id: string };
    const body = updatePointSchema.parse(req.body);

    const updated = await mapRepo.updatePoint(id, body);
    broadcaster.emit('point:updated', { pointId: id, actorEmail: user.email });
    return updated;
  });

  app.delete('/api/points/:id', { preHandler: requireAuthorizedUser }, async (req, reply) => {
    const user = req.authorizedUser!;
    const { id } = req.params as { id: string };
    await mapRepo.deletePoint(id);
    broadcaster.emit('point:deleted', { pointId: id, actorEmail: user.email });
    return reply.status(204).send();
  });

  // Service Events (maintenance schedule & completion tracking)
  app.post('/api/points/:id/events', { preHandler: requireAuthorizedUser }, async (req, reply) => {
    const user = req.authorizedUser!;
    const identity = req.verifiedIdentity!;
    const { id } = req.params as { id: string };
    const body = createEventSchema.parse(req.body);
    const actorName = body.performedByName?.trim() || identity.name?.trim() || user.displayName;

    const created = await mapRepo.createEvent(id, {
      ...body,
      createdByEmail: user.email,
      performedByEmail: body.status === 'completed' ? user.email : null,
      performedByName: body.status === 'completed' ? actorName : (body.performedByName ?? null),
    });

    broadcaster.emit('event:created', { pointId: id, actorEmail: user.email });
    return reply.status(201).send(created);
  });

  app.patch('/api/events/:eventId', { preHandler: requireAuthorizedUser }, async (req) => {
    const user = req.authorizedUser!;
    const identity = req.verifiedIdentity!;
    const { eventId } = req.params as { eventId: string };
    const body = updateEventSchema.parse(req.body);
    const actorName = body.performedByName?.trim() || identity.name?.trim() || user.displayName;

    const updated = await mapRepo.updateEvent(eventId, {
      ...body,
      ...(body.status === 'completed'
        ? {
            performedByEmail: user.email,
            performedByName: actorName,
          }
        : {}),
    });

    broadcaster.emit('event:updated', { pointId: updated.pointId, actorEmail: user.email });
    return updated;
  });

  app.delete('/api/events/:eventId', { preHandler: requireAuthorizedUser }, async (req, reply) => {
    const user = req.authorizedUser!;
    const { eventId } = req.params as { eventId: string };
    const { pointId } = await mapRepo.deleteEvent(eventId);
    broadcaster.emit('event:deleted', { pointId, actorEmail: user.email });
    return reply.status(204).send();
  });

  // Point Comments & Notes
  app.post(
    '/api/points/:id/comments',
    { preHandler: requireAuthorizedUser },
    async (req, reply) => {
      const user = req.authorizedUser!;
      const identity = req.verifiedIdentity!;
      const { id } = req.params as { id: string };
      const body = createCommentSchema.parse(req.body);

      const created = await mapRepo.addComment(id, {
        content: body.content,
        authorEmail: user.email,
        authorName: identity.name?.trim() || user.displayName,
      });

      broadcaster.emit('comment:created', { pointId: id, actorEmail: user.email });
      return reply.status(201).send(created);
    },
  );

  app.delete(
    '/api/comments/:commentId',
    { preHandler: requireAuthorizedUser },
    async (req, reply) => {
      const user = req.authorizedUser!;
      const { commentId } = req.params as { commentId: string };
      const { pointId } = await mapRepo.deleteComment(commentId);
      broadcaster.emit('comment:deleted', { pointId, actorEmail: user.email });
      return reply.status(204).send();
    },
  );

  // Access Control Management (Email Allowlist)
  app.get('/api/access/users', { preHandler: requireAuthorizedUser }, async () => {
    return accessRepo.listUsers();
  });

  app.post('/api/access/users', { preHandler: requireAdmin }, async (req, reply) => {
    const user = req.authorizedUser!;
    const body = addAuthorizedUserSchema.parse(req.body);
    const created = await accessRepo.addUser(body);
    broadcaster.emit('access:updated', { actorEmail: user.email });
    return reply.status(201).send(created);
  });

  app.delete('/api/access/users/:id', { preHandler: requireAdmin }, async (req, reply) => {
    const user = req.authorizedUser!;
    const { id } = req.params as { id: string };
    try {
      await accessRepo.removeUser(id);
    } catch (err) {
      return reply.status(400).send({
        code: 'CANNOT_REMOVE_USER',
        message: err instanceof Error ? err.message : 'Не вдалося видалити користувача',
      });
    }
    broadcaster.emit('access:updated', { actorEmail: user.email });
    return reply.status(204).send();
  });

  // Admin-editable lists: job statuses and districts
  for (const [url, table] of [
    ['/api/statuses', eventStatuses],
    ['/api/districts', districts],
  ] as const) {
    const repo = new NamedListRepository(options.db, table);

    app.get(url, { preHandler: requireAuthorizedUser }, async () => repo.list());

    app.post(url, { preHandler: requireAdmin }, async (req, reply) => {
      const { name } = addListItemSchema.parse(req.body);
      const created = await repo.add(name);
      if (!created) {
        return reply.status(409).send({ code: 'DUPLICATE', message: 'Такий пункт уже є в списку' });
      }
      broadcaster.emit('point:updated', { actorEmail: req.authorizedUser!.email });
      return reply.status(201).send(created);
    });

    app.delete(`${url}/:id`, { preHandler: requireAdmin }, async (req, reply) => {
      const id = Number((req.params as { id: string }).id);
      if (!Number.isInteger(id)) {
        return reply.status(404).send({ code: 'NOT_FOUND', message: 'Пункт не знайдено' });
      }
      // the official districts carry the map borders
      if (url === '/api/districts') {
        const item = (await repo.list()).find((entry) => entry.id === id);
        if (item && (BASE_DISTRICTS as readonly string[]).includes(item.name)) {
          return reply
            .status(400)
            .send({ code: 'BASE_DISTRICT', message: 'Офіційний район прибрати не можна' });
        }
      }
      await repo.remove(id);
      broadcaster.emit('point:updated', { actorEmail: req.authorizedUser!.email });
      return reply.status(204).send();
    });
  }

  // Serve Vite production bundle when built
  const clientDistPath = path.resolve(process.cwd(), 'dist/client');
  if (options.serveStaticClient && fs.existsSync(clientDistPath)) {
    await app.register(fastifyStatic, {
      root: clientDistPath,
      prefix: '/',
    });

    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/')) {
        return reply.status(404).send({ code: 'NOT_FOUND', message: 'API маршрут не знайдено' });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}
