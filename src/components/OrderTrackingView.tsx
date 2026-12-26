import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, ChefHat, UtensilsCrossed, XCircle, PlusCircle } from 'lucide-react';
import type { Lang, OrderRecord, OrderStatus } from '../types';
import { formatMoney, pickText, STATUS_LABELS, T } from '../i18n';

interface OrderTrackingViewProps {
  initialOrder: OrderRecord;
  accessToken: string;
  currency: string;
  lang: Lang;
  onOrderMore: () => void;
}

const STEPS: { key: OrderStatus; ar: string; fr: string }[] = [
  { key: 'new', ar: 'جديد', fr: 'Nouvelle' },
  { key: 'received', ar: 'مستلم', fr: 'Reçue' },
  { key: 'preparing', ar: 'قيد التحضير', fr: 'En préparation' },
  { key: 'served', ar: 'مُقدَّم', fr: 'Servie' },
];

export const OrderTrackingView: React.FC<OrderTrackingViewProps> = ({
  initialOrder,
  accessToken,
  currency,
  lang,
  onOrderMore,
}) => {
  const [order, setOrder] = useState<OrderRecord>(initialOrder);

  // Real-time WebSocket subscription for this specific customer's order
  useEffect(() => {
    setOrder(initialOrder);
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws?orderCode=${encodeURIComponent(
      initialOrder.order_code
    )}&accessToken=${encodeURIComponent(accessToken)}`;

    let ws: WebSocket | null = null;
    let closed = false;
    let retryTimer: number | undefined;

    const connect = () => {
      if (closed) return;
      ws = new WebSocket(wsUrl);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'order:updated' && msg.order) {
            setOrder((prev) => ({ ...msg.order, qr_data_url: prev.qr_data_url }));
          }
        } catch {
          // ignore invalid frame
        }
      };
      ws.onclose = () => {
        if (!closed) {
          retryTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [initialOrder, accessToken]);

  const currentStepIdx = STEPS.findIndex((s) => s.key === order.status);
  const statusMeta = STATUS_LABELS[order.status];

  return (
    <div className="min-h-[100dvh] bg-[#0B0908] text-[#F7F2EC] px-4 py-6 pb-28 max-w-2xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="rounded-3xl bg-[#1A1412] border border-white/10 p-6 text-center space-y-4">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30">
          {order.status === 'cancelled' ? (
            <XCircle className="w-7 h-7 text-[#EF4444]" />
          ) : (
            <CheckCircle2 className="w-7 h-7" />
          )}
        </div>
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">{T[lang].orderConfirmedTitle}</h1>
          <p className="mt-1 text-sm text-[#B8A99A]">
            {T[lang].tableLabel} <span className="font-mono-num font-bold text-[#F7F2EC]">{order.table_number}</span>
          </p>
        </div>

        {/* Order Number + QR Code */}
        <div className="pt-2 flex flex-col items-center gap-3">
          <div className="text-xs text-[#B8A99A]">
            {T[lang].orderCodeLabel}
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-mono-num tracking-wider text-[#F59E0B]">
            {order.order_code}
          </div>

          {order.qr_data_url && (
            <div className="p-3 rounded-2xl bg-white shadow-lg">
              <img
                src={order.qr_data_url}
                alt={order.order_code}
                className="w-44 h-44 object-contain"
              />
            </div>
          )}
          <p className="text-xs text-[#B8A99A] max-w-xs">{T[lang].showQrToWaiter}</p>
        </div>
      </div>

      {/* Live Status Timeline */}
      <div className="rounded-3xl bg-[#1A1412] border border-white/10 p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#F7F2EC]">{T[lang].liveStatus}</h2>
          <span className={`px-3 py-1 rounded-lg border text-xs font-bold ${statusMeta.tone}`}>
            {pickText(lang, statusMeta.ar, statusMeta.fr)}
          </span>
        </div>

        {order.status === 'cancelled' ? (
          <div className="rounded-2xl bg-[#EF4444]/10 border border-[#EF4444]/30 p-4 text-sm text-[#FCA5A5]">
            {lang === 'ar'
              ? 'تم إلغاء هذا الطلب. يرجى التواصل مع النادل للمساعدة.'
              : 'Cette commande a été annulée. Veuillez contacter un serveur.'}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2 pt-1">
            {STEPS.map((st, idx) => {
              const active = idx <= currentStepIdx;
              const isCurrent = idx === currentStepIdx;
              const Icon =
                st.key === 'new'
                  ? Clock
                  : st.key === 'received'
                    ? CheckCircle2
                    : st.key === 'preparing'
                      ? ChefHat
                      : UtensilsCrossed;
              return (
                <div
                  key={st.key}
                  className={`rounded-2xl p-3 border text-center flex flex-col items-center gap-2 transition-colors ${
                    active
                      ? isCurrent
                        ? 'bg-[#E84A27]/15 border-[#E84A27] text-[#F7F2EC]'
                        : 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#F7F2EC]'
                      : 'bg-[#120E0C] border-white/5 text-[#B8A99A]/50'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="text-xs font-semibold leading-tight">
                    {pickText(lang, st.ar, st.fr)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="pt-2 border-t border-white/10 text-xs flex items-center justify-between gap-2 text-[#B8A99A]">
          <span>
            {order.customer_confirmed === 1 ? T[lang].presenceConfirmed : T[lang].presenceWaiting}
          </span>
          {order.waiter_name && (
            <span className="text-[#F7F2EC] font-medium">
              {lang === 'ar' ? `النادل: ${order.waiter_name}` : `Serveur : ${order.waiter_name}`}
            </span>
          )}
        </div>
      </div>

      {/* Written Summary */}
      <div className="rounded-3xl bg-[#1A1412] border border-white/10 p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#F7F2EC]">{T[lang].orderSummary}</h2>
        <div className="divide-y divide-white/10">
          {order.items.map((line) => (
            <div key={line.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
              <div className="flex items-start justify-between gap-3">
                <div className="font-semibold text-sm text-[#F7F2EC]">
                  <span className="font-mono-num text-[#F59E0B]">{line.quantity}×</span>{' '}
                  {pickText(lang, line.item_name_ar, line.item_name_fr)}
                </div>
                <div className="font-mono-num text-sm font-bold text-[#F7F2EC] shrink-0">
                  {formatMoney(line.line_total_cents, currency)}
                </div>
              </div>
              {line.removed_ingredients.length > 0 && (
                <p className="text-xs text-[#FCA5A5]">
                  {T[lang].removedPrefix}{' '}
                  {line.removed_ingredients
                    .map((r) => pickText(lang, r.name_ar, r.name_fr))
                    .join(' · ')}
                </p>
              )}
              {line.addons.length > 0 && (
                <p className="text-xs text-[#B8A99A]">
                  +{' '}
                  {line.addons
                    .map((a) => `${a.quantity}× ${pickText(lang, a.name_ar, a.name_fr)}`)
                    .join(' · ')}
                </p>
              )}
              {line.note && (
                <p className="text-xs text-[#F59E0B]/90">
                  {lang === 'ar' ? `ملاحظة: ${line.note}` : `Note : ${line.note}`}
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="border-t border-white/10 pt-4 flex items-center justify-between text-base font-bold">
          <span>{T[lang].total}</span>
          <span className="font-mono-num text-lg text-[#F59E0B]">
            {formatMoney(order.total_cents, currency)}
          </span>
        </div>
      </div>

      {/* Bottom CTA */}
      <div className="fixed bottom-0 inset-x-0 p-4 bg-gradient-to-t from-[#0B0908] via-[#0B0908]/95 to-transparent">
        <div className="max-w-2xl mx-auto">
          <button
            type="button"
            onClick={onOrderMore}
            className="w-full min-h-[48px] rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors"
          >
            <PlusCircle className="w-5 h-5" />
            <span>{T[lang].orderMore}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
