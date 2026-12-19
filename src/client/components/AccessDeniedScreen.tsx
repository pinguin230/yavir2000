import { LogOut, Lock } from 'lucide-react';
import { signOutCurrentUser } from '../lib/firebase.js';

interface AccessDeniedScreenProps {
  email: string | null;
}

export function AccessDeniedScreen({ email }: AccessDeniedScreenProps) {
  return (
    <div className="min-h-screen bg-[#f6f6f4] flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-3xl border border-[#e3e3df] bg-white p-8 shadow-[0_18px_50px_rgba(17,17,17,0.06)]">
        <div className="flex items-center justify-between mb-6">
          <img
            src="/brand/yavir-logo-dark.png"
            alt="YAVIR-2000"
            className="h-5 w-auto object-contain"
          />
          <span className="inline-flex items-center gap-1 rounded-full bg-[#fef3f2] px-2.5 py-1 text-[11px] font-medium text-[#b42318]">
            <Lock className="w-3 h-3" />
            Немає доступу
          </span>
        </div>

        <h1 className="text-lg font-semibold text-[#111111] mb-2">
          Вашу пошту ще не підключено до карти компанії
        </h1>
        <p className="text-sm text-[#5e5f5c] leading-relaxed mb-4">
          Обліковий запис <strong className="text-[#111111]">{email ?? '—'}</strong> успішно пройшов
          перевірку пошти, але відсутній у внутрішньому списку співробітників «Явір-2000».
        </p>
        <p className="text-xs text-[#767773] leading-relaxed mb-6">
          Передайте цю електронну адресу керівнику служби технічного обслуговування або адміністратору, щоб він додав її у розділі «Доступ».
        </p>

        <button
          type="button"
          onClick={() => void signOutCurrentUser()}
          className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#131515] hover:bg-black text-white px-5 py-2.5 text-xs font-semibold transition cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Вийти та увійти з іншої пошти
        </button>
      </div>
    </div>
  );
}
