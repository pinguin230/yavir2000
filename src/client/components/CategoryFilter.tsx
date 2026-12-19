import type { ListItemDto, ServicePointDto } from '../../shared/schemas.js';

export type CategoryFilterValue = number | 'all' | 'none';

export function matchesCategory(point: ServicePointDto, value: CategoryFilterValue): boolean {
  if (value === 'all') return true;
  return value === 'none' ? point.categoryIds.length === 0 : point.categoryIds.includes(value);
}

interface CategoryFilterProps {
  categories: ListItemDto[];
  value: CategoryFilterValue;
  onChange: (value: CategoryFilterValue) => void;
}

export function CategoryFilter({ categories, value, onChange }: CategoryFilterProps) {
  const options: { id: CategoryFilterValue; label: string }[] = [
    { id: 'all', label: 'Усі категорії' },
    ...categories.map((c) => ({ id: c.id, label: c.name })),
    { id: 'none', label: 'Без категорії' },
  ];

  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition cursor-pointer touch-manipulation ${
            value === o.id
              ? 'bg-[#131515] text-white'
              : 'bg-[#f4f4f1] text-[#5e5f5c] hover:text-[#111111]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
