import { asc, eq, sql } from 'drizzle-orm';
import type { DrizzleDb } from '../db/client.js';
import type { equipmentItems, eventStatuses, pointCategories } from '../db/schema.js';
import type { ListItemDto } from '../../shared/schemas.js';

/** An admin-editable list of unique names: equipment chips, object categories, job statuses. */
export class NamedListRepository {
  constructor(
    private readonly db: DrizzleDb,
    private readonly table: typeof equipmentItems | typeof pointCategories | typeof eventStatuses,
  ) {}

  list(): Promise<ListItemDto[]> {
    return this.db.select().from(this.table).orderBy(asc(this.table.id));
  }

  /** Returns null when an item with the same name (any case) already exists. */
  async add(name: string): Promise<ListItemDto | null> {
    const existing = await this.db
      .select()
      .from(this.table)
      .where(sql`lower(${this.table.name}) = lower(${name})`);
    if (existing.length > 0) return null;

    const [created] = await this.db
      .insert(this.table)
      .values({ name })
      .onConflictDoNothing()
      .returning();
    return created ?? null;
  }

  async remove(id: number): Promise<void> {
    await this.db.delete(this.table).where(eq(this.table.id, id));
  }
}
