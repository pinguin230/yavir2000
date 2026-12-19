import { useEffect, useState, type FormEvent } from 'react';
import { X, Users, Trash2, UserPlus, ShieldCheck } from 'lucide-react';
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
    <div className="fixed inset-0 z-[2000] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Доступ співробітників до карти
              </h2>
              <p className="text-xs text-slate-400">
                Лише користувачі з цього списку бачать об’єкти після входу через Firebase
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {isAdmin && (
          <form
            onSubmit={handleAdd}
            className="mb-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-2.5"
          >
            <div className="text-xs font-medium text-slate-300 flex items-center gap-1.5">
              <UserPlus className="w-3.5 h-3.5 text-emerald-400" />
              Надати доступ новому співробітнику
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@security.ua"
                className="rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="ПІБ та посада"
                className="rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
              >
                <option value="member">Співробітник (карта + ТО + замітки)</option>
                <option value="admin">Адміністратор (керування доступом)</option>
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3.5 py-1.5 text-xs font-medium text-white cursor-pointer"
              >
                {submitting ? 'Додавання...' : 'Додати пошту'}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-y-auto space-y-2 pr-1 flex-1">
          {loading ? (
            <div className="text-xs text-slate-400 py-6 text-center">Завантаження...</div>
          ) : (
            users.map((u) => (
              <div
                key={u.id}
                className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-white truncate">
                      {u.displayName}
                    </span>
                    {u.role === 'admin' && (
                      <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        <ShieldCheck className="w-3 h-3" />
                        Адмін
                      </span>
                    )}
                    {u.email === currentUserEmail && (
                      <span className="text-[10px] text-slate-500">(ви)</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">{u.email}</div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleRemove(u.id)}
                    title="Відкликати доступ"
                    className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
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
