import { z } from 'zod';
import { UKRAINE_BOUNDS } from './ukraine.js';

export const userRoleSchema = z.enum(['admin', 'member']);
export type UserRole = z.infer<typeof userRoleSchema>;

export const serviceStatusSchema = z.enum(['planned', 'completed']);
export type ServiceStatus = z.infer<typeof serviceStatusSchema>;

export const serviceMonthRegex = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isoDateRegex = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const assigneeSchema = z.object({
  email: z.string().trim().toLowerCase().email('Некоректна пошта відповідального'),
  name: z.string().trim().min(1).max(120),
});

export type Assignee = z.infer<typeof assigneeSchema>;

export const createPointSchema = z.object({
  title: z.string().trim().min(2, 'Вкажіть назву об’єкта (мінімум 2 символи)').max(160),
  region: z.string().trim().min(2, 'Оберіть область України').max(80),
  address: z.string().trim().max(240).default(''),
  latitude: z
    .number()
    .min(UKRAINE_BOUNDS.minLat, 'Широта поза межами карти України')
    .max(UKRAINE_BOUNDS.maxLat, 'Широта поза межами карти України'),
  longitude: z
    .number()
    .min(UKRAINE_BOUNDS.minLng, 'Довгота поза межами карти України')
    .max(UKRAINE_BOUNDS.maxLng, 'Довгота поза межами карти України'),
  description: z.string().trim().max(1000).optional(),
  assignees: z.array(assigneeSchema).max(30).optional(),
  districtId: z.number().int().positive().nullable().optional(),
});

export type CreatePointInput = z.infer<typeof createPointSchema>;

export const updatePointSchema = createPointSchema.partial().refine(
  (val) => Object.keys(val).length > 0,
  { message: 'Не передано полів для оновлення' },
);
export type UpdatePointInput = z.infer<typeof updatePointSchema>;

export const createEventSchema = z.object({
  title: z.string().trim().min(2, 'Вкажіть назву робіт / обслуговування').max(200),
  serviceMonth: z
    .string()
    .regex(serviceMonthRegex, 'Місяць має бути у форматі РРРР-ММ (напр. 2026-12)'),
  scheduledDate: z
    .string()
    .regex(isoDateRegex, 'Дата має бути у форматі РРРР-ММ-ДД')
    .nullable()
    .optional(),
  status: serviceStatusSchema.optional().default('planned'),
  performedByName: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(1000).optional().default(''),
  customStatusId: z.number().int().positive().nullable().optional(),
});

export type CreateEventInput = z.infer<typeof createEventSchema>;

export const updateEventSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  serviceMonth: z.string().regex(serviceMonthRegex).optional(),
  scheduledDate: z.string().regex(isoDateRegex).nullable().optional(),
  status: serviceStatusSchema.optional(),
  performedByName: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  customStatusId: z.number().int().positive().nullable().optional(),
});

export type UpdateEventInput = z.infer<typeof updateEventSchema>;

export const createCommentSchema = z.object({
  content: z.string().trim().min(1, 'Коментар не може бути порожнім').max(2000),
});

export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const addAuthorizedUserSchema = z.object({
  email: z.string().trim().toLowerCase().email('Некоректний формат електронної пошти'),
  displayName: z.string().trim().min(1, 'Вкажіть ім’я співробітника').max(120),
  role: userRoleSchema.default('member'),
});

export type AddAuthorizedUserInput = z.infer<typeof addAuthorizedUserSchema>;

export interface AuthorizedUserDto {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

export interface ServiceEventDto {
  id: string;
  pointId: string;
  title: string;
  serviceMonth: string;
  scheduledDate: string | null;
  status: ServiceStatus;
  customStatusId: number | null;
  performedByEmail: string | null;
  performedByName: string | null;
  completedAt: string | null;
  notes: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface PointCommentDto {
  id: string;
  pointId: string;
  content: string;
  authorEmail: string;
  authorName: string;
  createdAt: string;
}

export interface ServicePointDto {
  id: string;
  title: string;
  region: string;
  address: string;
  latitude: number;
  longitude: number;
  description: string;
  assignees: Assignee[];
  /** Set by hand; null means the district is taken from the coordinates. */
  districtId: number | null;
  createdByEmail: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  events: ServiceEventDto[];
  comments: PointCommentDto[];
}

export interface AuthSessionDto {
  authenticated: boolean;
  hasAccess: boolean;
  email: string | null;
  displayName: string | null;
  role: UserRole | null;
  authMode: 'firebase' | 'dev';
}

export interface RealtimeMapEvent {
  type:
    | 'connected'
    | 'point:created'
    | 'point:updated'
    | 'point:deleted'
    | 'event:created'
    | 'event:updated'
    | 'event:deleted'
    | 'comment:created'
    | 'comment:deleted'
    | 'access:updated';
  pointId?: string;
  actorEmail?: string;
  timestamp: string;
}

export const addListItemSchema = z.object({
  name: z.string().trim().min(1, 'Вкажіть назву').max(60, 'Назва задовга'),
});

export interface ListItemDto {
  id: number;
  name: string;
}

export function isAssignedTo(point: { assignees: Assignee[] }, email: string): boolean {
  return point.assignees.some((a) => a.email === email.toLowerCase());
}

/** Short names for lists: the job title after the dash is dropped. */
export function assigneeNames(assignees: Assignee[]): string {
  return assignees.map((a) => a.name.split('—')[0]!.trim()).join(', ');
}
