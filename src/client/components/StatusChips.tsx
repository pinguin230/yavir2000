import type { ListItemDto, ServicePointDto } from '../../shared/schemas.js';
import { customStatusNames, matchesStatus, type StatusFilter } from '../lib/months.js';

interface StatusChipsProps {
  statuses: ListItemDto[];
  points: ServicePointDto[];
  month: string;
  value: StatusFilter;
  onChange: (value: StatusFilter) => void;
}

/** Filter by admin-defined statuses, shown next to the built-in ones. */
export function StatusChips({ statuses, points, month, value, onChange }: StatusChipsProps) {
  if (statuses.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {statuses.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={value === s.id}
          onClick={() => onChange(value === s.id ? 'all' : s.id)}
          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer touch-manipulation ${
            value === s.id
              ? 'bg-[#fdd746] border-[#111111] text-[#111111]'
              : 'bg-white border-[#dcdcd6] text-[#5e5f5c] hover:text-[#111111]'
          }`}
        >
          {s.name}{' '}
          <span className="text-[10px] font-mono-num">
            {points.filter((p) => matchesStatus(p, month, s.id)).length}
          </span>
        </button>
      ))}
    </div>
  );
}

export function StatusBadges({
  point,
  month,
  statuses,
}: {
  point: ServicePointDto;
  month: string;
  statuses: ListItemDto[];
}) {
  const names = customStatusNames(point, month, statuses);
  if (names.length === 0) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {names.map((name) => (
        <span
          key={name}
          className="rounded-md border border-[#f2d24b] bg-[#fef7d6] px-1.5 py-0.5 text-[10px] font-semibold text-[#6e5600]"
        >
          {name}
        </span>
      ))}
    </div>
  );
}
