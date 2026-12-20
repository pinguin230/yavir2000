import { ChevronDown } from 'lucide-react';
import { assigneeNames, type Assignee, type AuthorizedUserDto } from '../../shared/schemas.js';

interface AssigneePickerProps {
  colleagues: AuthorizedUserDto[];
  value: Assignee[];
  currentUserEmail: string | null;
  disabled?: boolean;
  onChange: (next: Assignee[]) => void;
}

/** A collapsed list of colleagues where any number can be ticked. */
export function AssigneePicker({
  colleagues,
  value,
  currentUserEmail,
  disabled,
  onChange,
}: AssigneePickerProps) {
  const chosen = new Set(value.map((a) => a.email));
  // someone without access any more stays listed, so they can still be unticked
  const options = [
    ...colleagues.map((c) => ({ email: c.email, name: c.displayName })),
    ...value.filter((a) => !colleagues.some((c) => c.email === a.email)),
  ];

  return (
    <details className="group min-w-0 w-full rounded-xl border border-[#e3e3df] bg-[#f8f8f6] text-xs">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-2.5 py-2 font-medium touch-manipulation">
        <span className={`truncate ${value.length ? 'text-[#111111]' : 'text-[#8a8b87]'}`}>
          {value.length ? assigneeNames(value) : 'Не закріплено'}
        </span>
        <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#666666] group-open:rotate-180" />
      </summary>
      <div className="max-h-44 overflow-y-auto border-t border-[#e3e3df] py-1">
        {options.map((o) => (
          <label key={o.email} className="flex items-center gap-2 px-2.5 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              data-assignee={o.email}
              disabled={disabled}
              checked={chosen.has(o.email)}
              onChange={() =>
                onChange(
                  chosen.has(o.email)
                    ? value.filter((a) => a.email !== o.email)
                    : [...value, { email: o.email, name: o.name }],
                )
              }
              className="w-4 h-4 accent-[#131515]"
            />
            <span className="truncate">
              {o.name.split('—')[0]?.trim()}
              {o.email === currentUserEmail ? ' (Ви)' : ''}
            </span>
          </label>
        ))}
      </div>
    </details>
  );
}
