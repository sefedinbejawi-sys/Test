import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Facebook,
  Grid2X2,
  Instagram,
  Layers,
  MessageCircle,
  Minus,
  Plus,
  ReceiptText,
  ShoppingBag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  CartItem,
  Category,
  Lang,
  MenuItem,
  OrderRecord,
  SiteSettings,
  TableSessionInfo,
} from '../types';
import { formatMoney, pickText, T } from '../i18n';
import { BrandMark } from './BrandMark';
import { DishEmptyFrame } from './DishEmptyFrame';
import { ProductDetailSheet } from './ProductDetailSheet';
import { OrderTrackingView } from './OrderTrackingView';

interface CustomerFlowProps {
  lang: Lang;
  onToggleLang: () => void;
  onOpenStaff: () => void;
}

export const CustomerFlow: React.FC<CustomerFlowProps> = ({
  lang,
  onToggleLang,
  onOpenStaff,
}) => {
  const [stage, setStage] = useState<'welcome' | 'menu' | 'tracking'>('welcome');
  const [viewMode, setViewMode] = useState<'reels' | 'grid'>('reels');
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<number | 'all'>('all');

  const [tableSession, setTableSession] = useState<TableSessionInfo | null>(null);
  const [tableToken, setTableToken] = useState<string>('');
  const [tableError, setTableError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [generalNote, setGeneralNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [clientRequestId, setClientRequestId] = useState<string>(() => crypto.randomUUID());

  const [activeOrder, setActiveOrder] = useState<{ order: OrderRecord; accessToken: string } | null>(null);
  const reelsContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tId = params.get('table');
    const tToken = params.get('t');

    const loadAll = async () => {
      try {
        const [setRes, menuRes] = await Promise.all([
          fetch('/api/public/settings'),
          fetch('/api/public/menu'),
        ]);
        if (setRes.ok) {
          const sJson = await setRes.json();
          setSettings(sJson.settings);
        }
        if (menuRes.ok) {
          const mJson = await menuRes.json();
          setCategories(mJson.categories || []);
          setItems(mJson.items || []);
        }

        if (tId && tToken) {
          const sessRes = await fetch(
            `/api/public/table-session?tableId=${encodeURIComponent(tId)}&token=${encodeURIComponent(tToken)}`
          );
          const sessJson = await sessRes.json();
          if (sessRes.ok && sessJson.valid) {
            setTableSession(sessJson.table);
            setTableToken(tToken);
            setTableError(null);

            // Restore last order receipt for this table if stored locally on this device
            try {
              const savedRaw = localStorage.getItem(`mf39_last_order_${sessJson.table.id}`);
              if (savedRaw) {
                const saved = JSON.parse(savedRaw) as { orderCode: string; accessToken: string };
                if (saved.orderCode && saved.accessToken) {
                  const ordRes = await fetch(
                    `/api/orders/${encodeURIComponent(saved.orderCode)}?token=${encodeURIComponent(saved.accessToken)}`
                  );
                  if (ordRes.ok) {
                    const ordJson = await ordRes.json();
                    if (ordJson.order && ordJson.order.status !== 'served' && ordJson.order.status !== 'cancelled') {
                      setActiveOrder({ order: ordJson.order, accessToken: saved.accessToken });
                    }
                  }
                }
              }
            } catch {
              // ignore storage errors
            }
          } else {
            setTableError(sessJson.error || 'رابط الطاولة غير صالح');
          }
        }
      } finally {
        setLoading(false);
      }
    };

    loadAll();
  }, []);

  const filteredItems = useMemo(() => {
    if (selectedCatId === 'all') return items;
    return items.filter((it) => it.category_id === selectedCatId);
  }, [items, selectedCatId]);

  const categoryMap = useMemo(() => {
    const map = new Map<number, Category>();
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const currency = settings?.currency || '€';

  const cartCount = useMemo(() => cart.reduce((acc, c) => acc + c.quantity, 0), [cart]);
  const cartTotalPreviewCents = useMemo(() => {
    return cart.reduce((sum, c) => {
      const addonsPerUnit = c.selectedAddons.reduce((a, ad) => a + ad.price_cents * ad.quantity, 0);
      return sum + (c.item.price_cents + addonsPerUnit) * c.quantity;
    }, 0);
  }, [cart]);

  const handleAddToCart = (newLine: CartItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((p) => p.cartKey === newLine.cartKey);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: Math.min(20, copy[idx].quantity + newLine.quantity) };
        return copy;
      }
      return [...prev, newLine];
    });
  };

  const updateCartQty = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.cartKey === cartKey ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const handleConfirmOrder = async () => {
    if (!tableSession || !tableToken || cart.length === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const payload = {
        tableId: tableSession.id,
        tableToken,
        clientRequestId,
        customerNote: generalNote.trim(),
        items: cart.map((c) => ({
          itemId: c.item.id,
          quantity: c.quantity,
          removedIngredientIds: c.removedIngredientIds,
          selectedAddons: c.selectedAddons.map((a) => ({
            addonId: a.addonId,
            quantity: a.quantity,
          })),
          note: c.note,
        })),
      };

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok) {
        setSubmitError(json.error || 'تعذر إرسال الطلب.');
        return;
      }

      try {
        localStorage.setItem(
          `mf39_last_order_${tableSession.id}`,
          JSON.stringify({ orderCode: json.order.order_code, accessToken: json.accessToken })
        );
      } catch {
        // ignore
      }

      setCart([]);
      setGeneralNote('');
      setCartOpen(false);
      setClientRequestId(crypto.randomUUID());
      setActiveOrder({ order: json.order, accessToken: json.accessToken });
      setStage('tracking');
    } catch {
      setSubmitError(
        lang === 'ar' ? 'حدث خطأ في الاتصال بالخادم.' : 'Erreur de connexion au serveur.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0908] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-2 border-[#E84A27] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (stage === 'tracking' && activeOrder) {
    return (
      <OrderTrackingView
        initialOrder={activeOrder.order}
        accessToken={activeOrder.accessToken}
        currency={currency}
        lang={lang}
        onOrderMore={() => setStage('menu')}
      />
    );
  }

  // ==================== 1. WELCOME SCREEN ====================
  if (stage === 'welcome') {
    const restName = settings?.restaurant_name || 'Mexicain Food 39';
    const welcomeTitle = settings
      ? pickText(lang, settings.welcome_title_ar, settings.welcome_title_fr)
      : restName;
    const welcomeSub = settings
      ? pickText(lang, settings.welcome_subtitle_ar, settings.welcome_subtitle_fr)
      : '';

    const socialLinks = [
      { url: settings?.instagram_url, label: 'Instagram', Icon: Instagram },
      { url: settings?.facebook_url, label: 'Facebook', Icon: Facebook },
      { url: settings?.whatsapp_url, label: 'WhatsApp', Icon: MessageCircle },
    ].filter((s) => Boolean(s.url));

    return (
      <div className="relative min-h-[100dvh] bg-[#0B0908] text-[#F7F2EC] flex flex-col justify-between overflow-hidden">
        {/* Warm Mexican ember backdrop */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 18%, rgba(232,74,39,0.22), transparent 52%), radial-gradient(circle at 80% 85%, rgba(245,158,11,0.12), transparent 45%)',
          }}
        />

        {/* Top Utility Row */}
        <header className="relative z-10 flex items-center justify-between gap-4 px-5 py-4 max-w-5xl w-full mx-auto">
          <button
            type="button"
            onClick={onOpenStaff}
            className="min-h-[44px] px-3.5 rounded-xl bg-[#1A1412]/80 border border-white/10 text-xs font-medium text-[#B8A99A] hover:text-[#F7F2EC] flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <UserCheck className="w-4 h-4 text-[#F59E0B]" />
            <span>{T[lang].staffPortal}</span>
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[44px] px-4 rounded-xl bg-[#1A1412]/80 border border-white/10 text-xs font-bold text-[#F7F2EC] hover:border-[#E84A27]/60 transition-colors whitespace-nowrap"
          >
            {lang === 'ar' ? 'FR' : 'عربي'}
          </button>
        </header>

        {/* Center Hero */}
        <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-8 text-center max-w-xl mx-auto w-full">
          <BrandMark logoUrl={settings?.logo_url} name={restName} size="lg" />

          <p className="mt-5 text-xs font-semibold tracking-wider text-[#F59E0B]">
            {restName}
          </p>

          {/* Table Number Focus */}
          {tableSession ? (
            <div className="mt-4 inline-flex items-baseline gap-2.5 px-5 py-2.5 rounded-2xl bg-[#1A1412] border border-[#E84A27]/40">
              <span className="text-sm text-[#B8A99A]">{T[lang].tableLabel}</span>
              <span className="text-2xl font-extrabold font-mono-num text-[#F59E0B]">
                {tableSession.table_number}
              </span>
            </div>
          ) : (
            <div className="mt-4 rounded-2xl bg-[#1A1412] border border-[#F59E0B]/30 px-4 py-3 text-xs text-[#F59E0B] max-w-sm">
              {tableError || T[lang].scanRequiredBanner}
            </div>
          )}

          <h1
            className="mt-6 text-3xl sm:text-4xl font-extrabold leading-tight text-[#F7F2EC]"
            style={{ textWrap: 'balance' }}
          >
            {welcomeTitle}
          </h1>

          {welcomeSub && (
            <p className="mt-3 text-sm sm:text-base text-[#B8A99A] leading-relaxed max-w-md">
              {welcomeSub}
            </p>
          )}

          <div className="mt-8 w-full max-w-xs space-y-3">
            <button
              type="button"
              onClick={() => setStage('menu')}
              className="w-full min-h-[52px] px-6 rounded-2xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-base shadow-lg shadow-[#E84A27]/25 flex items-center justify-center gap-3 transition-transform active:scale-[0.98]"
            >
              <span>{T[lang].discoverMenu}</span>
              {lang === 'ar' ? <ArrowLeft className="w-5 h-5" /> : <ArrowRight className="w-5 h-5" />}
            </button>

            {activeOrder && (
              <button
                type="button"
                onClick={() => setStage('tracking')}
                className="w-full min-h-[46px] px-5 rounded-2xl bg-[#1A1412] border border-white/15 hover:border-[#F59E0B]/50 text-sm font-semibold text-[#F7F2EC] flex items-center justify-center gap-2 transition-colors"
              >
                <ReceiptText className="w-4 h-4 text-[#F59E0B]" />
                <span>
                  {T[lang].myOrders} ({activeOrder.order.order_code})
                </span>
              </button>
            )}
          </div>
        </main>

        {/* Footer with Social Links */}
        <footer className="relative z-10 px-6 py-5 text-center space-y-3">
          {socialLinks.length > 0 && (
            <div className="flex items-center justify-center gap-3">
              {socialLinks.map(({ url, label, Icon }) => (
                <a
                  key={label}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#1A1412] border border-white/10 text-[#B8A99A] hover:text-[#F7F2EC] hover:border-[#E84A27]/50 flex items-center justify-center transition-colors"
                >
                  <Icon className="w-5 h-5" />
                </a>
              ))}
              {settings?.tiktok_url && (
                <a
                  href={settings.tiktok_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="TikTok"
                  className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-[#1A1412] border border-white/10 text-xs font-bold text-[#B8A99A] hover:text-[#F7F2EC] hover:border-[#E84A27]/50 flex items-center justify-center transition-colors"
                >
                  TikTok
                </a>
              )}
            </div>
          )}
          <p className="text-xs text-[#B8A99A]/80">{T[lang].dineInOnly}</p>
        </footer>
      </div>
    );
  }

  // ==================== 2. REELS & GRID MENU ====================
  return (
    <div className="min-h-[100dvh] bg-[#0B0908] text-[#F7F2EC] flex flex-col">
      {/* Compact Sticky Top Navigation (52px) */}
      <header className="sticky top-0 z-30 h-14 bg-[#0B0908]/90 backdrop-blur-md border-b border-white/10 px-3 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setStage('welcome')}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#1A1412] border border-white/10 flex items-center justify-center text-[#F7F2EC] shrink-0"
            aria-label="Welcome"
          >
            {lang === 'ar' ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
          </button>
          <div className="min-w-0">
            <p className="text-sm font-bold truncate">{settings?.restaurant_name || 'Mexicain Food 39'}</p>
            <p className="text-[11px] text-[#F59E0B] font-mono-num truncate">
              {tableSession
                ? `${T[lang].tableLabel} ${tableSession.table_number}`
                : lang === 'ar'
                  ? 'وضع التصفح'
                  : 'Mode aperçu'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Reels / Grid switcher */}
          <div className="flex items-center bg-[#1A1412] border border-white/10 rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('reels')}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'reels' ? 'bg-[#E84A27] text-white' : 'text-[#B8A99A]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{T[lang].reelsView}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                viewMode === 'grid' ? 'bg-[#E84A27] text-white' : 'text-[#B8A99A]'
              }`}
            >
              <Grid2X2 className="w-3.5 h-3.5" />
              <span>{T[lang].gridView}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleLang}
            className="min-h-[38px] px-2.5 rounded-xl bg-[#1A1412] border border-white/10 text-xs font-bold text-[#F7F2EC]"
          >
            {lang === 'ar' ? 'FR' : 'عربي'}
          </button>

          {activeOrder && (
            <button
              type="button"
              onClick={() => setStage('tracking')}
              aria-label={T[lang].myOrders}
              className="min-h-[38px] px-2.5 rounded-xl bg-[#1A1412] border border-[#F59E0B]/40 text-[#F59E0B] flex items-center gap-1 text-xs font-bold"
            >
              <ReceiptText className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="relative min-h-[38px] px-3 rounded-xl bg-[#E84A27] text-white flex items-center gap-1.5 text-xs font-bold whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="font-mono-num">{cartCount}</span>
          </button>
        </div>
      </header>

      {/* Horizontal Categories Strip */}
      <div className="sticky top-14 z-20 bg-[#0B0908]/95 border-b border-white/10 px-3 sm:px-6 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => {
            setSelectedCatId('all');
            reelsContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className={`min-h-[36px] px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
            selectedCatId === 'all'
              ? 'bg-[#F59E0B] text-[#0B0908]'
              : 'bg-[#1A1412] text-[#B8A99A] border border-white/10 hover:text-[#F7F2EC]'
          }`}
        >
          {T[lang].allCategories}
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setSelectedCatId(cat.id);
              reelsContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`min-h-[36px] px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
              selectedCatId === cat.id
                ? 'bg-[#F59E0B] text-[#0B0908]'
                : 'bg-[#1A1412] text-[#B8A99A] border border-white/10 hover:text-[#F7F2EC]'
            }`}
          >
            {pickText(lang, cat.name_ar, cat.name_fr)}
          </button>
        ))}
      </div>

      {/* Warning if opened without valid Table QR */}
      {!tableSession && (
        <div className="bg-[#F59E0B]/10 border-b border-[#F59E0B]/25 px-4 py-2 text-center text-xs text-[#F59E0B]">
          {tableError || T[lang].scanRequiredBanner}
        </div>
      )}

      {/* REELS MODE */}
      {viewMode === 'reels' ? (
        <div
          ref={reelsContainerRef}
          className="reels-snap flex-1 h-[calc(100dvh-108px)] overflow-y-auto no-scrollbar"
        >
          {filteredItems.length === 0 ? (
            <div className="h-full flex items-center justify-center p-8 text-[#B8A99A] text-sm">
              {lang === 'ar' ? 'لا توجد أطباق في هذا الصنف حالياً.' : 'Aucun plat dans cette catégorie.'}
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const cat = categoryMap.get(item.category_id);
              const dishName = pickText(lang, item.name_ar, item.name_fr);
              const dishDesc = pickText(lang, item.description_ar, item.description_fr);
              return (
                <section
                  key={item.id}
                  className="reel-slide relative w-full h-[calc(100dvh-108px)] overflow-hidden bg-[#120E0C]"
                >
                  {/* Full-screen Media or Empty Dish Frame */}
                  {item.media_url ? (
                    item.media_type === 'video' ? (
                      <video
                        src={item.media_url}
                        className="w-full h-full object-cover"
                        autoPlay
                        loop
                        muted
                        playsInline
                      />
                    ) : (
                      <img
                        src={item.media_url}
                        alt={dishName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )
                  ) : (
                    <DishEmptyFrame title={dishName} lang={lang} variant="reel" />
                  )}

                  {/* Measured contrast scrim */}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0908] via-[#0B0908]/45 to-black/25" />

                  {/* Slide Counter */}
                  <div className="absolute top-4 end-4 text-xs font-mono-num text-[#F7F2EC]/80 bg-black/45 backdrop-blur-sm px-3 py-1 rounded-lg border border-white/10">
                    {String(idx + 1).padStart(2, '0')} / {String(filteredItems.length).padStart(2, '0')}
                  </div>

                  {/* Bottom Dish Info + Primary CTA */}
                  <div className="absolute bottom-0 inset-x-0 p-5 sm:p-8 max-w-2xl mx-auto space-y-4">
                    <div className="space-y-1.5">
                      {cat && (
                        <p className="text-xs font-semibold text-[#F59E0B]">
                          {pickText(lang, cat.name_ar, cat.name_fr)}
                        </p>
                      )}
                      <div className="flex items-end justify-between gap-4">
                        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#F7F2EC] leading-tight">
                          {dishName}
                        </h2>
                        <span className="text-xl sm:text-2xl font-extrabold font-mono-num text-[#F59E0B] shrink-0">
                          {formatMoney(item.price_cents, currency)}
                        </span>
                      </div>
                      {dishDesc && (
                        <p className="text-sm text-[#B8A99A] line-clamp-2 max-w-lg">{dishDesc}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedItem(item)}
                        className="flex-1 min-h-[50px] px-6 rounded-2xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-base shadow-lg shadow-black/40 flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                      >
                        <span>{T[lang].customizeAndOrder}</span>
                      </button>
                    </div>

                    {idx === 0 && filteredItems.length > 1 && (
                      <div className="flex items-center justify-center pt-1 text-[11px] text-[#B8A99A]/70 gap-1">
                        <ChevronDown className="w-3.5 h-3.5 animate-bounce" />
                        <span>{lang === 'ar' ? 'مرّر للأسفل للمزيد' : 'Faites défiler'}</span>
                      </div>
                    )}
                  </div>
                </section>
              );
            })
          )}
        </div>
      ) : (
        /* QUICK GRID MODE */
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 pb-24">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6">
            {filteredItems.map((item) => {
              const cat = categoryMap.get(item.category_id);
              const dishName = pickText(lang, item.name_ar, item.name_fr);
              return (
                <article
                  key={item.id}
                  onClick={() => setSelectedItem(item)}
                  className="cursor-pointer group rounded-2xl bg-[#1A1412] border border-white/10 overflow-hidden flex flex-col hover:border-[#E84A27]/50 transition-colors"
                >
                  <div className="aspect-[4/3] w-full bg-[#15100E] overflow-hidden relative">
                    {item.media_url ? (
                      item.media_type === 'video' ? (
                        <video
                          src={item.media_url}
                          className="w-full h-full object-cover"
                          muted
                          playsInline
                        />
                      ) : (
                        <img
                          src={item.media_url}
                          alt={dishName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      )
                    ) : (
                      <DishEmptyFrame title={dishName} lang={lang} variant="card" />
                    )}
                  </div>
                  <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      {cat && (
                        <p className="text-[11px] text-[#B8A99A] mb-1 truncate">
                          {pickText(lang, cat.name_ar, cat.name_fr)}
                        </p>
                      )}
                      <h3 className="text-sm sm:text-base font-bold text-[#F7F2EC] line-clamp-2 leading-snug">
                        {dishName}
                      </h3>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-sm sm:text-base font-extrabold font-mono-num text-[#F59E0B]">
                        {formatMoney(item.price_cents, currency)}
                      </span>
                      <span className="min-w-[36px] min-h-[36px] rounded-xl bg-[#E84A27]/15 border border-[#E84A27]/40 text-[#E84A27] flex items-center justify-center">
                        <Plus className="w-4 h-4" />
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </main>
      )}

      {/* Product Customization Sheet */}
      {selectedItem && (
        <ProductDetailSheet
          item={selectedItem}
          currency={currency}
          lang={lang}
          canOrder={Boolean(tableSession)}
          onClose={() => setSelectedItem(null)}
          onAddToCart={handleAddToCart}
        />
      )}

      {/* Cart Drawer */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center"
          onClick={() => setCartOpen(false)}
        >
          <div
            className="w-full md:max-w-lg max-h-[90dvh] bg-[#120E0C] border-t md:border border-white/10 rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div>
                <h2 className="text-lg font-bold">{T[lang].cartTitle}</h2>
                {tableSession && (
                  <p className="text-xs text-[#F59E0B] font-mono-num">
                    {T[lang].tableLabel} {tableSession.table_number}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-[#1A1412] border border-white/10 flex items-center justify-center text-[#F7F2EC]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {cart.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#B8A99A]">{T[lang].emptyCart}</div>
              ) : (
                <>
                  {cart.map((c) => {
                    const addonsUnit = c.selectedAddons.reduce(
                      (s, a) => s + a.price_cents * a.quantity,
                      0
                    );
                    const lineTotal = (c.item.price_cents + addonsUnit) * c.quantity;
                    return (
                      <div
                        key={c.cartKey}
                        className="rounded-2xl bg-[#1A1412] border border-white/10 p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="font-bold text-sm text-[#F7F2EC]">
                            {pickText(lang, c.item.name_ar, c.item.name_fr)}
                          </h3>
                          <span className="font-mono-num text-sm font-bold text-[#F59E0B] shrink-0">
                            {formatMoney(lineTotal, currency)}
                          </span>
                        </div>

                        {c.removedIngredientIds.length > 0 && (
                          <p className="text-xs text-[#FCA5A5]">
                            {T[lang].removedPrefix}{' '}
                            {(lang === 'ar'
                              ? c.removedIngredientNamesAr
                              : c.removedIngredientNamesFr
                            ).join(' · ')}
                          </p>
                        )}
                        {c.selectedAddons.length > 0 && (
                          <p className="text-xs text-[#B8A99A]">
                            +{' '}
                            {c.selectedAddons
                              .map((a) => `${a.quantity}× ${pickText(lang, a.name_ar, a.name_fr)}`)
                              .join(' · ')}
                          </p>
                        )}
                        {c.note && (
                          <p className="text-xs text-[#F59E0B]/90">
                            {lang === 'ar' ? `ملاحظة: ${c.note}` : `Note : ${c.note}`}
                          </p>
                        )}

                        <div className="flex items-center justify-between pt-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updateCartQty(c.cartKey, -1)}
                              className="min-w-[36px] min-h-[36px] rounded-lg bg-[#241B18] border border-white/10 flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-6 text-center text-sm font-bold font-mono-num">
                              {c.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(c.cartKey, 1)}
                              className="min-w-[36px] min-h-[36px] rounded-lg bg-[#241B18] border border-white/10 flex items-center justify-center"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => updateCartQty(c.cartKey, -c.quantity)}
                            className="min-w-[36px] min-h-[36px] rounded-lg text-[#EF4444] hover:bg-[#EF4444]/10 flex items-center justify-center"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <div className="pt-2">
                    <label className="block text-xs font-semibold text-[#B8A99A] mb-1.5">
                      {T[lang].generalNote}
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={generalNote}
                      onChange={(e) => setGeneralNote(e.target.value)}
                      placeholder={T[lang].notePlaceholder}
                      className="w-full min-h-[44px] rounded-xl bg-[#1A1412] border border-white/10 px-3.5 text-sm text-[#F7F2EC] focus:outline-none focus:border-[#E84A27]"
                    />
                  </div>
                </>
              )}

              {submitError && (
                <div className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/40 px-4 py-3 text-xs text-[#FCA5A5]">
                  {submitError}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-white/10 bg-[#15100E] p-5 space-y-3">
                <div className="flex items-center justify-between text-base font-bold">
                  <span>{T[lang].total}</span>
                  <span className="font-mono-num text-lg text-[#F59E0B]">
                    {formatMoney(cartTotalPreviewCents, currency)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={!tableSession || submitting}
                  onClick={handleConfirmOrder}
                  className="w-full min-h-[50px] rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] disabled:bg-[#2A211D] disabled:text-[#B8A99A] text-white font-bold text-base transition-colors"
                >
                  {submitting
                    ? T[lang].sendingOrder
                    : tableSession
                      ? T[lang].confirmOrder
                      : lang === 'ar'
                        ? 'امسح QR الطاولة لإرسال الطلب'
                        : 'Scannez le QR table pour commander'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
