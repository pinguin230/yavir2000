import type { ListItemDto, ServiceEventDto, ServicePointDto } from '../../shared/schemas.js';

const UKRAINIAN_MONTHS = [
  'Січень',
  'Лютий',
  'Березень',
  'Квітень',
  'Травень',
  'Червень',
  'Липень',
  'Серпень',
  'Вересень',
  'Жовтень',
  'Листопад',
  'Грудень',
];

export function getCurrentYearMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return getCurrentYearMonth();
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return d.toISOString().slice(0, 7);
}

export function formatServiceMonth(ym: string): string {
  const [year, monthStr] = ym.split('-');
  const monthIdx = Number(monthStr) - 1;
  if (!year || Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) {
    return ym;
  }
  return `${UKRAINIAN_MONTHS[monthIdx]} ${year}`;
}

export function buildRecentMonthsOptions(centerYm?: string): string[] {
  const base = centerYm && /^\d{4}-\d{2}$/.test(centerYm) ? centerYm : getCurrentYearMonth();
  const [y, m] = base.split('-').map(Number);
  const options: string[] = [];
  for (let offset = -6; offset <= 5; offset++) {
    const d = new Date(Date.UTC(y!, m! - 1 + offset, 1));
    options.push(d.toISOString().slice(0, 7));
  }
  return options;
}

export function formatDateTimeUk(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatDateUk(dateStr: string | null | undefined): string {
  if (!dateStr) return 'Без дати';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

/**
 * A record that the one-tap "ТО виконано" button created from nothing. Removing the mark deletes it;
 * a job that was planned first goes back to the plan instead.
 */
export function isQuickMark(event: ServiceEventDto): boolean {
  return (
    /^Планове (ТО|технічне обслуговування) \(/.test(event.title) &&
    !event.notes &&
    event.completedAt !== null &&
    Math.abs(Date.parse(event.completedAt) - Date.parse(event.createdAt)) < 5000
  );
}

export type PointMonthState = 'completed' | 'planned' | 'none';

export function getPointStateForMonth(
  point: ServicePointDto,
  selectedMonth: string | 'all',
): PointMonthState {
  const relevant =
    selectedMonth === 'all'
      ? point.events
      : point.events.filter((e) => e.serviceMonth === selectedMonth);

  if (relevant.length === 0) return 'none';
  if (relevant.some((e) => e.status === 'planned')) return 'planned';
  return 'completed';
}

/** 'all', a built-in month state, or the id of an admin-defined status. */
export type StatusFilter = 'all' | PointMonthState | number;

function eventsOfMonth(point: ServicePointDto, month: string | 'all') {
  return month === 'all' ? point.events : point.events.filter((e) => e.serviceMonth === month);
}

export function matchesStatus(
  point: ServicePointDto,
  month: string | 'all',
  filter: StatusFilter,
): boolean {
  if (filter === 'all') return true;
  if (typeof filter === 'number') {
    return eventsOfMonth(point, month).some((e) => e.customStatusId === filter);
  }
  return getPointStateForMonth(point, month) === filter;
}

export function customStatusNames(
  point: ServicePointDto,
  month: string | 'all',
  statuses: ListItemDto[],
): string[] {
  const used = new Set(eventsOfMonth(point, month).map((e) => e.customStatusId));
  return statuses.filter((s) => used.has(s.id)).map((s) => s.name);
}
