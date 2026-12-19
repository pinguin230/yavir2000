import { useState, type FormEvent } from 'react';
import { ArrowRight, AlertCircle } from 'lucide-react';
import {
  isDevAuthEnabled,
  isFirebaseConfigured,
  registerWithFirebaseEmail,
  sendFirebaseMagicLink,
  signInWithDevEmail,
  signInWithFirebaseEmail,
} from '../lib/firebase.js';

const DEV_ACCOUNTS = [
  {
    email: 'admin@security.ua',
    name: 'Олександр Коваль',
    roleLabel: 'Керівник служби ТО · Адмін',
  },
  {
    email: 'engineer@security.ua',
    name: 'Тарас Мельник',
    roleLabel: 'Інженер ПЦС',
  },
  {
    email: 'dispatcher@security.ua',
    name: 'Ірина Савченко',
    roleLabel: 'Оператор ПЦС',
  },
  {
    email: 'stranger@gmail.com',
    name: 'Сторонній користувач',
    roleLabel: 'Перевірка відмови в доступі',
    denied: true,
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
          throw new Error('Вкажіть коректну корпоративну пошту');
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
        setInfo('Посилання для входу надіслано на вказану пошту.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Помилка авторизації');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f6f6f4] flex items-center justify-center p-4">
      <div className="w-full max-w-[420px] rounded-3xl bg-white border border-[#e3e3df] shadow-[0_18px_50px_rgba(17,17,17,0.06)] overflow-hidden">
        {/* Authentic YAVIR-2000 Carbon Header */}
        <div className="bg-[#131515] px-7 pt-7 pb-6 text-white">
          <img
            src="/brand/yavir-logo-white.png"
            alt="YAVIR-2000"
            className="h-6 w-auto object-contain mb-4"
          />
          <h1 className="text-lg font-semibold tracking-tight text-white">
            Внутрішня карта обслуговування
          </h1>
          <p className="text-xs text-[#a6a7a3] mt-1 leading-relaxed">
            Облік об’єктів пультової охорони, графік регламентного ТО та оперативні замітки інженерів по Україні.
          </p>
        </div>

        <div className="p-7">
          {isFirebaseConfigured && (
            <div className="flex gap-1 p-1 rounded-full bg-[#f2f2ef] mb-5 text-xs">
              <button
                type="button"
                onClick={() => setMode('password')}
                className={`flex-1 py-1.5 rounded-full font-medium transition cursor-pointer ${
                  mode === 'password'
                    ? 'bg-white text-[#111111] shadow-xs'
                    : 'text-[#666666] hover:text-[#111111]'
                }`}
              >
                Пароль
              </button>
              <button
                type="button"
                onClick={() => setMode('magic')}
                className={`flex-1 py-1.5 rounded-full font-medium transition cursor-pointer ${
                  mode === 'magic'
                    ? 'bg-white text-[#111111] shadow-xs'
                    : 'text-[#666666] hover:text-[#111111]'
                }`}
              >
                Лінк на пошту
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`flex-1 py-1.5 rounded-full font-medium transition cursor-pointer ${
                  mode === 'register'
                    ? 'bg-white text-[#111111] shadow-xs'
                    : 'text-[#666666] hover:text-[#111111]'
                }`}
              >
                Реєстрація
              </button>
              {isDevAuthEnabled && (
                <button
                  type="button"
                  onClick={() => setMode('dev')}
                  className={`px-3 py-1.5 rounded-full font-medium transition cursor-pointer ${
                    mode === 'dev'
                      ? 'bg-white text-[#111111] shadow-xs'
                      : 'text-[#666666] hover:text-[#111111]'
                  }`}
                >
                  Dev
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-2xl border border-[#fecdca] bg-[#fef3f2] px-3.5 py-2.5 text-xs text-[#b42318] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {info && (
            <div className="mb-4 rounded-2xl border border-[#abefc6] bg-[#ecfdf3] px-3.5 py-2.5 text-xs text-[#15803d]">
              {info}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-[#333432] mb-1.5">
                Корпоративна пошта
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@yavir2000.com"
                className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#999994] focus:outline-none transition"
              />
            </div>

            {(mode === 'register' || mode === 'dev') && (
              <div>
                <label className="block text-xs font-medium text-[#333432] mb-1.5">
                  Ім’я та прізвище {mode === 'dev' ? '(необов’язково)' : ''}
                </label>
                <input
                  type="text"
                  required={mode === 'register'}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Тарас Мельник"
                  className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#999994] focus:outline-none transition"
                />
              </div>
            )}

            {(mode === 'password' || mode === 'register') && (
              <div>
                <label className="block text-xs font-medium text-[#333432] mb-1.5">
                  Пароль
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl bg-[#f8f8f6] border border-[#dcdcd6] focus:bg-white focus:border-[#111111] px-3.5 py-2.5 text-sm text-[#111111] placeholder:text-[#999994] focus:outline-none transition"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-[#fdd746] hover:bg-[#f4ca25] disabled:opacity-50 text-[#111111] font-semibold py-2.5 px-5 text-sm transition flex items-center justify-center gap-2 cursor-pointer mt-1"
            >
              <span>
                {loading
                  ? 'Перевірка доступу...'
                  : mode === 'magic'
                    ? 'Надіслати лінк для входу'
                    : mode === 'register'
                      ? 'Зареєструвати пошту'
                      : 'Увійти в систему'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {mode === 'dev' && isDevAuthEnabled && (
            <div className="mt-6 pt-5 border-t border-[#ecece8]">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-[11px] font-medium text-[#666666]">
                  Швидкий локальний вхід (окремо для вкладки)
                </span>
              </div>
              <div className="space-y-1.5">
                {DEV_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => signInWithDevEmail(acc.email, acc.name)}
                    className="w-full text-left rounded-xl border border-[#e6e6e1] hover:border-[#111111] bg-[#fafaf8] hover:bg-white px-3 py-2 transition flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#111111] truncate">
                        {acc.name}
                      </div>
                      <div className="text-[11px] text-[#767773] truncate">{acc.roleLabel}</div>
                    </div>
                    <span
                      className={`shrink-0 text-[10px] font-mono-num px-2 py-0.5 rounded-full ${
                        acc.denied
                          ? 'bg-[#fef3f2] text-[#b42318]'
                          : 'bg-[#f0f0ed] text-[#4a4b48]'
                      }`}
                    >
                      {acc.email}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
