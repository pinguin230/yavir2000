import { ShieldOff, LogOut } from 'lucide-react';
import { signOutCurrentUser } from '../lib/firebase.js';

interface AccessDeniedScreenProps {
  email: string | null;
}

export function AccessDeniedScreen({ email }: AccessDeniedScreenProps) {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-slate-900 p-7 text-center shadow-2xl">
        <div className="mx-auto mb-4 h-14 w-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
          <ShieldOff className="w-7 h-7" />
        </div>
        <h1 className="text-lg font-semibold text-white mb-2">
          Доступ до карти компанії обмежено
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed mb-5">
          Ви увійшли як{' '}
          <span className="font-medium text-slate-200">{email ?? 'невідома пошта'}</span>, але цієї
          адреси немає у списку авторизованих співробітників охоронного підприємства.
        </p>
        <p className="text-xs text-slate-500 mb-6">
          Попросіть адміністратора компанії додати вашу пошту в розділі «Доступ співробітників».
        </p>
        <button
          type="button"
          onClick={() => void signOutCurrentUser()}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 px-4 py-2.5 text-sm font-medium transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Вийти та змінити пошту
        </button>
      </div>
    </div>
  );
}
