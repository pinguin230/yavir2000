import { asc, eq } from 'drizzle-orm';
import type { DrizzleDb } from '../db/client.js';
import { authorizedUsers } from '../db/schema.js';
import type {
  AddAuthorizedUserInput,
  AuthorizedUserDto,
  UserRole,
} from '../../shared/schemas.js';

function toDto(row: typeof authorizedUsers.$inferSelect): AuthorizedUserDto {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
  };
}

function defaultDisplayNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? email;
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export class AccessRepository {
  constructor(private readonly db: DrizzleDb) {}

  async seedAllowedEmails(emails: string[]): Promise<void> {
    const cleaned = emails
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.length > 0);

    if (cleaned.length === 0) return;

    const existing = await this.db.select().from(authorizedUsers);
    const hasAnyAdmin = existing.some((u) => u.role === 'admin');
    const existingSet = new Set(existing.map((u) => u.email));

    let adminAssigned = hasAnyAdmin;
    for (const email of cleaned) {
      if (existingSet.has(email)) continue;
      const role: UserRole = !adminAssigned ? 'admin' : 'member';
      adminAssigned = true;
      await this.db
        .insert(authorizedUsers)
        .values({
          email,
          displayName: defaultDisplayNameFromEmail(email),
          role,
        })
        .onConflictDoNothing();
      existingSet.add(email);
    }
  }

  async findByEmail(email: string): Promise<AuthorizedUserDto | null> {
    const normalized = email.trim().toLowerCase();
    const rows = await this.db
      .select()
      .from(authorizedUsers)
      .where(eq(authorizedUsers.email, normalized))
      .limit(1);
    return rows[0] ? toDto(rows[0]) : null;
  }

  async listUsers(): Promise<AuthorizedUserDto[]> {
    const rows = await this.db
      .select()
      .from(authorizedUsers)
      .orderBy(asc(authorizedUsers.createdAt));
    return rows.map(toDto);
  }

  async addUser(input: AddAuthorizedUserInput): Promise<AuthorizedUserDto> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.findByEmail(normalizedEmail);
    if (existing) {
      const [updated] = await this.db
        .update(authorizedUsers)
        .set({
          displayName: input.displayName.trim(),
          role: input.role,
        })
        .where(eq(authorizedUsers.id, existing.id))
        .returning();
      return toDto(updated!);
    }

    const [inserted] = await this.db
      .insert(authorizedUsers)
      .values({
        email: normalizedEmail,
        displayName: input.displayName.trim(),
        role: input.role,
      })
      .returning();

    return toDto(inserted!);
  }

  async updateDisplayNameIfDefault(email: string, firebaseName?: string | null): Promise<void> {
    if (!firebaseName?.trim()) return;
    const user = await this.findByEmail(email);
    if (!user) return;
    const fallback = defaultDisplayNameFromEmail(user.email);
    if (user.displayName === fallback && firebaseName.trim() !== fallback) {
      await this.db
        .update(authorizedUsers)
        .set({ displayName: firebaseName.trim() })
        .where(eq(authorizedUsers.id, user.id));
    }
  }

  async removeUser(id: string): Promise<void> {
    const rows = await this.db
      .select()
      .from(authorizedUsers)
      .where(eq(authorizedUsers.id, id))
      .limit(1);

    const target = rows[0];
    if (!target) {
      throw new Error('Користувача не знайдено');
    }

    if (target.role === 'admin') {
      const allUsers = await this.db.select().from(authorizedUsers);
      const adminCount = allUsers.filter((u) => u.role === 'admin').length;
      if (adminCount <= 1) {
        throw new Error('Неможливо видалити останнього адміністратора системи');
      }
    }

    await this.db.delete(authorizedUsers).where(eq(authorizedUsers.id, id));
  }
}
