import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Lock, LogOut, Shield, UtensilsCrossed } from 'lucide-react';
import type { Lang, SiteSettings, StaffUser } from '../types';
import { BrandMark } from './BrandMark';
import { WaiterDashboard } from './WaiterDashboard';
import { AdminDashboard } from './AdminDashboard';

interface StaffPortalProps {
  lang: Lang;
  onToggleLang: () => void;
  onBackToGuest: () => void;
}

export const StaffPortal: React.FC<StaffPortalProps> = ({
  lang,
  onToggleLang,
  onBackToGuest,
}) => {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<StaffUser | null>(null);
  const [needsAdminSetup, setNeedsAdminSetup] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [mode, setMode] = useState<'waiter' | 'admin'>('waiter');

  // Auth form fields
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const init = async () => {
      try {
        const [bootRes, setRes] = await Promise.all([
          fetch('/api/auth/bootstrap-status'),
          fetch('/api/public/settings'),
        ]);
        if (bootRes.ok) {
          const bj = await bootRes.json();
          setNeedsAdminSetup(Boolean(bj.needsAdminSetup));
        } else {
          setNeedsAdminSetup(false);
        }
        if (setRes.ok) {
          const sj = await setRes.json();
          setSettings(sj.settings);
        }
      } catch {
        setNeedsAdminSetup(false);
      }
    };
    void init();
  }, []);

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/setup-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, displayName, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error || 'تعذر إنشاء حساب المدير.');
        return;
      }
      setToken(json.token);
      setUser(json.user);
      setNeedsAdminSetup(false);
      setMode('admin');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error || 'فشل تسجيل الدخول.');
        return;
      }
      setToken(json.token);
      setUser(json.user);
      setMode(json.user.role === 'admin' ? 'admin' : 'waiter');
      setPassword('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setPassword('');
  };

  const currency = settings?.currency || '€';

  if (needsAdminSetup === null) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0908] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-2 border-[#E84A27] border-t-transparent animate-spin" />
      </div>
    );
  }

  // ==================== AUTHENTICATION / FIRST ADMIN SETUP ====================
  if (!token || !user) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0908] text-[#F7F2EC] flex flex-col justify-between px-4 py-6">
        <header className="max-w-md w-full mx-auto flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToGuest}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#1A1412] border border-white/10 text-xs font-semibold flex items-center gap-2"
          >
            {lang === 'ar' ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            <span>{lang === 'ar' ? 'عودة للمنيو' : 'Retour au menu'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#1A1412] border border-white/10 text-xs font-bold"
          >
            {lang === 'ar' ? 'FR' : 'عربي'}
          </button>
        </header>

        <main className="max-w-md w-full mx-auto my-auto py-8">
          <div className="rounded-3xl bg-[#1A1412] border border-white/10 p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex flex-col items-center text-center gap-3">
              <BrandMark
                logoUrl={settings?.logo_url}
                name={settings?.restaurant_name || 'Mexicain Food 39'}
                size="md"
              />
              <div>
                <h1 className="text-xl font-extrabold">
                  {needsAdminSetup
                    ? lang === 'ar'
                      ? 'إعداد أول حساب مدير'
                      : 'Configuration du premier administrateur'
                    : lang === 'ar'
                      ? 'بوابة النادل والإدارة'
                      : 'Portail Serveur & Admin'}
                </h1>
                <p className="mt-1 text-xs text-[#B8A99A]">
                  {needsAdminSetup
                    ? lang === 'ar'
                      ? 'أنشئ حساب المدير الرئيسي لإدارة القائمة والطاولات وحسابات النُدُل.'
                      : 'Créez le compte administrateur principal pour gérer le menu et les tables.'
                    : lang === 'ar'
                      ? 'سجّل الدخول بحساب النادل أو المدير.'
                      : 'Connectez-vous avec votre compte serveur ou administrateur.'}
                </p>
              </div>
            </div>

            {authError && (
              <div className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 px-4 py-3 text-xs text-[#FCA5A5]">
                {authError}
              </div>
            )}

            <form
              onSubmit={needsAdminSetup ? handleSetupAdmin : handleLogin}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                  {lang === 'ar' ? 'اسم المستخدم' : 'Nom d’utilisateur'}
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  autoComplete="username"
                  className="w-full min-h-[46px] rounded-xl bg-[#120E0C] border border-white/10 px-4 text-sm text-[#F7F2EC] focus:outline-none focus:border-[#E84A27]"
                />
              </div>

              {needsAdminSetup && (
                <div>
                  <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                    {lang === 'ar' ? 'الاسم الظاهر' : 'Nom affiché'}
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={lang === 'ar' ? 'المدير الرئيسي' : 'Gérant'}
                    className="w-full min-h-[46px] rounded-xl bg-[#120E0C] border border-white/10 px-4 text-sm text-[#F7F2EC] focus:outline-none focus:border-[#E84A27]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                  {lang === 'ar' ? 'كلمة المرور' : 'Mot de passe'}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={needsAdminSetup ? 'new-password' : 'current-password'}
                  className="w-full min-h-[46px] rounded-xl bg-[#120E0C] border border-white/10 px-4 text-sm text-[#F7F2EC] focus:outline-none focus:border-[#E84A27]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {submitting
                    ? '...'
                    : needsAdminSetup
                      ? lang === 'ar'
                        ? 'إنشاء حساب المدير والدخول'
                        : 'Créer et se connecter'
                      : lang === 'ar'
                        ? 'تسجيل الدخول'
                        : 'Se connecter'}
                </span>
              </button>
            </form>
          </div>
        </main>
        <div />
      </div>
    );
  }

  // ==================== STAFF / ADMIN DASHBOARD SHELL ====================
  return (
    <div className="min-h-[100dvh] bg-[#0B0908] text-[#F7F2EC]">
      <header className="no-print sticky top-0 z-30 bg-[#0B0908]/95 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandMark
              logoUrl={settings?.logo_url}
              name={settings?.restaurant_name || 'Mexicain Food 39'}
              size="sm"
            />
            <div>
              <p className="text-sm font-bold leading-tight">
                {settings?.restaurant_name || 'Mexicain Food 39'}
              </p>
              <p className="text-xs text-[#F59E0B]">
                {user.display_name} · {user.role === 'admin' ? (lang === 'ar' ? 'مدير' : 'Admin') : lang === 'ar' ? 'نادل' : 'Serveur'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {user.role === 'admin' && (
              <div className="flex items-center bg-[#1A1412] border border-white/10 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setMode('waiter')}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
                    mode === 'waiter' ? 'bg-[#E84A27] text-white' : 'text-[#B8A99A]'
                  }`}
                >
                  <UtensilsCrossed className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'الطلبات' : 'Commandes'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('admin')}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 ${
                    mode === 'admin' ? 'bg-[#E84A27] text-white' : 'text-[#B8A99A]'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'الإدارة' : 'Admin'}</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleLang}
              className="min-h-[40px] px-3 rounded-xl bg-[#1A1412] border border-white/10 text-xs font-bold"
            >
              {lang === 'ar' ? 'FR' : 'عربي'}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[40px] px-3 rounded-xl bg-[#1A1412] border border-white/10 text-xs font-semibold text-[#FCA5A5] flex items-center gap-1.5"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">{lang === 'ar' ? 'خروج' : 'Déconnexion'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {mode === 'admin' && user.role === 'admin' ? (
          <AdminDashboard
            token={token}
            lang={lang}
            onSettingsUpdated={(s) => setSettings(s)}
          />
        ) : (
          <WaiterDashboard
            token={token}
            user={user}
            currency={currency}
            lang={lang}
          />
        )}
      </main>
    </div>
  );
};
