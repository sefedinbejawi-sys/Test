import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  ChefHat,
  QrCode,
  RefreshCw,
  ShieldCheck,
  UtensilsCrossed,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import type { Lang, OrderRecord, OrderStatus, StaffUser } from '../types';
import { formatMoney, pickText, STATUS_LABELS } from '../i18n';
import { OrderQrScannerModal } from './OrderQrScannerModal';

interface WaiterDashboardProps {
  token: string;
  user: StaffUser;
  currency: string;
  lang: Lang;
}

export const WaiterDashboard: React.FC<WaiterDashboardProps> = ({
  token,
  user,
  currency,
  lang,
}) => {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [newAlertBanner, setNewAlertBanner] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [focusedOrder, setFocusedOrder] = useState<OrderRecord | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playChimeAndVibrate = useCallback(() => {
    try {
      if (navigator.vibrate) {
        navigator.vibrate([250, 100, 250, 100, 350]);
      }
    } catch {
      // ignore on unsupported desktop browsers
    }

    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new Ctx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const playTone = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
        gain.gain.setValueAtTime(0.001, ctx.currentTime + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + startOffset);
        osc.stop(ctx.currentTime + startOffset + duration);
      };

      // Pleasant 3-note restaurant bell chime
      playTone(880, 0, 0.22);
      playTone(1174.66, 0.16, 0.26);
      playTone(1567.98, 0.34, 0.42);
      setSoundEnabled(true);
    } catch {
      // ignore audio context block
    }
  }, []);

  const unlockAudio = () => {
    playChimeAndVibrate();
  };

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/staff/orders', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const json = await res.json();
        setOrders(json.orders || []);
      }
    } catch {
      setErrorMsg(lang === 'ar' ? 'تعذر تحميل الطلبات.' : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [token, lang]);

  useEffect(() => {
    void fetchOrders();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws?staffToken=${encodeURIComponent(token)}`;
    let ws: WebSocket | null = null;
    let closed = false;
    let retryTimer: number | undefined;

    const connect = () => {
      if (closed) return;
      ws = new WebSocket(wsUrl);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'order:created' && msg.order) {
            const created = msg.order as OrderRecord;
            setOrders((prev) => {
              if (prev.some((o) => o.id === created.id)) return prev;
              return [created, ...prev];
            });
            playChimeAndVibrate();
            setNewAlertBanner(
              lang === 'ar'
                ? `طلب جديد #${created.order_code} — طاولة ${created.table_number}`
                : `Nouvelle commande #${created.order_code} — Table ${created.table_number}`
            );
          } else if (msg.type === 'order:updated' && msg.order) {
            const updated = msg.order as OrderRecord;
            setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
            setFocusedOrder((cur) => (cur && cur.id === updated.id ? updated : cur));
          }
        } catch {
          // ignore
        }
      };
      ws.onclose = () => {
        if (!closed) {
          retryTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      ws?.close();
    };
  }, [token, fetchOrders, playChimeAndVibrate, lang]);

  const handleClaimOrder = async (orderId: number) => {
    setErrorMsg(null);
    const res = await fetch(`/api/staff/orders/${orderId}/claim`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirmPresence: true }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error || 'تعذر استلام الطلب.');
      void fetchOrders();
      return;
    }
    setOrders((prev) => prev.map((o) => (o.id === json.order.id ? json.order : o)));
    if (focusedOrder?.id === json.order.id) setFocusedOrder(json.order);
  };

  const handleStatusChange = async (orderId: number, status: OrderStatus) => {
    setErrorMsg(null);
    const res = await fetch(`/api/staff/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error || 'تعذر تحديث الحالة.');
      void fetchOrders();
      return;
    }
    setOrders((prev) => prev.map((o) => (o.id === json.order.id ? json.order : o)));
    if (focusedOrder?.id === json.order.id) setFocusedOrder(json.order);
  };

  const handleTogglePresence = async (order: OrderRecord) => {
    const res = await fetch(`/api/staff/orders/${order.id}/confirm-presence`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ confirmed: order.customer_confirmed !== 1 }),
    });
    const json = await res.json();
    if (res.ok) {
      setOrders((prev) => prev.map((o) => (o.id === json.order.id ? json.order : o)));
      if (focusedOrder?.id === json.order.id) setFocusedOrder(json.order);
    }
  };

  const handleScanLookup = async (rawCode: string) => {
    setScannerOpen(false);
    setErrorMsg(null);
    const res = await fetch(`/api/staff/orders/lookup?code=${encodeURIComponent(rawCode)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMsg(json.error || 'الطلب غير موجود.');
      return;
    }
    setFocusedOrder(json.order);
  };

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: orders.length, new: 0, received: 0, preparing: 0, served: 0, cancelled: 0 };
    for (const o of orders) {
      map[o.status] = (map[o.status] || 0) + 1;
    }
    return map;
  }, [orders]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="min-h-[44px] px-4 rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-sm flex items-center gap-2 transition-colors"
          >
            <QrCode className="w-4 h-4" />
            <span>{lang === 'ar' ? 'مسح QR الطلب' : 'Scanner QR commande'}</span>
          </button>

          <button
            type="button"
            onClick={unlockAudio}
            className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold flex items-center gap-2 transition-colors ${
              soundEnabled
                ? 'bg-[#22C55E]/10 border-[#22C55E]/40 text-[#22C55E]'
                : 'bg-[#1A1412] border-[#F59E0B]/40 text-[#F59E0B]'
            }`}
          >
            <Volume2 className="w-4 h-4" />
            <span>
              {soundEnabled
                ? lang === 'ar'
                  ? 'التنبيه الصوتي مفعّل'
                  : 'Son activé'
                : lang === 'ar'
                  ? 'تفعيل صوت التنبيه'
                  : 'Activer le son'}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void fetchOrders()}
          className="min-h-[44px] px-3.5 rounded-xl bg-[#1A1412] border border-white/10 text-xs font-semibold text-[#B8A99A] hover:text-[#F7F2EC] flex items-center gap-1.5"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{lang === 'ar' ? 'تحديث' : 'Actualiser'}</span>
        </button>
      </div>

      {/* Live New Order Notification Banner */}
      {newAlertBanner && (
        <div className="rounded-2xl bg-[#E84A27]/20 border border-[#E84A27] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-[#F7F2EC]">
            <Bell className="w-5 h-5 text-[#F59E0B] shrink-0" />
            <span>{newAlertBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setNewAlertBanner(null)}
            className="min-w-[36px] min-h-[36px] rounded-lg bg-black/30 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl bg-[#EF4444]/15 border border-[#EF4444]/40 px-4 py-3 text-sm text-[#FCA5A5] flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-xs underline">
            {lang === 'ar' ? 'إغلاق' : 'Fermer'}
          </button>
        </div>
      )}

      {/* Status Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {(['all', 'new', 'received', 'preparing', 'served', 'cancelled'] as const).map((st) => {
          const active = statusFilter === st;
          const label =
            st === 'all'
              ? lang === 'ar'
                ? 'الكل'
                : 'Toutes'
              : pickText(lang, STATUS_LABELS[st].ar, STATUS_LABELS[st].fr);
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 border transition-colors ${
                active
                  ? 'bg-[#F59E0B] text-[#0B0908] border-[#F59E0B]'
                  : 'bg-[#1A1412] text-[#B8A99A] border-white/10 hover:text-[#F7F2EC]'
              }`}
            >
              {label} ({counts[st] || 0})
            </button>
          );
        })}
      </div>

      {/* Orders Grid */}
      {loading ? (
        <div className="py-16 text-center text-sm text-[#B8A99A]">
          {lang === 'ar' ? 'جاري تحميل الطلبات...' : 'Chargement...'}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-3xl bg-[#1A1412] border border-white/10 py-14 text-center text-sm text-[#B8A99A]">
          {lang === 'ar' ? 'لا توجد طلبات في هذا القسم حالياً.' : 'Aucune commande ici.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredOrders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              user={user}
              currency={currency}
              lang={lang}
              onClaim={handleClaimOrder}
              onStatus={handleStatusChange}
              onTogglePresence={handleTogglePresence}
              onOpen={() => setFocusedOrder(order)}
            />
          ))}
        </div>
      )}

      {/* Order QR Scanner */}
      {scannerOpen && (
        <OrderQrScannerModal
          lang={lang}
          onDetectedCode={handleScanLookup}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {/* Focused Order Modal (opened from list or QR scan) */}
      {focusedOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setFocusedOrder(null)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[90dvh] bg-[#120E0C] border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl overflow-y-auto p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold font-mono-num text-[#F59E0B]">
                {focusedOrder.order_code} ·{' '}
                {lang === 'ar' ? `طاولة ${focusedOrder.table_number}` : `Table ${focusedOrder.table_number}`}
              </h3>
              <button
                type="button"
                onClick={() => setFocusedOrder(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-[#1A1412] border border-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <OrderCard
              order={focusedOrder}
              user={user}
              currency={currency}
              lang={lang}
              onClaim={handleClaimOrder}
              onStatus={handleStatusChange}
              onTogglePresence={handleTogglePresence}
              expanded
            />
          </div>
        </div>
      )}
    </div>
  );
};

interface OrderCardProps {
  order: OrderRecord;
  user: StaffUser;
  currency: string;
  lang: Lang;
  expanded?: boolean;
  onClaim: (id: number) => void;
  onStatus: (id: number, status: OrderStatus) => void;
  onTogglePresence: (order: OrderRecord) => void;
  onOpen?: () => void;
}

const OrderCard: React.FC<OrderCardProps> = ({
  order,
  user,
  currency,
  lang,
  expanded,
  onClaim,
  onStatus,
  onTogglePresence,
  onOpen,
}) => {
  const statusMeta = STATUS_LABELS[order.status];
  const isOwnerWaiter =
    user.role === 'admin' || order.waiter_id == null || order.waiter_id === user.id;

  return (
    <article className="rounded-2xl bg-[#1A1412] border border-white/10 p-4 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        {/* Top Row */}
        <div className="flex items-start justify-between gap-3">
          <div
            onClick={onOpen}
            className={onOpen ? 'cursor-pointer' : undefined}
          >
            <div className="flex items-center gap-2">
              <span className="text-lg font-extrabold font-mono-num text-[#F59E0B]">
                {lang === 'ar' ? `طاولة ${order.table_number}` : `Table ${order.table_number}`}
              </span>
              <span className="text-xs font-mono-num text-[#B8A99A]">· {order.order_code}</span>
            </div>
            <p className="text-[11px] text-[#B8A99A] font-mono-num mt-0.5">
              {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              {order.waiter_name ? ` · ${order.waiter_name}` : ''}
            </p>
          </div>

          <span className={`px-2.5 py-1 rounded-lg border text-xs font-bold shrink-0 ${statusMeta.tone}`}>
            {pickText(lang, statusMeta.ar, statusMeta.fr)}
          </span>
        </div>

        {/* Presence Verification Button */}
        <button
          type="button"
          onClick={() => onTogglePresence(order)}
          className={`w-full min-h-[38px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between transition-colors ${
            order.customer_confirmed === 1
              ? 'bg-[#22C55E]/10 border-[#22C55E]/35 text-[#22C55E]'
              : 'bg-[#120E0C] border-white/10 text-[#B8A99A]'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            <span>
              {order.customer_confirmed === 1
                ? lang === 'ar'
                  ? 'تم تأكيد وجود الزبون'
                  : 'Présence client confirmée'
                : lang === 'ar'
                  ? 'تأكيد وجود الزبون على الطاولة'
                  : 'Confirmer présence client'}
            </span>
          </span>
        </button>

        {/* Items */}
        <div className={`divide-y divide-white/10 ${expanded ? '' : 'max-h-52 overflow-y-auto'}`}>
          {order.items.map((line) => (
            <div key={line.id} className="py-2 first:pt-0 last:pb-0 space-y-0.5">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-semibold text-[#F7F2EC]">
                  <span className="font-mono-num text-[#F59E0B]">{line.quantity}×</span>{' '}
                  {pickText(lang, line.item_name_ar, line.item_name_fr)}
                </span>
                <span className="font-mono-num text-xs text-[#B8A99A] shrink-0">
                  {formatMoney(line.line_total_cents, currency)}
                </span>
              </div>
              {line.removed_ingredients.length > 0 && (
                <p className="text-xs text-[#FCA5A5]">
                  {lang === 'ar' ? 'بدون: ' : 'Sans : '}
                  {line.removed_ingredients.map((r) => pickText(lang, r.name_ar, r.name_fr)).join(' · ')}
                </p>
              )}
              {line.addons.length > 0 && (
                <p className="text-xs text-[#B8A99A]">
                  + {line.addons.map((a) => `${a.quantity}× ${pickText(lang, a.name_ar, a.name_fr)}`).join(' · ')}
                </p>
              )}
              {line.note && (
                <p className="text-xs text-[#F59E0B]">
                  {lang === 'ar' ? `ملاحظة: ${line.note}` : `Note : ${line.note}`}
                </p>
              )}
            </div>
          ))}
        </div>

        {order.customer_note && (
          <p className="rounded-xl bg-[#120E0C] border border-white/10 px-3 py-2 text-xs text-[#F59E0B]">
            {order.customer_note}
          </p>
        )}
      </div>

      {/* Footer Total & Actions */}
      <div className="border-t border-white/10 pt-3 space-y-2.5">
        <div className="flex items-center justify-between text-sm font-bold">
          <span className="text-[#B8A99A]">{lang === 'ar' ? 'المجموع' : 'Total'}</span>
          <span className="font-mono-num text-base text-[#F59E0B]">
            {formatMoney(order.total_cents, currency)}
          </span>
        </div>

        {order.status === 'new' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onClaim(order.id)}
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#E84A27] hover:bg-[#d63e1c] text-white font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{lang === 'ar' ? 'استلام الطلب' : 'Prendre en charge'}</span>
            </button>
            <button
              type="button"
              onClick={() => onStatus(order.id, 'cancelled')}
              className="min-h-[44px] px-3 rounded-xl bg-[#241B18] border border-white/10 text-[#FCA5A5] text-xs font-bold flex items-center justify-center"
              aria-label="Cancel"
            >
              <XCircle className="w-4 h-4" />
            </button>
          </div>
        )}

        {order.status === 'received' && isOwnerWaiter && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onStatus(order.id, 'preparing')}
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#F59E0B] hover:bg-[#e59209] text-[#0B0908] font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <ChefHat className="w-4 h-4" />
              <span>{lang === 'ar' ? 'بدء التحضير' : 'En préparation'}</span>
            </button>
            <button
              type="button"
              onClick={() => onStatus(order.id, 'cancelled')}
              className="min-h-[44px] px-3 rounded-xl bg-[#241B18] border border-white/10 text-[#FCA5A5] text-xs font-bold"
            >
              {lang === 'ar' ? 'إلغاء' : 'Annuler'}
            </button>
          </div>
        )}

        {order.status === 'preparing' && isOwnerWaiter && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onStatus(order.id, 'served')}
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[#22C55E] hover:bg-[#1eb054] text-[#0B0908] font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <UtensilsCrossed className="w-4 h-4" />
              <span>{lang === 'ar' ? 'تم التقديم' : 'Marquer servie'}</span>
            </button>
            <button
              type="button"
              onClick={() => onStatus(order.id, 'cancelled')}
              className="min-h-[44px] px-3 rounded-xl bg-[#241B18] border border-white/10 text-[#FCA5A5] text-xs font-bold"
            >
              {lang === 'ar' ? 'إلغاء' : 'Annuler'}
            </button>
          </div>
        )}

        {!isOwnerWaiter && order.status !== 'served' && order.status !== 'cancelled' && (
          <p className="text-center text-xs text-[#B8A99A]">
            {lang === 'ar'
              ? `قيد المتابعة من قِبل ${order.waiter_name}`
              : `Gérée par ${order.waiter_name}`}
          </p>
        )}
      </div>
    </article>
  );
};
