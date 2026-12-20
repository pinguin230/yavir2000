import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { ListItemDto } from '../../shared/schemas.js';
import { api, type ListName } from '../lib/api.js';

interface NamedListPickerProps {
  token: string;
  list: ListName;
  canEdit: boolean;
  /** Set for a multiple choice; leave out when each click just adds text. */
  selectedIds?: number[];
  /** Names that cannot be removed from the list. */
  locked?: readonly string[];
  onPick: (item: ListItemDto) => void;
  onRemoved?: (id: number) => void;
}

export function NamedListPicker({
  token,
  list,
  canEdit,
  selectedIds,
  locked,
  onPick,
  onRemoved,
}: NamedListPickerProps) {
  const [items, setItems] = useState<ListItemDto[]>([]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function run(action?: () => Promise<unknown>) {
    setError(null);
    try {
      await action?.();
      setItems(await api.listItems(token, list));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося оновити список');
    }
  }

  useEffect(() => {
    void run();
  }, [token, list]);

  function add() {
    const name = draft.trim();
    if (!name) return;
    void run(async () => {
      await api.addItem(token, list, name);
      setDraft('');
    });
  }

  return (
    <div className="mb-2">
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const removable = editing && !locked?.includes(item.name);
          return (
          <button
            key={item.id}
            type="button"
            aria-pressed={selectedIds?.includes(item.id)}
            disabled={editing && !removable}
            onClick={() =>
              editing
                ? void run(async () => {
                    await api.removeItem(token, list, item.id);
                    onRemoved?.(item.id);
                  })
                : onPick(item)
            }
            title={removable ? `Прибрати «${item.name}» зі списку` : undefined}
            className={`inline-flex items-center gap-1 rounded-full text-[11px] font-medium px-2.5 py-1.5 transition cursor-pointer touch-manipulation ${
              removable
                ? 'bg-[#fef3f2] text-[#b42318]'
                : selectedIds?.includes(item.id)
                  ? 'bg-[#131515] text-[#fdd746]'
                  : 'bg-[#f3f3f0] hover:bg-[#fdd746] text-[#333432] hover:text-[#111111]'
            }`}
          >
            {editing || selectedIds ? item.name : `+ ${item.name}`}
            {removable && <X className="w-3 h-3" />}
          </button>
          );
        })}
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="rounded-full border border-dashed border-[#c9c9c3] text-[11px] font-medium text-[#5e5f5c] px-2.5 py-1.5 cursor-pointer touch-manipulation"
          >
            {editing ? 'Готово' : 'Редагувати список'}
          </button>
        )}
      </div>
      {editing && (
        <div className="mt-2 flex gap-2">
          <input
            value={draft}
            maxLength={60}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter must add the item, not submit the surrounding point form
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
            placeholder="Новий пункт списку"
            className="flex-1 min-w-0 rounded-full bg-[#f8f8f6] border border-[#dcdcd6] focus:border-[#111111] px-3.5 py-1.5 text-base sm:text-xs focus:outline-none"
          />
          <button
            type="button"
            onClick={add}
            className="rounded-full bg-[#131515] text-[#fdd746] px-3.5 text-xs font-semibold cursor-pointer touch-manipulation"
          >
            Додати
          </button>
        </div>
      )}
      {error && <p className="mt-1.5 text-[11px] text-[#b42318]">{error}</p>}
    </div>
  );
}
