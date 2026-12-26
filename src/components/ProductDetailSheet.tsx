import React, { useMemo, useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import type { CartAddonSelection, CartItem, Lang, MenuItem } from '../types';
import { formatMoney, pickText, T } from '../i18n';
import { DishEmptyFrame } from './DishEmptyFrame';

interface ProductDetailSheetProps {
  item: MenuItem;
  currency: string;
  lang: Lang;
  canOrder: boolean;
  onClose: () => void;
  onAddToCart: (cartItem: CartItem) => void;
}

export const ProductDetailSheet: React.FC<ProductDetailSheetProps> = ({
  item,
  currency,
  lang,
  canOrder,
  onClose,
  onAddToCart,
}) => {
  const [removedIds, setRemovedIds] = useState<number[]>([]);
  const [addonQty, setAddonQty] = useState<Record<number, number>>({});
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');

  const itemName = pickText(lang, item.name_ar, item.name_fr);
  const itemDesc = pickText(lang, item.description_ar, item.description_fr);

  const toggleIngredient = (id: number) => {
    setRemovedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const adjustAddon = (addonId: number, maxQty: number, delta: number) => {
    setAddonQty((prev) => {
      const cur = prev[addonId] || 0;
      const next = Math.max(0, Math.min(maxQty, cur + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[addonId];
        return copy;
      }
      return { ...prev, [addonId]: next };
    });
  };

  const unitTotalCents = useMemo(() => {
    let sum = item.price_cents;
    for (const addon of item.addons) {
      const qty = addonQty[addon.id] || 0;
      sum += addon.price_cents * qty;
    }
    return sum;
  }, [item, addonQty]);

  const finalPriceCents = unitTotalCents * quantity;

  const handleSubmit = () => {
    if (!canOrder || item.is_available !== 1) return;

    const selectedAddons: CartAddonSelection[] = item.addons
      .filter((a) => (addonQty[a.id] || 0) > 0)
      .map((a) => ({
        addonId: a.id,
        name_ar: a.name_ar,
        name_fr: a.name_fr,
        price_cents: a.price_cents,
        quantity: addonQty[a.id],
      }));

    const removedObjs = item.ingredients.filter((ing) => removedIds.includes(ing.id));
    const cartKey = JSON.stringify({
      id: item.id,
      r: [...removedIds].sort((a, b) => a - b),
      a: selectedAddons.map((x) => [x.addonId, x.quantity]).sort((x, y) => x[0] - y[0]),
      n: note.trim(),
    });

    onAddToCart({
      cartKey,
      item,
      quantity,
      removedIngredientIds: [...removedIds],
      removedIngredientNamesAr: removedObjs.map((i) => i.name_ar),
      removedIngredientNamesFr: removedObjs.map((i) => i.name_fr),
      selectedAddons,
      note: note.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-2xl max-h-[92dvh] bg-[#120E0C] border-t md:border border-white/10 rounded-t-3xl md:rounded-3xl overflow-hidden flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Media Area */}
        <div className="relative h-56 sm:h-64 w-full shrink-0 bg-[#1A1412]">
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
                alt={itemName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            )
          ) : (
            <DishEmptyFrame title={itemName} lang={lang} variant="detail" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#120E0C] via-transparent to-black/40" />

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 end-4 min-w-[44px] min-h-[44px] rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[#F7F2EC] flex items-center justify-center hover:bg-black/80 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 pb-6 space-y-6">
          <div className="flex items-start justify-between gap-4 pt-1">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#F7F2EC] leading-snug">
                {itemName}
              </h2>
              {itemDesc && (
                <p className="mt-1.5 text-sm text-[#B8A99A] leading-relaxed">{itemDesc}</p>
              )}
            </div>
            <div className="text-lg font-bold text-[#F59E0B] font-mono-num shrink-0">
              {formatMoney(item.price_cents, currency)}
            </div>
          </div>

          {/* Removable Ingredients */}
          {item.ingredients.length > 0 && (
            <section className="space-y-3 border-t border-white/10 pt-5">
              <h3 className="text-sm font-semibold text-[#F7F2EC]">
                {T[lang].removableIngredients}
              </h3>
              <div className="flex flex-wrap gap-2">
                {item.ingredients.map((ing) => {
                  const isRemoved = removedIds.includes(ing.id);
                  const ingName = pickText(lang, ing.name_ar, ing.name_fr);
                  return (
                    <button
                      key={ing.id}
                      type="button"
                      onClick={() => toggleIngredient(ing.id)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors flex items-center gap-2 ${
                        isRemoved
                          ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#FCA5A5] line-through'
                          : 'bg-[#1A1412] border-white/10 text-[#F7F2EC] hover:border-white/25'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center border ${
                          isRemoved
                            ? 'border-[#EF4444] bg-[#EF4444]/20'
                            : 'border-[#22C55E] bg-[#22C55E]/20 text-[#22C55E]'
                        }`}
                      >
                        {!isRemoved && <Check className="w-3 h-3" />}
                      </span>
                      <span>{ingName}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Paid Addons with Prices & Quantities */}
          {item.addons.length > 0 && (
            <section className="space-y-3 border-t border-white/10 pt-5">
              <h3 className="text-sm font-semibold text-[#F7F2EC]">{T[lang].addonsTitle}</h3>
              <div className="divide-y divide-white/10 rounded-2xl bg-[#1A1412] border border-white/10 overflow-hidden">
                {item.addons.map((addon) => {
                  const qty = addonQty[addon.id] || 0;
                  return (
                    <div
                      key={addon.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#F7F2EC] truncate">
                          {pickText(lang, addon.name_ar, addon.name_fr)}
                        </p>
                        <p className="text-xs text-[#F59E0B] font-mono-num">
                          +{formatMoney(addon.price_cents, currency)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => adjustAddon(addon.id, addon.max_qty, -1)}
                          disabled={qty === 0}
                          aria-label="Decrease addon"
                          className="min-w-[40px] min-h-[40px] rounded-xl bg-[#241B18] border border-white/10 text-[#F7F2EC] flex items-center justify-center disabled:opacity-30 hover:bg-[#2F231F] transition-colors"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-6 text-center text-sm font-bold font-mono-num">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustAddon(addon.id, addon.max_qty, 1)}
                          disabled={qty >= addon.max_qty}
                          aria-label="Increase addon"
                          className="min-w-[40px] min-h-[40px] rounded-xl bg-[#E84A27]/20 border border-[#E84A27]/40 text-[#F7F2EC] flex items-center justify-center disabled:opacity-30 hover:bg-[#E84A27]/35 transition-colors"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Note */}
          <section className="space-y-2 border-t border-white/10 pt-5">
            <label className="block text-sm font-semibold text-[#F7F2EC]">
              {T[lang].noteLabel}
            </label>
            <textarea
              rows={2}
              maxLength={160}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={T[lang].notePlaceholder}
              className="w-full rounded-2xl bg-[#1A1412] border border-white/10 px-4 py-3 text-sm text-[#F7F2EC] placeholder:text-[#B8A99A]/50 focus:outline-none focus:border-[#E84A27]"
            />
          </section>
        </div>

        {/* Sticky Bottom Add Bar */}
        <div className="shrink-0 border-t border-white/10 bg-[#15100E] px-5 py-4 flex items-center gap-4">
          <div className="flex items-center gap-2 bg-[#1F1714] border border-white/10 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#F7F2EC] hover:bg-white/5"
              aria-label="Decrease quantity"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-7 text-center font-bold text-base font-mono-num">{quantity}</span>
            <button
              type="button"
              onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#F7F2EC] hover:bg-white/5"
              aria-label="Increase quantity"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={!canOrder || item.is_available !== 1}
            onClick={handleSubmit}
            className="flex-1 min-h-[48px] px-5 rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] disabled:bg-[#2A211D] disabled:text-[#B8A99A] text-white font-bold text-sm sm:text-base flex items-center justify-between gap-3 transition-colors active:scale-[0.99]"
          >
            <span className="whitespace-nowrap">
              {item.is_available !== 1
                ? T[lang].outOfStock
                : canOrder
                  ? T[lang].addToCart
                  : lang === 'ar'
                    ? 'امسح QR الطاولة أولاً'
                    : 'Scannez le QR table'}
            </span>
            <span className="font-mono-num whitespace-nowrap">
              {formatMoney(finalPriceCents, currency)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
