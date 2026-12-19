import { useState, type FormEvent } from 'react';
import { Shield, Mail, Lock, Sparkles, UserCheck, AlertTriangle } from 'lucide-react';
import {
  isDevAuthEnabled,
  isFirebaseConfigured,
  registerWithFirebaseEmail,
  sendFirebaseMagicLink,
  signInWithDevEmail,
  signInWithFirebaseEmail,
} from '../lib/firebase.js';

const DEV_PRESETS = [
  {
    email: 'admin@security.ua',
    name: 'Олександр Коваль (Головний інженер)',
    badge: 'Адмін',
  },
  {
    email: 'engineer@security.ua',
    name: 'Тарас Мельник (Інженер ТО)',
    badge: 'Інженер',
  },
  {
    email: 'dispatcher@security.ua',
    name: 'Ірина Савченко (Диспетчер ПЦС)',
    badge: 'Диспетчер',
  },
  {
    email: 'stranger@gmail.com',
    name: 'Сторонній Користувач (тест блокування)',
    badge: 'Немає доступу',
  },
];

export function LoginScreen() {
  const [mode, setMode] = useState<'password' | 'register' | 'magic' | 'dev'>(
    isFirebaseConfigured ? 'password' : 'dev',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    try {
      if (mode === 'dev') {
        if (!email.trim().includes('@')) {
          throw new Error('Введіть коректну електронну пошту');
        }
        signInWithDevEmail(email, displayName);
        return;
      }

      if (mode === 'password') {
        await signInWithFirebaseEmail(email, password);
      } else if (mode === 'register') {
        await registerWithFirebaseEmail(email, password, displayName);
      } else if (mode === 'magic') {
        await sendFirebaseMagicLink(email);
        setInfo(
          'Посилання для входу надіслано на вашу пошту. Перевірте вхідні повідомлення.',
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося виконати вхід');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/90 p-7 shadow-2xl">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-12 w-12 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-white">
              Карта охоронного підприємства
            </h1>
            <p className="text-xs text-slate-400">
              Спільна база об’єктів України та журнал обслуговування
            </p>
          </div>
        </div>

        <div className="flex gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800 mb-5 text-xs">
          {isFirebaseConfigured && (
            <>
              <button
                type="button"
                onClick={() => setMode('password')}
                className={`flex-1 py-2 px-2.5 rounded-lg font-medium transition ${
                  mode === 'password'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Пошта + Пароль
              </button>
              <button
                type="button"
                onClick={() => setMode('magic')}
                className={`flex-1 py-2 px-2.5 rounded-lg font-medium transition ${
                  mode === 'magic'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Вхід за лінком
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`flex-1 py-2 px-2.5 rounded-lg font-medium transition ${
                  mode === 'register'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Реєстрація
              </button>
            </>
          )}
          {isDevAuthEnabled && (
            <button
              type="button"
              onClick={() => setMode('dev')}
              className={`flex-1 py-2 px-2.5 rounded-lg font-medium transition ${
                mode === 'dev'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isFirebaseConfigured ? 'Dev-вхід' : 'Вхід за поштою (Dev)'}
            </button>
          )}
        </div>

        {!isFirebaseConfigured && (
          <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            Ключі Firebase ще не задані у <code className="text-amber-100">.env</code> — активний локальний режим входу за поштою. Сесія зберігається окремо для кожної вкладки браузера, тож можна відкрити 2 вкладки під різними інженерами й перевірити live-синхронізацію карти.
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            {info}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Робоча електронна пошта
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="engineer@security.ua"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {(mode === 'register' || mode === 'dev') && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                ПІБ / Посада співробітника {mode === 'dev' ? '(необов’язково)' : ''}
              </label>
              <input
                type="text"
                required={mode === 'register'}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Тарас Мельник"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {(mode === 'password' || mode === 'register') && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Пароль
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium py-2.5 text-sm transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {mode === 'magic' ? <Sparkles className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
            {loading
              ? 'Перевірка доступу...'
              : mode === 'magic'
                ? 'Надіслати посилання на пошту'
                : mode === 'register'
                  ? 'Створити акаунт Firebase'
                  : 'Увійти до карти компанії'}
          </button>
        </form>

        {mode === 'dev' && isDevAuthEnabled && (
          <div className="mt-6 pt-5 border-t border-slate-800">
            <p className="text-xs font-medium text-slate-400 mb-2.5">
              Швидкий вхід під тестовими акаунтами компанії:
            </p>
            <div className="space-y-2">
              {DEV_PRESETS.map((preset) => (
                <button
                  key={preset.email}
                  type="button"
                  onClick={() => signInWithDevEmail(preset.email, preset.name)}
                  className="w-full text-left rounded-xl border border-slate-800 hover:border-emerald-500/50 bg-slate-950/70 hover:bg-slate-950 px-3 py-2 transition flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-200 truncate">
                      {preset.name}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{preset.email}</div>
                  </div>
                  <span
                    className={`shrink-0 text-[10px] px-2 py-0.5 rounded-full border ${
                      preset.badge === 'Немає доступу'
                        ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                        : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    }`}
                  >
                    {preset.badge}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
