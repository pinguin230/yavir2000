import {
  pgTable,
  uuid,
  serial,
  integer,
  primaryKey,
  text,
  doublePrecision,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';

export const authorizedUsers = pgTable('authorized_users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role').$type<'admin' | 'member'>().notNull().default('member'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const pointCategories = pgTable('point_categories', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
});

export const eventStatuses = pgTable('event_statuses', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
});

export const servicePoints = pgTable(
  'service_points',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: text('title').notNull(),
    region: text('region').notNull(),
    address: text('address').notNull().default(''),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    description: text('description').notNull().default(''),
    assignedToEmail: text('assigned_to_email'),
    assignedToName: text('assigned_to_name'),
    createdByEmail: text('created_by_email').notNull(),
    createdByName: text('created_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_service_points_region').on(table.region)],
);

export const pointCategoryLinks = pgTable(
  'point_category_links',
  {
    pointId: uuid('point_id')
      .notNull()
      .references(() => servicePoints.id, { onDelete: 'cascade' }),
    categoryId: integer('category_id')
      .notNull()
      .references(() => pointCategories.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.pointId, table.categoryId] })],
);

export const serviceEvents = pgTable(
  'service_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pointId: uuid('point_id')
      .notNull()
      .references(() => servicePoints.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    serviceMonth: text('service_month').notNull(),
    scheduledDate: text('scheduled_date'),
    status: text('status').$type<'planned' | 'completed'>().notNull().default('planned'),
    performedByEmail: text('performed_by_email'),
    performedByName: text('performed_by_name'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    notes: text('notes').notNull().default(''),
    customStatusId: integer('custom_status_id').references(() => eventStatuses.id, { onDelete: 'set null' }),
    createdByEmail: text('created_by_email').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_service_events_point_id').on(table.pointId),
    index('idx_service_events_month').on(table.serviceMonth),
  ],
);

export const pointComments = pgTable(
  'point_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    pointId: uuid('point_id')
      .notNull()
      .references(() => servicePoints.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    authorEmail: text('author_email').notNull(),
    authorName: text('author_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_point_comments_point_id').on(table.pointId)],
);

export const equipmentItems = pgTable('equipment_items', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
});
