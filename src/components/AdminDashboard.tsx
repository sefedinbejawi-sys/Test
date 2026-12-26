import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  ImagePlus,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  Settings,
  Trash2,
  UserPlus,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import type {
  AdminTableRecord,
  Category,
  Lang,
  MenuItem,
  SiteSettings,
  StaffUser,
} from '../types';
import { formatMoney, pickText } from '../i18n';
import { DishEmptyFrame } from './DishEmptyFrame';

interface AdminDashboardProps {
  token: string;
  lang: Lang;
  onSettingsUpdated: (settings: SiteSettings) => void;
}

type AdminTab = 'menu' | 'tables' | 'waiters' | 'settings';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  token,
  lang,
  onSettingsUpdated,
}) => {
  const [tab, setTab] = useState<AdminTab>('menu');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Settings state
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Menu state
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [newCatAr, setNewCatAr] = useState('');
  const [newCatFr, setNewCatFr] = useState('');
  const [editingItem, setEditingItem] = useState<Partial<MenuItem> | null>(null);

  // Tables state
  const [tables, setTables] = useState<AdminTableRecord[]>([]);
  const [newTableNum, setNewTableNum] = useState('');
  const [printTable, setPrintTable] = useState<AdminTableRecord | null>(null);

  // Waiters state
  const [waiters, setWaiters] = useState<StaffUser[]>([]);
  const [newWaiterUsername, setNewWaiterUsername] = useState('');
  const [newWaiterName, setNewWaiterName] = useState('');
  const [newWaiterPassword, setNewWaiterPassword] = useState('');

  const flash = (msg: string) => {
    setNotice(msg);
    setError(null);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const loadAll = useCallback(async () => {
    try {
      const [sRes, mRes, tRes, wRes] = await Promise.all([
        fetch('/api/public/settings'),
        fetch('/api/admin/menu', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/admin/tables', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/admin/waiters', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (sRes.ok) {
        const sj = await sRes.json();
        setSettings(sj.settings);
      }
      if (mRes.ok) {
        const mj = await mRes.json();
        setCategories(mj.categories || []);
        setItems(mj.items || []);
      }
      if (tRes.ok) {
        const tj = await tRes.json();
        setTables(tj.tables || []);
      }
      if (wRes.ok) {
        const wj = await wRes.json();
        setWaiters(wj.waiters || []);
      }
    } catch {
      setError(lang === 'ar' ? 'تعذر تحميل بيانات الإدارة.' : 'Erreur de chargement admin.');
    }
  }, [token, lang]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const uploadMediaFile = async (file: File): Promise<{ url: string; mediaType: 'image' | 'video' } | null> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/admin/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'فشل رفع الملف.');
      return null;
    }
    return json;
  };

  // ---- Site Settings Handlers ----
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'تعذر حفظ الإعدادات.');
        return;
      }
      setSettings(json.settings);
      onSettingsUpdated(json.settings);
      flash(lang === 'ar' ? 'تم حفظ إعدادات الموقع بنجاح' : 'Paramètres enregistrés');
    } finally {
      setSavingSettings(false);
    }
  };

  // ---- Category Handlers ----
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatAr.trim() || !newCatFr.trim()) return;
    const res = await fetch('/api/admin/categories', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name_ar: newCatAr.trim(),
        name_fr: newCatFr.trim(),
        sort_order: categories.length + 1,
      }),
    });
    if (res.ok) {
      setNewCatAr('');
      setNewCatFr('');
      await loadAll();
      flash(lang === 'ar' ? 'تمت إضافة الصنف' : 'Catégorie ajoutée');
    }
  };

  const handleDeleteCategory = async (id: number) => {
    const res = await fetch(`/api/admin/categories/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      await loadAll();
      flash(lang === 'ar' ? 'تم حذف الصنف' : 'Catégorie supprimée');
    }
  };

  // ---- Dish Handlers ----
  const handleToggleAvailability = async (item: MenuItem) => {
    const res = await fetch(`/api/admin/menu-items/${item.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ is_available: item.is_available === 1 ? 0 : 1 }),
    });
    if (res.ok) {
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, is_available: item.is_available === 1 ? 0 : 1 } : it))
      );
    }
  };

  const handleDeleteDish = async (id: number) => {
    const res = await fetch(`/api/admin/menu-items/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      await loadAll();
      flash(lang === 'ar' ? 'تم حذف المنتج' : 'Plat supprimé');
    }
  };

  // ---- Table Handlers ----
  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTableNum.trim()) return;
    const res = await fetch('/api/admin/tables', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ table_number: newTableNum.trim() }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'تعذر إضافة الطاولة.');
      return;
    }
    setNewTableNum('');
    setTables((prev) => [...prev, json.table]);
    flash(lang === 'ar' ? 'تمت إضافة الطاولة وتوليد QR' : 'Table ajoutée');
  };

  const handleRotateTable = async (id: number) => {
    const res = await fetch(`/api/admin/tables/${id}/rotate-token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    if (res.ok) {
      setTables((prev) => prev.map((t) => (t.id === id ? json.table : t)));
      flash(lang === 'ar' ? 'تم تجديد رمز QR وإبطال الرابط القديم' : 'QR code renouvelé');
    }
  };

  const handleDeleteTable = async (id: number) => {
    const res = await fetch(`/api/admin/tables/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      await loadAll();
      flash(lang === 'ar' ? 'تم تحديث قائمة الطاولات' : 'Table supprimée');
    }
  };

  // ---- Waiters Handlers ----
  const handleAddWaiter = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/admin/waiters', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        username: newWaiterUsername.trim(),
        display_name: newWaiterName.trim(),
        password: newWaiterPassword,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'تعذر إنشاء حساب النادل.');
      return;
    }
    setNewWaiterUsername('');
    setNewWaiterName('');
    setNewWaiterPassword('');
    setWaiters((prev) => [json.waiter, ...prev]);
    flash(lang === 'ar' ? 'تم إنشاء حساب النادل بنجاح' : 'Compte serveur créé');
  };

  const handleToggleWaiter = async (w: StaffUser) => {
    const res = await fetch(`/api/admin/waiters/${w.id}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ is_active: w.is_active === 1 ? 0 : 1 }),
    });
    const json = await res.json();
    if (res.ok) {
      setWaiters((prev) => prev.map((x) => (x.id === w.id ? json.waiter : x)));
    }
  };

  const handleDeleteWaiter = async (id: number) => {
    const res = await fetch(`/api/admin/waiters/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setWaiters((prev) => prev.filter((x) => x.id !== id));
      flash(lang === 'ar' ? 'تم حذف حساب النادل' : 'Serveur supprimé');
    }
  };

  const currency = settings?.currency || '€';

  return (
    <div className="space-y-6">
      {/* Admin Sub-Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            { id: 'menu', labelAr: 'المنتجات والأصناف', labelFr: 'Menu & Catégories', Icon: Utensils },
            { id: 'tables', labelAr: 'الطاولات و QR', labelFr: 'Tables & QR', Icon: QrCode },
            { id: 'waiters', labelAr: 'حسابات النُدُل', labelFr: 'Serveurs', Icon: Users },
            { id: 'settings', labelAr: 'إعدادات الموقع', labelFr: 'Paramètres', Icon: Settings },
          ] as const
        ).map(({ id, labelAr, labelFr, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 flex items-center gap-2 border transition-colors ${
              tab === id
                ? 'bg-[#E84A27] text-white border-[#E84A27]'
                : 'bg-[#1A1412] text-[#B8A99A] border-white/10 hover:text-[#F7F2EC]'
            }`}
          >
            <Icon className="w-4 h-4" />
            <span>{pickText(lang, labelAr, labelFr)}</span>
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-2xl bg-[#22C55E]/15 border border-[#22C55E]/40 px-4 py-3 text-sm text-[#86EFAC]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/40 px-4 py-3 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* ==================== TAB: MENU & CATEGORIES ==================== */}
      {tab === 'menu' && (
        <div className="space-y-6">
          {/* Categories Section */}
          <section className="rounded-3xl bg-[#1A1412] border border-white/10 p-5 space-y-4">
            <h2 className="text-base font-bold">
              {lang === 'ar' ? 'الأصناف' : 'Catégories'}
            </h2>
            <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newCatAr}
                onChange={(e) => setNewCatAr(e.target.value)}
                placeholder="اسم الصنف بالعربية"
                className="min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm text-[#F7F2EC]"
              />
              <input
                type="text"
                required
                value={newCatFr}
                onChange={(e) => setNewCatFr(e.target.value)}
                placeholder="Nom en français"
                className="min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm text-[#F7F2EC]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-[#F59E0B] text-[#0B0908] font-bold text-sm flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'ar' ? 'إضافة صنف' : 'Ajouter'}</span>
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#120E0C] border border-white/10 text-xs"
                >
                  <span className="font-semibold text-[#F7F2EC]">
                    {cat.name_ar} · {cat.name_fr}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(cat.id)}
                    className="text-[#EF4444] hover:opacity-80 p-1"
                    aria-label="Delete category"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Products Section */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold">
                {lang === 'ar' ? 'المنتجات' : 'Plats'} ({items.length})
              </h2>
              <button
                type="button"
                onClick={() =>
                  setEditingItem({
                    category_id: categories[0]?.id || 1,
                    name_ar: '',
                    name_fr: '',
                    description_ar: '',
                    description_fr: '',
                    price_cents: 1000,
                    media_url: null,
                    media_type: 'image',
                    is_available: 1,
                    ingredients: [],
                    addons: [],
                  })
                }
                className="min-h-[44px] px-4 rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-sm flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'ar' ? 'منتج جديد' : 'Nouveau plat'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl bg-[#1A1412] border border-white/10 overflow-hidden flex flex-col"
                >
                  <div className="aspect-[4/3] w-full bg-[#120E0C] relative overflow-hidden">
                    {item.media_url ? (
                      item.media_type === 'video' ? (
                        <video src={item.media_url} className="w-full h-full object-cover" muted />
                      ) : (
                        <img
                          src={item.media_url}
                          alt={item.name_ar}
                          className="w-full h-full object-cover"
                        />
                      )
                    ) : (
                      <DishEmptyFrame title={pickText(lang, item.name_ar, item.name_fr)} lang={lang} />
                    )}
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-sm text-[#F7F2EC]">
                          {pickText(lang, item.name_ar, item.name_fr)}
                        </h3>
                        <span className="font-mono-num text-sm font-bold text-[#F59E0B] shrink-0">
                          {formatMoney(item.price_cents, currency)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#B8A99A]">
                        {item.ingredients.length} {lang === 'ar' ? 'مكونات' : 'ingrédients'} ·{' '}
                        {item.addons.length} {lang === 'ar' ? 'إضافات' : 'suppléments'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => handleToggleAvailability(item)}
                        className={`flex-1 min-h-[40px] rounded-xl text-xs font-bold border ${
                          item.is_available === 1
                            ? 'bg-[#22C55E]/10 border-[#22C55E]/40 text-[#22C55E]'
                            : 'bg-[#EF4444]/10 border-[#EF4444]/40 text-[#FCA5A5]'
                        }`}
                      >
                        {item.is_available === 1
                          ? lang === 'ar'
                            ? 'متوفر'
                            : 'Disponible'
                          : lang === 'ar'
                            ? 'نفد'
                            : 'Épuisé'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingItem(item)}
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-[#120E0C] border border-white/10 flex items-center justify-center text-[#F7F2EC]"
                        aria-label="Edit dish"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDish(item.id)}
                        className="min-w-[40px] min-h-[40px] rounded-xl bg-[#120E0C] border border-white/10 flex items-center justify-center text-[#EF4444]"
                        aria-label="Delete dish"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ==================== TAB: TABLES & QR ==================== */}
      {tab === 'tables' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddTable}
            className="rounded-3xl bg-[#1A1412] border border-white/10 p-5 flex flex-wrap items-center gap-3"
          >
            <input
              type="text"
              required
              value={newTableNum}
              onChange={(e) => setNewTableNum(e.target.value)}
              placeholder={lang === 'ar' ? 'رقم الطاولة (مثال: 6 أو VIP-1)' : 'Numéro de table (ex: 6)'}
              className="flex-1 min-w-[200px] min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-4 text-sm text-[#F7F2EC]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-sm flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إضافة طاولة وتوليد QR' : 'Ajouter table + QR'}</span>
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {tables
              .filter((t) => t.is_active === 1)
              .map((table) => (
                <article
                  key={table.id}
                  className="rounded-3xl bg-[#1A1412] border border-white/10 p-5 flex flex-col items-center text-center gap-4"
                >
                  <div>
                    <h3 className="text-lg font-extrabold text-[#F59E0B] font-mono-num">
                      {lang === 'ar' ? `طاولة ${table.table_number}` : `Table ${table.table_number}`}
                    </h3>
                    <p className="text-[11px] text-[#B8A99A] font-mono-num mt-0.5 truncate max-w-[240px]">
                      {table.qr_token.slice(0, 14)}...
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-white">
                    <img
                      src={table.qr_png_data_url}
                      alt={`QR Table ${table.table_number}`}
                      className="w-40 h-40 object-contain"
                    />
                  </div>

                  <div className="w-full grid grid-cols-2 gap-2">
                    <a
                      href={table.qr_png_data_url}
                      download={`MexicainFood39-Table-${table.table_number}.png`}
                      className="min-h-[42px] px-3 rounded-xl bg-[#120E0C] border border-white/10 text-xs font-bold text-[#F7F2EC] flex items-center justify-center gap-1.5 hover:border-white/25"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'تحميل' : 'Télécharger'}</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        setPrintTable(table);
                        window.setTimeout(() => window.print(), 200);
                      }}
                      className="min-h-[42px] px-3 rounded-xl bg-[#120E0C] border border-white/10 text-xs font-bold text-[#F7F2EC] flex items-center justify-center gap-1.5 hover:border-white/25"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'طباعة' : 'Imprimer'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRotateTable(table.id)}
                      className="min-h-[42px] px-3 rounded-xl bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-xs font-bold text-[#F59E0B] flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'تجديد الرمز' : 'Renouveler'}</span>
                    </button>

                    <a
                      href={table.qr_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-3 rounded-xl bg-[#E84A27]/15 border border-[#E84A27]/40 text-xs font-bold text-[#F7F2EC] flex items-center justify-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{lang === 'ar' ? 'معاينة' : 'Tester'}</span>
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDeleteTable(table.id)}
                    className="text-xs text-[#EF4444] hover:underline flex items-center gap-1 pt-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'حذف الطاولة' : 'Supprimer'}</span>
                  </button>
                </article>
              ))}
          </div>

          {/* Dedicated Printable Card Overlay when Printing */}
          {printTable && (
            <div className="hidden print:flex fixed inset-0 bg-white text-black flex-col items-center justify-center p-10 text-center">
              <h1 className="text-3xl font-extrabold mb-2">{settings?.restaurant_name || 'Mexicain Food 39'}</h1>
              <p className="text-xl font-bold mb-6">
                طاولة {printTable.table_number} / Table {printTable.table_number}
              </p>
              <img src={printTable.qr_png_data_url} alt="Print QR" className="w-72 h-72 mb-6" />
              <p className="text-base">امسح الرمز لفتح القائمة والطلب مباشرة · Scannez pour commander</p>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB: WAITERS ==================== */}
      {tab === 'waiters' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddWaiter}
            className="rounded-3xl bg-[#1A1412] border border-white/10 p-5 space-y-4"
          >
            <h2 className="text-base font-bold flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-[#F59E0B]" />
              <span>{lang === 'ar' ? 'إضافة حساب نادل جديد' : 'Créer un compte serveur'}</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newWaiterUsername}
                onChange={(e) => setNewWaiterUsername(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المستخدم (إنجليزي)' : 'Identifiant (ex: karim)'}
                className="min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm text-[#F7F2EC]"
              />
              <input
                type="text"
                required
                value={newWaiterName}
                onChange={(e) => setNewWaiterName(e.target.value)}
                placeholder={lang === 'ar' ? 'الاسم الظاهر (مثال: كريم)' : 'Nom affiché'}
                className="min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm text-[#F7F2EC]"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newWaiterPassword}
                onChange={(e) => setNewWaiterPassword(e.target.value)}
                placeholder={lang === 'ar' ? 'كلمة المرور (6+ أحرف)' : 'Mot de passe (6+ car.)'}
                className="min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm text-[#F7F2EC]"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-sm"
            >
              {lang === 'ar' ? 'إنشاء الحساب' : 'Créer le compte'}
            </button>
          </form>

          <div className="rounded-3xl bg-[#1A1412] border border-white/10 divide-y divide-white/10 overflow-hidden">
            {waiters.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#B8A99A]">
                {lang === 'ar' ? 'لا يوجد نُدُل مضافون بعد.' : 'Aucun serveur créé.'}
              </div>
            ) : (
              waiters.map((w) => (
                <div key={w.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-sm text-[#F7F2EC]">{w.display_name}</p>
                    <p className="text-xs text-[#B8A99A] font-mono-num">@{w.username}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleWaiter(w)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border ${
                        w.is_active === 1
                          ? 'bg-[#22C55E]/10 border-[#22C55E]/40 text-[#22C55E]'
                          : 'bg-[#EF4444]/10 border-[#EF4444]/40 text-[#FCA5A5]'
                      }`}
                    >
                      {w.is_active === 1
                        ? lang === 'ar'
                          ? 'مفعّل'
                          : 'Actif'
                        : lang === 'ar'
                          ? 'معطّل'
                          : 'Désactivé'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteWaiter(w.id)}
                      className="min-w-[38px] min-h-[38px] rounded-xl bg-[#120E0C] border border-white/10 text-[#EF4444] flex items-center justify-center"
                      aria-label="Delete waiter"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB: SITE SETTINGS ==================== */}
      {tab === 'settings' && settings && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-3xl bg-[#1A1412] border border-white/10 p-5 sm:p-6 space-y-5 max-w-3xl"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                {lang === 'ar' ? 'اسم المطعم' : 'Nom du restaurant'}
              </label>
              <input
                type="text"
                required
                value={settings.restaurant_name}
                onChange={(e) => setSettings({ ...settings, restaurant_name: e.target.value })}
                className="w-full min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                {lang === 'ar' ? 'العملة (مثال: € أو دج أو MAD)' : 'Devise'}
              </label>
              <input
                type="text"
                required
                value={settings.currency}
                onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                className="w-full min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm"
              />
            </div>
          </div>

          {/* Logo Upload */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#B8A99A]">
              {lang === 'ar' ? 'شعار المطعم' : 'Logo du restaurant'}
            </label>
            <div className="flex flex-wrap items-center gap-3">
              {settings.logo_url && (
                <img
                  src={settings.logo_url}
                  alt="Logo"
                  className="w-14 h-14 rounded-xl object-cover border border-white/10"
                />
              )}
              <label className="min-h-[44px] px-4 rounded-xl bg-[#120E0C] border border-white/15 text-xs font-bold flex items-center gap-2 cursor-pointer hover:border-[#E84A27]">
                <ImagePlus className="w-4 h-4 text-[#F59E0B]" />
                <span>{lang === 'ar' ? 'رفع شعار جديد' : 'Téléverser un logo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const up = await uploadMediaFile(file);
                    if (up) setSettings({ ...settings, logo_url: up.url });
                  }}
                />
              </label>
              {settings.logo_url && (
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, logo_url: null })}
                  className="min-h-[44px] px-3 rounded-xl text-xs text-[#FCA5A5] border border-[#EF4444]/30"
                >
                  {lang === 'ar' ? 'حذف الشعار' : 'Supprimer'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                عنوان الترحيب (عربي)
              </label>
              <input
                type="text"
                value={settings.welcome_title_ar}
                onChange={(e) => setSettings({ ...settings, welcome_title_ar: e.target.value })}
                className="w-full min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                Titre de bienvenue (FR)
              </label>
              <input
                type="text"
                value={settings.welcome_title_fr}
                onChange={(e) => setSettings({ ...settings, welcome_title_fr: e.target.value })}
                className="w-full min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                نص الترحيب الفرعي (عربي)
              </label>
              <textarea
                rows={2}
                value={settings.welcome_subtitle_ar}
                onChange={(e) => setSettings({ ...settings, welcome_subtitle_ar: e.target.value })}
                className="w-full rounded-xl bg-[#120E0C] border border-white/10 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                Sous-titre de bienvenue (FR)
              </label>
              <textarea
                rows={2}
                value={settings.welcome_subtitle_fr}
                onChange={(e) => setSettings({ ...settings, welcome_subtitle_fr: e.target.value })}
                className="w-full rounded-xl bg-[#120E0C] border border-white/10 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="url"
              value={settings.instagram_url}
              onChange={(e) => setSettings({ ...settings, instagram_url: e.target.value })}
              placeholder="Instagram URL"
              className="min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm"
            />
            <input
              type="url"
              value={settings.tiktok_url}
              onChange={(e) => setSettings({ ...settings, tiktok_url: e.target.value })}
              placeholder="TikTok URL"
              className="min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm"
            />
            <input
              type="url"
              value={settings.facebook_url}
              onChange={(e) => setSettings({ ...settings, facebook_url: e.target.value })}
              placeholder="Facebook URL"
              className="min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm"
            />
            <input
              type="url"
              value={settings.whatsapp_url}
              onChange={(e) => setSettings({ ...settings, whatsapp_url: e.target.value })}
              placeholder="WhatsApp URL (https://wa.me/...)"
              className="min-h-[44px] rounded-xl bg-[#120E0C] border border-white/10 px-3.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[48px] px-6 rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-sm flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>{lang === 'ar' ? 'حفظ الإعدادات' : 'Enregistrer'}</span>
          </button>
        </form>
      )}

      {/* ==================== DISH EDITOR MODAL ==================== */}
      {editingItem && (
        <DishEditorModal
          initial={editingItem}
          categories={categories}
          lang={lang}
          token={token}
          uploadMediaFile={uploadMediaFile}
          onClose={() => setEditingItem(null)}
          onSaved={async () => {
            setEditingItem(null);
            await loadAll();
            flash(lang === 'ar' ? 'تم حفظ المنتج بنجاح' : 'Plat enregistré');
          }}
        />
      )}
    </div>
  );
};

interface DishEditorModalProps {
  initial: Partial<MenuItem>;
  categories: Category[];
  lang: Lang;
  token: string;
  uploadMediaFile: (file: File) => Promise<{ url: string; mediaType: 'image' | 'video' } | null>;
  onClose: () => void;
  onSaved: () => void;
}

const DishEditorModal: React.FC<DishEditorModalProps> = ({
  initial,
  categories,
  lang,
  token,
  uploadMediaFile,
  onClose,
  onSaved,
}) => {
  const [categoryId, setCategoryId] = useState(initial.category_id || categories[0]?.id || 1);
  const [nameAr, setNameAr] = useState(initial.name_ar || '');
  const [nameFr, setNameFr] = useState(initial.name_fr || '');
  const [descAr, setDescAr] = useState(initial.description_ar || '');
  const [descFr, setDescFr] = useState(initial.description_fr || '');
  const [priceStr, setPriceStr] = useState(((initial.price_cents || 0) / 100).toFixed(2));
  const [mediaUrl, setMediaUrl] = useState<string | null>(initial.media_url ?? null);
  const [mediaType, setMediaType] = useState<'image' | 'video'>(initial.media_type || 'image');
  const [isAvailable, setIsAvailable] = useState(initial.is_available !== 0);
  const [ingredients, setIngredients] = useState<{ name_ar: string; name_fr: string }[]>(
    (initial.ingredients || []).map((i) => ({ name_ar: i.name_ar, name_fr: i.name_fr }))
  );
  const [addons, setAddons] = useState<
    { name_ar: string; name_fr: string; priceStr: string; max_qty: number }[]
  >(
    (initial.addons || []).map((a) => ({
      name_ar: a.name_ar,
      name_fr: a.name_fr,
      priceStr: (a.price_cents / 100).toFixed(2),
      max_qty: a.max_qty,
    }))
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        category_id: categoryId,
        name_ar: nameAr.trim(),
        name_fr: nameFr.trim(),
        description_ar: descAr.trim(),
        description_fr: descFr.trim(),
        price_cents: Math.max(0, Math.round(Number(priceStr) * 100)),
        media_url: mediaUrl,
        media_type: mediaType,
        is_available: isAvailable ? 1 : 0,
        ingredients: ingredients.filter((i) => i.name_ar.trim() && i.name_fr.trim()),
        addons: addons
          .filter((a) => a.name_ar.trim() && a.name_fr.trim())
          .map((a) => ({
            name_ar: a.name_ar.trim(),
            name_fr: a.name_fr.trim(),
            price_cents: Math.max(0, Math.round(Number(a.priceStr) * 100)),
            max_qty: a.max_qty,
          })),
      };

      const url = initial.id ? `/api/admin/menu-items/${initial.id}` : '/api/admin/menu-items';
      const method = initial.id ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        onSaved();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[92dvh] bg-[#120E0C] border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <h3 className="text-base font-bold">
            {initial.id
              ? lang === 'ar'
                ? 'تعديل المنتج'
                : 'Modifier le plat'
              : lang === 'ar'
                ? 'إضافة منتج جديد'
                : 'Nouveau plat'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#1A1412] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Media Upload */}
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-28 h-24 rounded-2xl overflow-hidden bg-[#1A1412] border border-white/10 shrink-0">
              {mediaUrl ? (
                mediaType === 'video' ? (
                  <video src={mediaUrl} className="w-full h-full object-cover" muted />
                ) : (
                  <img src={mediaUrl} alt="" className="w-full h-full object-cover" />
                )
              ) : (
                <DishEmptyFrame title={nameAr || nameFr} lang={lang} />
              )}
            </div>
            <div className="space-y-2">
              <label className="min-h-[42px] px-4 rounded-xl bg-[#1A1412] border border-white/15 text-xs font-bold inline-flex items-center gap-2 cursor-pointer hover:border-[#E84A27]">
                <ImagePlus className="w-4 h-4 text-[#F59E0B]" />
                <span>{lang === 'ar' ? 'رفع صورة أو فيديو قصير' : 'Importer photo / vidéo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const up = await uploadMediaFile(file);
                    if (up) {
                      setMediaUrl(up.url);
                      setMediaType(up.mediaType);
                    }
                  }}
                />
              </label>
              {mediaUrl && (
                <button
                  type="button"
                  onClick={() => setMediaUrl(null)}
                  className="block text-xs text-[#FCA5A5] hover:underline"
                >
                  {lang === 'ar' ? 'إزالة الوسائط' : 'Retirer le média'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#B8A99A] mb-1">الصنف</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl bg-[#1A1412] border border-white/10 px-3 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_ar} / {c.name_fr}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#B8A99A] mb-1">السعر (مثال: 11.50)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={priceStr}
                onChange={(e) => setPriceStr(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#1A1412] border border-white/10 px-3 text-sm font-mono-num"
              />
            </div>
            <input
              type="text"
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder="اسم الطبق بالعربية"
              className="min-h-[44px] rounded-xl bg-[#1A1412] border border-white/10 px-3 text-sm"
            />
            <input
              type="text"
              required
              value={nameFr}
              onChange={(e) => setNameFr(e.target.value)}
              placeholder="Nom du plat (FR)"
              className="min-h-[44px] rounded-xl bg-[#1A1412] border border-white/10 px-3 text-sm"
            />
            <textarea
              rows={2}
              value={descAr}
              onChange={(e) => setDescAr(e.target.value)}
              placeholder="الوصف بالعربية"
              className="rounded-xl bg-[#1A1412] border border-white/10 p-3 text-sm"
            />
            <textarea
              rows={2}
              value={descFr}
              onChange={(e) => setDescFr(e.target.value)}
              placeholder="Description (FR)"
              className="rounded-xl bg-[#1A1412] border border-white/10 p-3 text-sm"
            />
          </div>

          {/* Removable Ingredients */}
          <div className="space-y-2 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#F7F2EC]">
                {lang === 'ar' ? 'المكونات القابلة للحذف' : 'Ingrédients retirables'}
              </span>
              <button
                type="button"
                onClick={() => setIngredients([...ingredients, { name_ar: '', name_fr: '' }])}
                className="text-xs text-[#F59E0B] font-bold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إضافة مكون' : 'Ajouter'}</span>
              </button>
            </div>
            {ingredients.map((ing, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={ing.name_ar}
                  onChange={(e) => {
                    const copy = [...ingredients];
                    copy[idx].name_ar = e.target.value;
                    setIngredients(copy);
                  }}
                  placeholder="عربي"
                  className="flex-1 min-h-[40px] rounded-xl bg-[#1A1412] border border-white/10 px-3 text-xs"
                />
                <input
                  type="text"
                  value={ing.name_fr}
                  onChange={(e) => {
                    const copy = [...ingredients];
                    copy[idx].name_fr = e.target.value;
                    setIngredients(copy);
                  }}
                  placeholder="Français"
                  className="flex-1 min-h-[40px] rounded-xl bg-[#1A1412] border border-white/10 px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setIngredients(ingredients.filter((_, i) => i !== idx))}
                  className="min-w-[36px] min-h-[36px] text-[#EF4444]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Addons */}
          <div className="space-y-2 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#F7F2EC]">
                {lang === 'ar' ? 'الإضافات بأسعارها' : 'Suppléments payants'}
              </span>
              <button
                type="button"
                onClick={() =>
                  setAddons([...addons, { name_ar: '', name_fr: '', priceStr: '1.50', max_qty: 3 }])
                }
                className="text-xs text-[#F59E0B] font-bold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إضافة خيار' : 'Ajouter'}</span>
              </button>
            </div>
            {addons.map((ad, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={ad.name_ar}
                  onChange={(e) => {
                    const copy = [...addons];
                    copy[idx].name_ar = e.target.value;
                    setAddons(copy);
                  }}
                  placeholder="عربي"
                  className="col-span-4 min-h-[40px] rounded-xl bg-[#1A1412] border border-white/10 px-2.5 text-xs"
                />
                <input
                  type="text"
                  value={ad.name_fr}
                  onChange={(e) => {
                    const copy = [...addons];
                    copy[idx].name_fr = e.target.value;
                    setAddons(copy);
                  }}
                  placeholder="Français"
                  className="col-span-4 min-h-[40px] rounded-xl bg-[#1A1412] border border-white/10 px-2.5 text-xs"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={ad.priceStr}
                  onChange={(e) => {
                    const copy = [...addons];
                    copy[idx].priceStr = e.target.value;
                    setAddons(copy);
                  }}
                  placeholder="السعر"
                  className="col-span-3 min-h-[40px] rounded-xl bg-[#1A1412] border border-white/10 px-2 text-xs font-mono-num"
                />
                <button
                  type="button"
                  onClick={() => setAddons(addons.filter((_, i) => i !== idx))}
                  className="col-span-1 min-h-[36px] text-[#EF4444] flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2.5 text-sm pt-2">
            <input
              type="checkbox"
              checked={isAvailable}
              onChange={(e) => setIsAvailable(e.target.checked)}
              className="w-4 h-4 accent-[#E84A27]"
            />
            <span>{lang === 'ar' ? 'المنتج متوفر حالياً' : 'Plat disponible'}</span>
          </label>
        </div>

        <div className="border-t border-white/10 p-4 flex items-center justify-end gap-3 bg-[#15100E]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl bg-[#1A1412] text-sm font-semibold"
          >
            {lang === 'ar' ? 'إلغاء' : 'Annuler'}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-sm"
          >
            {saving
              ? lang === 'ar'
                ? 'جاري الحفظ...'
                : 'Enregistrement...'
              : lang === 'ar'
                ? 'حفظ'
                : 'Enregistrer'}
          </button>
        </div>
      </form>
    </div>
  );
};
