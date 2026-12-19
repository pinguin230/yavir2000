import { desc, eq, inArray } from 'drizzle-orm';
import type { DrizzleDb } from '../db/client.js';
import {
  pointComments,
  serviceEvents,
  servicePoints,
  eventStatuses,
  pointCategories,
  pointCategoryLinks,
} from '../db/schema.js';
import type {
  CreateEventInput,
  CreatePointInput,
  PointCommentDto,
  ServiceEventDto,
  ServicePointDto,
  UpdateEventInput,
  UpdatePointInput,
} from '../../shared/schemas.js';

function mapEventDto(row: typeof serviceEvents.$inferSelect): ServiceEventDto {
  return {
    id: row.id,
    pointId: row.pointId,
    title: row.title,
    serviceMonth: row.serviceMonth,
    scheduledDate: row.scheduledDate ?? null,
    status: row.status,
    customStatusId: row.customStatusId ?? null,
    performedByEmail: row.performedByEmail ?? null,
    performedByName: row.performedByName ?? null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    notes: row.notes,
    createdByEmail: row.createdByEmail,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapCommentDto(row: typeof pointComments.$inferSelect): PointCommentDto {
  return {
    id: row.id,
    pointId: row.pointId,
    content: row.content,
    authorEmail: row.authorEmail,
    authorName: row.authorName,
    createdAt: row.createdAt.toISOString(),
  };
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

function categoryIdsOf(links: { pointId: string; categoryId: number }[], pointId: string) {
  return links
    .filter((l) => l.pointId === pointId)
    .map((l) => l.categoryId)
    .sort((a, b) => a - b);
}

export class MapRepository {
  constructor(private readonly db: DrizzleDb) {}

  async listPoints(): Promise<ServicePointDto[]> {
    const links = await this.db.select().from(pointCategoryLinks);
    const [points, events, comments] = await Promise.all([
      this.db.select().from(servicePoints).orderBy(desc(servicePoints.updatedAt)),
      this.db
        .select()
        .from(serviceEvents)
        .orderBy(desc(serviceEvents.serviceMonth), desc(serviceEvents.createdAt)),
      this.db.select().from(pointComments).orderBy(desc(pointComments.createdAt)),
    ]);

    const eventsByPoint = new Map<string, ServiceEventDto[]>();
    for (const evt of events) {
      const list = eventsByPoint.get(evt.pointId) ?? [];
      list.push(mapEventDto(evt));
      eventsByPoint.set(evt.pointId, list);
    }

    const commentsByPoint = new Map<string, PointCommentDto[]>();
    for (const c of comments) {
      const list = commentsByPoint.get(c.pointId) ?? [];
      list.push(mapCommentDto(c));
      commentsByPoint.set(c.pointId, list);
    }

    return points.map((p) => ({
      id: p.id,
      title: p.title,
      region: p.region,
      address: p.address,
      latitude: p.latitude,
      longitude: p.longitude,
      description: p.description,
      categoryIds: categoryIdsOf(links, p.id),
      assignedToEmail: p.assignedToEmail ?? null,
      assignedToName: p.assignedToName ?? null,
      createdByEmail: p.createdByEmail,
      createdByName: p.createdByName,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      events: eventsByPoint.get(p.id) ?? [],
      comments: commentsByPoint.get(p.id) ?? [],
    }));
  }

  private async categoryIdsFor(pointId: string): Promise<number[]> {
    const links = await this.db
      .select()
      .from(pointCategoryLinks)
      .where(eq(pointCategoryLinks.pointId, pointId));
    return categoryIdsOf(links, pointId);
  }

  /** Replaces the point's categories; ids removed from the list meanwhile are skipped. */
  private async setCategories(pointId: string, ids: number[]): Promise<number[]> {
    await this.db.delete(pointCategoryLinks).where(eq(pointCategoryLinks.pointId, pointId));
    if (ids.length === 0) return [];
    const existing = await this.db
      .select()
      .from(pointCategories)
      .where(inArray(pointCategories.id, ids));
    if (existing.length > 0) {
      await this.db
        .insert(pointCategoryLinks)
        .values(existing.map((c) => ({ pointId, categoryId: c.id })));
    }
    return this.categoryIdsFor(pointId);
  }

  async getPointById(id: string): Promise<ServicePointDto | null> {
    const [pointRows, eventRows, commentRows] = await Promise.all([
      this.db.select().from(servicePoints).where(eq(servicePoints.id, id)).limit(1),
      this.db
        .select()
        .from(serviceEvents)
        .where(eq(serviceEvents.pointId, id))
        .orderBy(desc(serviceEvents.serviceMonth), desc(serviceEvents.createdAt)),
      this.db
        .select()
        .from(pointComments)
        .where(eq(pointComments.pointId, id))
        .orderBy(desc(pointComments.createdAt)),
    ]);

    const p = pointRows[0];
    if (!p) return null;

    return {
      id: p.id,
      title: p.title,
      region: p.region,
      address: p.address,
      latitude: p.latitude,
      longitude: p.longitude,
      description: p.description,
      categoryIds: await this.categoryIdsFor(p.id),
      assignedToEmail: p.assignedToEmail ?? null,
      assignedToName: p.assignedToName ?? null,
      createdByEmail: p.createdByEmail,
      createdByName: p.createdByName,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      events: eventRows.map(mapEventDto),
      comments: commentRows.map(mapCommentDto),
    };
  }

  async createPoint(
    input: CreatePointInput & { createdByEmail: string; createdByName: string },
  ): Promise<ServicePointDto> {
    const [inserted] = await this.db
      .insert(servicePoints)
      .values({
        title: input.title,
        region: input.region,
        address: input.address ?? '',
        latitude: input.latitude,
        longitude: input.longitude,
        description: input.description ?? '',
        assignedToEmail: input.assignedToEmail ?? null,
        assignedToName: input.assignedToName ?? null,
        createdByEmail: input.createdByEmail,
        createdByName: input.createdByName,
      })
      .returning();

    const p = inserted!;
    return {
      id: p.id,
      title: p.title,
      region: p.region,
      address: p.address,
      latitude: p.latitude,
      longitude: p.longitude,
      description: p.description,
      categoryIds: await this.setCategories(p.id, input.categoryIds ?? []),
      assignedToEmail: p.assignedToEmail ?? null,
      assignedToName: p.assignedToName ?? null,
      createdByEmail: p.createdByEmail,
      createdByName: p.createdByName,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      events: [],
      comments: [],
    };
  }

  async updatePoint(id: string, input: UpdatePointInput): Promise<ServicePointDto> {
    const existing = await this.db
      .select()
      .from(servicePoints)
      .where(eq(servicePoints.id, id))
      .limit(1);
    if (!existing[0]) {
      throw new NotFoundError('Об’єкт на карті не знайдено');
    }

    await this.db
      .update(servicePoints)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.region !== undefined ? { region: input.region } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
        ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.assignedToEmail !== undefined
          ? { assignedToEmail: input.assignedToEmail }
          : {}),
        ...(input.assignedToName !== undefined
          ? { assignedToName: input.assignedToName }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(servicePoints.id, id));

    if (input.categoryIds !== undefined) await this.setCategories(id, input.categoryIds);

    const updated = await this.getPointById(id);
    if (!updated) throw new NotFoundError('Об’єкт на карті не знайдено');
    return updated;
  }

  async deletePoint(id: string): Promise<void> {
    const deleted = await this.db
      .delete(servicePoints)
      .where(eq(servicePoints.id, id))
      .returning({ id: servicePoints.id });
    if (deleted.length === 0) {
      throw new NotFoundError('Об’єкт на карті не знайдено');
    }
  }

  private async knownStatusId(id: number | null | undefined): Promise<number | null> {
    if (!id) return null;
    const [found] = await this.db.select().from(eventStatuses).where(eq(eventStatuses.id, id));
    return found?.id ?? null;
  }

  async createEvent(
    pointId: string,
    input: Omit<CreateEventInput, 'status' | 'notes'> & {
      status?: 'planned' | 'completed';
      notes?: string;
      createdByEmail: string;
      performedByEmail?: string | null;
      performedByName?: string | null;
    },
  ): Promise<ServiceEventDto> {
    const pointRows = await this.db
      .select({ id: servicePoints.id })
      .from(servicePoints)
      .where(eq(servicePoints.id, pointId))
      .limit(1);
    if (!pointRows[0]) {
      throw new NotFoundError('Об’єкт для обслуговування не знайдено');
    }

    const status = input.status ?? 'planned';
    const isCompleted = status === 'completed';
    const now = new Date();

    const [inserted] = await this.db
      .insert(serviceEvents)
      .values({
        pointId,
        title: input.title,
        serviceMonth: input.serviceMonth,
        scheduledDate: input.scheduledDate ?? null,
        status,
        performedByEmail: isCompleted ? (input.performedByEmail ?? input.createdByEmail) : null,
        performedByName: input.performedByName ?? null,
        completedAt: isCompleted ? now : null,
        notes: input.notes ?? '',
        customStatusId: isCompleted ? null : await this.knownStatusId(input.customStatusId),
        createdByEmail: input.createdByEmail,
      })
      .returning();

    await this.db
      .update(servicePoints)
      .set({ updatedAt: now })
      .where(eq(servicePoints.id, pointId));

    return mapEventDto(inserted!);
  }

  async updateEvent(
    eventId: string,
    input: UpdateEventInput & {
      performedByEmail?: string | null;
      performedByName?: string | null;
    },
  ): Promise<ServiceEventDto> {
    const existingRows = await this.db
      .select()
      .from(serviceEvents)
      .where(eq(serviceEvents.id, eventId))
      .limit(1);
    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError('Запис обслуговування не знайдено');
    }

    const now = new Date();
    const nextStatus = input.status ?? existing.status;

    let completedAt = existing.completedAt;
    let performedByEmail = existing.performedByEmail;
    let performedByName = existing.performedByName;

    if (input.status === 'completed' && existing.status !== 'completed') {
      completedAt = now;
      performedByEmail = input.performedByEmail ?? existing.performedByEmail;
      performedByName = input.performedByName ?? existing.performedByName;
    } else if (input.status === 'planned') {
      completedAt = null;
      performedByEmail = null;
      performedByName = input.performedByName !== undefined ? input.performedByName : null;
    } else if (input.performedByName !== undefined) {
      performedByName = input.performedByName;
    }

    if (input.status === 'completed' && input.performedByEmail) {
      performedByEmail = input.performedByEmail;
    }
    if (input.status === 'completed' && input.performedByName) {
      performedByName = input.performedByName;
    }

    const [updated] = await this.db
      .update(serviceEvents)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.serviceMonth !== undefined ? { serviceMonth: input.serviceMonth } : {}),
        ...(input.scheduledDate !== undefined ? { scheduledDate: input.scheduledDate } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        status: nextStatus,
        // a finished job has no interim status; a removed list item counts as none
        ...(nextStatus === 'completed'
          ? { customStatusId: null }
          : input.customStatusId !== undefined
            ? { customStatusId: await this.knownStatusId(input.customStatusId) }
            : {}),
        completedAt,
        performedByEmail,
        performedByName,
        updatedAt: now,
      })
      .where(eq(serviceEvents.id, eventId))
      .returning();

    await this.db
      .update(servicePoints)
      .set({ updatedAt: now })
      .where(eq(servicePoints.id, existing.pointId));

    return mapEventDto(updated!);
  }

  async deleteEvent(eventId: string): Promise<{ pointId: string }> {
    const deleted = await this.db
      .delete(serviceEvents)
      .where(eq(serviceEvents.id, eventId))
      .returning({ id: serviceEvents.id, pointId: serviceEvents.pointId });
    if (!deleted[0]) {
      throw new NotFoundError('Запис обслуговування не знайдено');
    }
    await this.db
      .update(servicePoints)
      .set({ updatedAt: new Date() })
      .where(eq(servicePoints.id, deleted[0].pointId));
    return { pointId: deleted[0].pointId };
  }

  async addComment(
    pointId: string,
    input: { content: string; authorEmail: string; authorName: string },
  ): Promise<PointCommentDto> {
    const pointRows = await this.db
      .select({ id: servicePoints.id })
      .from(servicePoints)
      .where(eq(servicePoints.id, pointId))
      .limit(1);
    if (!pointRows[0]) {
      throw new NotFoundError('Об’єкт на карті не знайдено');
    }

    const now = new Date();
    const [inserted] = await this.db
      .insert(pointComments)
      .values({
        pointId,
        content: input.content,
        authorEmail: input.authorEmail,
        authorName: input.authorName,
      })
      .returning();

    await this.db
      .update(servicePoints)
      .set({ updatedAt: now })
      .where(eq(servicePoints.id, pointId));

    return mapCommentDto(inserted!);
  }

  async deleteComment(commentId: string): Promise<{ pointId: string }> {
    const deleted = await this.db
      .delete(pointComments)
      .where(eq(pointComments.id, commentId))
      .returning({ id: pointComments.id, pointId: pointComments.pointId });
    if (!deleted[0]) {
      throw new NotFoundError('Коментар не знайдено');
    }
    return { pointId: deleted[0].pointId };
  }
}
