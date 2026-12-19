import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, UserPlus, X } from 'lucide-react';
import type { AuthorizedUserDto, UserRole } from '../../shared/schemas.js';
import { api } from '../lib/api.js';

interface AccessModalProps {
  token: string;
  currentUserRole: UserRole | null;
  currentUserEmail: string | null;
  onClose: () => void;
}

export function AccessModal({
  token,
  currentUserRole,
  currentUserEmail,
  onClose,
}: AccessModalProps) {
  const [users, setUsers] = useState<AuthorizedUserDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>('member');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = currentUserRole === 'admin';

  async function loadUsers() {
    setLoading(true);
    try {
      const data = await api.listAuthorizedUsers(token);
      setUsers(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося завантажити список');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadUsers();
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.addAuthorizedUser(token, {
        email: email.trim().toLowerCase(),
        displayName: displayName.trim(),
        role,
      });
      setEmail('');
      setDisplayName('');
      setRole('member');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося додати пошту');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemove(userId: string) {
    setError(null);
    try {
      await api.removeAuthorizedUser(token, userId);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося відкликати доступ');
    }
  }

  return (
    <div className="fixed inset-0 z-[2000] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-white border border-[#dcdcd6] p-6 shadow-[0_24px_64px_rgba(17,17,17,0.18)] max-h-[88vh] flex flex-col">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#111111]">
              Доступ співробітників «Явір-2000»
            </h2>
            <p className="text-xs text-[#666666] mt-0.5">
              Карту бачать лише користувачі, чия пошта додана до цього списку
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#666666] hover:text-[#111111] hover:bg-[#f2f2ef] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-2xl border border-[#fecdca] bg-[#fef3f2] px-3.5 py-2.5 text-xs text-[#b42318]">
            {error}
          </div>
        )}

        {isAdmin && (
          <form
            onSubmit={handleAdd}
            className="mb-4 rounded-2xl border border-[#e3e3df] bg-[#fafaf8] p-3.5 space-y-2.5"
          >
            <div className="text-xs font-semibold text-[#111111] flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5" />
              Додати корпоративну пошту
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="engineer@yavir2000.com"
                className="rounded-xl bg-white border border-[#dcdcd6] focus:border-[#111111] px-3 py-1.5 text-xs text-[#111111] focus:outline-none"
              />
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="ПІБ та підрозділ"
                className="rounded-xl bg-white border border-[#dcdcd6] focus:border-[#111111] px-3 py-1.5 text-xs text-[#111111] focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="rounded-xl bg-white border border-[#dcdcd6] px-2.5 py-1.5 text-xs text-[#111111] focus:outline-none"
              >
                <option value="member">Інженер / Оператор ПЦС</option>
                <option value="admin">Адміністратор доступу</option>
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-full bg-[#fdd746] hover:bg-[#f4ca25] disabled:opacity-50 px-4 py-1.5 text-xs font-semibold text-[#111111] transition cursor-pointer"
              >
                {submitting ? 'Додавання...' : 'Надати доступ'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-y-auto divide-y divide-[#efefe9] pr-1 flex-1">
          {loading ? (
            <div className="text-xs text-[#767773] py-8 text-center">Завантаження списку...</div>
          ) : (
            users.map((u) => (
              <div
                key={u.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#111111] truncate">
                      {u.displayName}
                    </span>
                    {u.role === 'admin' && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#fef7d6] text-[#6e5600]">
                        Адмін
                      </span>
                    )}
                    {u.email === currentUserEmail && (
                      <span className="text-[10px] text-[#767773]">(ви)</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#666666] font-mono-num truncate">
                    {u.email}
                  </div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleRemove(u.id)}
                    title="Відкликати доступ"
                    className="p-1.5 rounded-full text-[#8a8b87] hover:text-[#b42318] hover:bg-[#fef3f2] transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
