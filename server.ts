import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import { WebSocket, WebSocketServer } from 'ws';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAuth,
  signStaffToken,
  timingSafeStringEqual,
  verifyPassword,
  verifyStaffToken,
} from './server/auth.ts';
import { db, UPLOADS_DIR } from './server/db.ts';
import { seedInitialData } from './server/seed.ts';

seedInitialData();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Serve uploaded dish media & logos safely
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
    },
  })
);

// Configure Multer for safe local media uploads (images & short Reels videos)
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIME_EXT[file.mimetype] || '.bin';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_EXT[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('نوع الملف غير مدعوم. استخدم JPG, PNG, WEBP, MP4 أو WEBM'));
    }
  },
});

// Track WebSocket connections
interface StaffWsClient {
  ws: WebSocket;
  userId: number;
  role: 'admin' | 'waiter';
}

interface CustomerWsClient {
  ws: WebSocket;
  orderCode: string;
}

const staffClients = new Set<StaffWsClient>();
const customerOrderClients = new Map<string, Set<CustomerWsClient>>();

function broadcastToStaff(payload: unknown) {
  const raw = JSON.stringify(payload);
  for (const client of staffClients) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

function broadcastToOrderRoom(orderCode: string, payload: unknown) {
  const set = customerOrderClients.get(orderCode);
  if (!set) return;
  const raw = JSON.stringify(payload);
  for (const client of set) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(raw);
    }
  }
}

function getBaseUrl(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  const proto = req.headers['x-forwarded-proto']?.toString().split(',')[0] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host']?.toString().split(',')[0] || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function sanitizeOptionalUrl(val: unknown): string {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim().slice(0, 300);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeMediaUrl(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim().slice(0, 500);
  if (!trimmed) return null;
  if (trimmed.startsWith('/uploads/') && !trimmed.includes('..')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

function hydrateOrder(orderRow: Record<string, unknown>) {
  const itemsRows = db
    .prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC')
    .all(Number(orderRow.id)) as Record<string, unknown>[];

  return {
    id: Number(orderRow.id),
    order_code: String(orderRow.order_code),
    table_id: Number(orderRow.table_id),
    table_number: String(orderRow.table_number),
    status: String(orderRow.status),
    customer_confirmed: Number(orderRow.customer_confirmed),
    waiter_id: orderRow.waiter_id != null ? Number(orderRow.waiter_id) : null,
    waiter_name: orderRow.waiter_name != null ? String(orderRow.waiter_name) : null,
    total_cents: Number(orderRow.total_cents),
    customer_note: String(orderRow.customer_note || ''),
    created_at: String(orderRow.created_at),
    updated_at: String(orderRow.updated_at),
    items: itemsRows.map((it) => ({
      id: Number(it.id),
      item_id: Number(it.item_id),
      item_name_ar: String(it.item_name_ar),
      item_name_fr: String(it.item_name_fr),
      unit_price_cents: Number(it.unit_price_cents),
      quantity: Number(it.quantity),
      removed_ingredients: JSON.parse(String(it.removed_ingredients_json || '[]')),
      addons: JSON.parse(String(it.addons_json || '[]')),
      note: String(it.note || ''),
      line_total_cents: Number(it.line_total_cents),
    })),
  };
}

function getFullMenu(includeUnavailable: boolean) {
  const categories = db
    .prepare(
      includeUnavailable
        ? 'SELECT * FROM categories ORDER BY sort_order ASC, id ASC'
        : 'SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    )
    .all() as Record<string, unknown>[];

  const items = db
    .prepare(
      includeUnavailable
        ? 'SELECT * FROM menu_items ORDER BY sort_order ASC, id ASC'
        : 'SELECT * FROM menu_items WHERE is_available = 1 ORDER BY sort_order ASC, id ASC'
    )
    .all() as Record<string, unknown>[];

  const ingredients = db
    .prepare('SELECT * FROM item_ingredients ORDER BY id ASC')
    .all() as Record<string, unknown>[];

  const addons = db
    .prepare('SELECT * FROM item_addons ORDER BY id ASC')
    .all() as Record<string, unknown>[];

  const ingByItem = new Map<number, Record<string, unknown>[]>();
  for (const ing of ingredients) {
    const id = Number(ing.item_id);
    if (!ingByItem.has(id)) ingByItem.set(id, []);
    ingByItem.get(id)!.push(ing);
  }

  const addonByItem = new Map<number, Record<string, unknown>[]>();
  for (const ad of addons) {
    const id = Number(ad.item_id);
    if (!addonByItem.has(id)) addonByItem.set(id, []);
    addonByItem.get(id)!.push(ad);
  }

  return {
    categories,
    items: items.map((it) => ({
      ...it,
      ingredients: ingByItem.get(Number(it.id)) || [],
      addons: addonByItem.get(Number(it.id)) || [],
    })),
  };
}

// ======================= PUBLIC ROUTES =======================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/public/settings', (_req, res) => {
  const settings = db.prepare('SELECT * FROM site_settings WHERE id = 1').get();
  res.json({ settings });
});

app.get('/api/public/menu', (_req, res) => {
  res.json(getFullMenu(false));
});

app.get('/api/public/table-session', (req, res) => {
  const tableId = Number(req.query.tableId);
  const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';

  if (!Number.isInteger(tableId) || tableId <= 0 || !token) {
    res.status(403).json({
      valid: false,
      error: 'رمز الطاولة مفقود أو غير صالح. يرجى مسح رمز QR الموجود على طاولتك.',
    });
    return;
  }

  const table = db
    .prepare('SELECT id, table_number, label_ar, label_fr, qr_token, is_active FROM tables WHERE id = ?')
    .get(tableId) as
    | { id: number; table_number: string; label_ar: string; label_fr: string; qr_token: string; is_active: number }
    | undefined;

  if (!table || table.is_active !== 1 || !timingSafeStringEqual(table.qr_token, token)) {
    res.status(403).json({
      valid: false,
      error: 'رابط الطاولة منتهي الصلاحية أو غير صالح. يرجى مسح رمز QR الجديد على الطاولة.',
    });
    return;
  }

  res.json({
    valid: true,
    table: {
      id: table.id,
      table_number: table.table_number,
      label_ar: table.label_ar,
      label_fr: table.label_fr,
    },
  });
});

// Create order — STRICTLY validates table QR token, rate limits, and computes ALL prices on server
app.post('/api/orders', async (req, res) => {
  try {
    const body = req.body || {};
    const tableId = Number(body.tableId);
    const tableToken = typeof body.tableToken === 'string' ? body.tableToken.trim() : '';
    const clientRequestId =
      typeof body.clientRequestId === 'string' && body.clientRequestId.trim().length >= 16
        ? body.clientRequestId.trim().slice(0, 64)
        : null;
    const customerNote =
      typeof body.customerNote === 'string' ? body.customerNote.trim().slice(0, 240) : '';
    const rawItems = Array.isArray(body.items) ? body.items : [];

    // 1. Validate table + QR token
    if (!Number.isInteger(tableId) || tableId <= 0 || !tableToken) {
      res.status(403).json({
        error: 'لا يمكن إرسال الطلب بدون رمز QR صالح للطاولة.',
      });
      return;
    }

    const table = db
      .prepare('SELECT id, table_number, qr_token, is_active FROM tables WHERE id = ?')
      .get(tableId) as { id: number; table_number: string; qr_token: string; is_active: number } | undefined;

    if (!table || table.is_active !== 1 || !timingSafeStringEqual(table.qr_token, tableToken)) {
      res.status(403).json({
        error: 'رمز QR الخاص بالطاولة غير صالح أو تم تجديده. امسح الرمز الموجود على طاولتك.',
      });
      return;
    }

    // 2. Idempotency check (prevent double-tap duplicates)
    if (clientRequestId) {
      const existing = db
        .prepare('SELECT * FROM orders WHERE client_request_id = ? AND table_id = ?')
        .get(clientRequestId, table.id) as Record<string, unknown> | undefined;
      if (existing) {
        const hydrated = hydrateOrder(existing);
        const qrDataUrl = await QRCode.toDataURL(`MEXICAIN39:${hydrated.order_code}`, {
          width: 280,
          margin: 1,
          color: { dark: '#0B0908', light: '#FFFFFF' },
        });
        res.status(200).json({
          order: { ...hydrated, qr_data_url: qrDataUrl },
          accessToken: String(existing.access_token),
        });
        return;
      }
    }

    // 3. Rate limiting (duplicate order abuse protection)
    const clientIp = (req.ip || 'unknown').slice(0, 64);
    const nowMs = Date.now();
    db.prepare('DELETE FROM order_rate_limits WHERE created_at_ms < ?').run(nowMs - 10 * 60 * 1000);

    const lastIpOrder = db
      .prepare(
        'SELECT created_at_ms FROM order_rate_limits WHERE table_id = ? AND client_ip = ? ORDER BY created_at_ms DESC LIMIT 1'
      )
      .get(table.id, clientIp) as { created_at_ms: number } | undefined;

    if (lastIpOrder && nowMs - lastIpOrder.created_at_ms < 15_000) {
      const retryAfterSeconds = Math.ceil((15_000 - (nowMs - lastIpOrder.created_at_ms)) / 1000);
      res.status(429).json({
        error: `يرجى الانتظار ${retryAfterSeconds} ثانية قبل إرسال طلب إضافي لنفس الطاولة.`,
        retryAfterSeconds,
      });
      return;
    }

    const recentTableCount = db
      .prepare('SELECT COUNT(*) as c FROM order_rate_limits WHERE table_id = ? AND created_at_ms >= ?')
      .get(table.id, nowMs - 10 * 60 * 1000) as { c: number };

    if (recentTableCount.c >= 8) {
      res.status(429).json({
        error: 'تم إرسال عدد كبير من الطلبات لهذه الطاولة خلال وقت قصير. يرجى إبلاغ النادل.',
        retryAfterSeconds: 60,
      });
      return;
    }

    // 4. Validate items & calculate prices STRICTLY on server
    if (rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ error: 'السلة فارغة أو تتجاوز الحد المسموح.' });
      return;
    }

    interface ComputedOrderLine {
      itemId: number;
      itemNameAr: string;
      itemNameFr: string;
      unitPriceCents: number;
      quantity: number;
      removedIngredients: { id: number; name_ar: string; name_fr: string }[];
      addons: { addonId: number; name_ar: string; name_fr: string; price_cents: number; quantity: number }[];
      note: string;
      lineTotalCents: number;
    }

    const computedLines: ComputedOrderLine[] = [];
    let orderTotalCents = 0;

    for (const rawLine of rawItems) {
      const itemId = Number(rawLine?.itemId);
      const quantity = Number(rawLine?.quantity);
      if (!Number.isInteger(itemId) || itemId <= 0 || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
        res.status(400).json({ error: 'بيانات أحد المنتجات غير صالحة.' });
        return;
      }

      const menuItem = db
        .prepare('SELECT * FROM menu_items WHERE id = ? AND is_available = 1')
        .get(itemId) as
        | { id: number; name_ar: string; name_fr: string; price_cents: number }
        | undefined;

      if (!menuItem) {
        res.status(400).json({ error: 'أحد المنتجات المختارة غير متوفر حالياً.' });
        return;
      }

      // Valid removable ingredients
      const validIngredients = db
        .prepare('SELECT id, name_ar, name_fr FROM item_ingredients WHERE item_id = ? AND is_removable = 1')
        .all(itemId) as { id: number; name_ar: string; name_fr: string }[];
      const ingMap = new Map(validIngredients.map((i) => [i.id, i]));
      const reqRemovedIds: number[] = Array.isArray(rawLine?.removedIngredientIds)
        ? Array.from(new Set(rawLine.removedIngredientIds.map(Number)))
        : [];
      const removedIngredients = reqRemovedIds
        .map((id) => ingMap.get(id))
        .filter((v): v is { id: number; name_ar: string; name_fr: string } => Boolean(v));

      // Valid addons & server-side addon price lookup
      const validAddons = db
        .prepare('SELECT id, name_ar, name_fr, price_cents, max_qty FROM item_addons WHERE item_id = ?')
        .all(itemId) as { id: number; name_ar: string; name_fr: string; price_cents: number; max_qty: number }[];
      const addonMap = new Map(validAddons.map((a) => [a.id, a]));

      const reqAddons = Array.isArray(rawLine?.selectedAddons) ? rawLine.selectedAddons : [];
      const seenAddonIds = new Set<number>();
      const addons: ComputedOrderLine['addons'] = [];
      let addonsSumPerUnit = 0;

      for (const rawAddon of reqAddons) {
        const addonId = Number(rawAddon?.addonId);
        const addonQty = Number(rawAddon?.quantity);
        if (!Number.isInteger(addonId) || seenAddonIds.has(addonId)) continue;
        const dbAddon = addonMap.get(addonId);
        if (!dbAddon) continue;
        if (!Number.isInteger(addonQty) || addonQty < 1 || addonQty > dbAddon.max_qty) {
          res.status(400).json({ error: 'كمية إحدى الإضافات غير صالحة.' });
          return;
        }
        seenAddonIds.add(addonId);
        addonsSumPerUnit += dbAddon.price_cents * addonQty;
        addons.push({
          addonId: dbAddon.id,
          name_ar: dbAddon.name_ar,
          name_fr: dbAddon.name_fr,
          price_cents: dbAddon.price_cents,
          quantity: addonQty,
        });
      }

      const unitPriceCents = menuItem.price_cents + addonsSumPerUnit;
      const lineTotalCents = unitPriceCents * quantity;
      orderTotalCents += lineTotalCents;

      computedLines.push({
        itemId: menuItem.id,
        itemNameAr: menuItem.name_ar,
        itemNameFr: menuItem.name_fr,
        unitPriceCents,
        quantity,
        removedIngredients,
        addons,
        note: typeof rawLine?.note === 'string' ? rawLine.note.trim().slice(0, 160) : '',
        lineTotalCents,
      });
    }

    // 5. Insert order atomically
    const nowIso = new Date().toISOString();
    const accessToken = crypto.randomBytes(24).toString('hex');
    const orderCode = `MF-${crypto.randomInt(1000, 9999)}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`;

    let createdOrderId = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = db
        .prepare(`
          INSERT INTO orders (
            order_code, table_id, table_number, access_token, client_request_id,
            status, customer_confirmed, waiter_id, waiter_name, total_cents, customer_note, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'new', 0, NULL, NULL, ?, ?, ?, ?)
        `)
        .run(
          orderCode,
          table.id,
          table.table_number,
          accessToken,
          clientRequestId,
          orderTotalCents,
          customerNote,
          nowIso,
          nowIso
        );

      createdOrderId = Number(result.lastInsertRowid);

      const insertItemStmt = db.prepare(`
        INSERT INTO order_items (
          order_id, item_id, item_name_ar, item_name_fr, unit_price_cents, quantity,
          removed_ingredients_json, addons_json, note, line_total_cents
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const line of computedLines) {
        insertItemStmt.run(
          createdOrderId,
          line.itemId,
          line.itemNameAr,
          line.itemNameFr,
          line.unitPriceCents,
          line.quantity,
          JSON.stringify(line.removedIngredients),
          JSON.stringify(line.addons),
          line.note,
          line.lineTotalCents
        );
      }

      db.prepare('INSERT INTO order_rate_limits (table_id, client_ip, created_at_ms) VALUES (?, ?, ?)').run(
        table.id,
        clientIp,
        nowMs
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(createdOrderId) as Record<string, unknown>;
    const hydrated = hydrateOrder(row);
    const qrDataUrl = await QRCode.toDataURL(`MEXICAIN39:${hydrated.order_code}`, {
      width: 280,
      margin: 1,
      color: { dark: '#0B0908', light: '#FFFFFF' },
    });

    // Notify all logged-in waiters & admins immediately via WebSocket
    broadcastToStaff({ type: 'order:created', order: hydrated });

    res.status(201).json({
      order: { ...hydrated, qr_data_url: qrDataUrl },
      accessToken,
    });
  } catch (err) {
    console.error('Error creating order:', err);
    res.status(500).json({ error: 'حدث خطأ أثناء إرسال الطلب.' });
  }
});

// Get single order — strictly enforces customer isolation (requires order accessToken OR staff auth)
app.get('/api/orders/:orderCode', async (req, res) => {
  const orderCode = String(req.params.orderCode || '').trim();
  const accessToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const bearer = req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7).trim() : null;
  const staffUser = verifyStaffToken(bearer);

  const row = db
    .prepare('SELECT * FROM orders WHERE order_code = ?')
    .get(orderCode) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'الطلب غير موجود.' });
    return;
  }

  const isOwner = Boolean(accessToken && timingSafeStringEqual(String(row.access_token), accessToken));
  if (!staffUser && !isOwner) {
    res.status(403).json({ error: 'غير مصرح بعرض هذا الطلب.' });
    return;
  }

  const hydrated = hydrateOrder(row);
  const qrDataUrl = await QRCode.toDataURL(`MEXICAIN39:${hydrated.order_code}`, {
    width: 280,
    margin: 1,
    color: { dark: '#0B0908', light: '#FFFFFF' },
  });

  res.json({ order: { ...hydrated, qr_data_url: qrDataUrl } });
});

// ======================= AUTH ROUTES =======================

app.get('/api/auth/bootstrap-status', (_req, res) => {
  const adminCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number };
  const envPass = Boolean(process.env.ADMIN_PASSCODE?.trim());
  res.json({
    needsAdminSetup: adminCount.c === 0 && !envPass,
    envAdminConfigured: envPass,
  });
});

app.post('/api/auth/setup-admin', (req, res) => {
  if (process.env.ADMIN_PASSCODE?.trim()) {
    res.status(403).json({ error: 'تم إعداد حساب المدير عبر متغيرات البيئة بالفعل.' });
    return;
  }

  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const displayName = typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    res.status(400).json({ error: 'اسم المستخدم يجب أن يكون بين 3 و 32 حرفاً (أحرف إنجليزية وأرقام).' });
    return;
  }
  if (displayName.length < 2 || displayName.length > 60) {
    res.status(400).json({ error: 'الاسم الظاهر غير صالح.' });
    return;
  }
  if (password.length < 6 || password.length > 100) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const adminCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number };
    if (adminCount.c > 0) {
      db.exec('ROLLBACK');
      res.status(409).json({ error: 'حساب المدير موجود بالفعل.' });
      return;
    }

    const hash = hashPassword(password);
    const now = new Date().toISOString();
    const result = db
      .prepare(
        "INSERT INTO users (username, display_name, role, password_hash, is_active, created_at) VALUES (?, ?, 'admin', ?, 1, ?)"
      )
      .run(username, displayName, hash, now);
    db.exec('COMMIT');

    const user = {
      id: Number(result.lastInsertRowid),
      username,
      display_name: displayName,
      role: 'admin' as const,
    };
    const token = signStaffToken(user);
    res.status(201).json({ token, user });
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('Setup admin error:', err);
    res.status(500).json({ error: 'تعذر إنشاء حساب المدير.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const username = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' });
    return;
  }

  // Check optional environment override admin first
  const envAdminUser = (process.env.ADMIN_USERNAME?.trim() || 'admin').toLowerCase();
  const envAdminPass = process.env.ADMIN_PASSCODE?.trim();
  if (envAdminPass && username === envAdminUser && timingSafeStringEqual(password, envAdminPass)) {
    const user = { id: 0, username: envAdminUser, display_name: 'المدير / Admin', role: 'admin' as const };
    res.json({ token: signStaffToken(user), user });
    return;
  }

  const row = db
    .prepare('SELECT id, username, display_name, role, password_hash, is_active FROM users WHERE username = ?')
    .get(username) as
    | {
        id: number;
        username: string;
        display_name: string;
        role: 'admin' | 'waiter';
        password_hash: string;
        is_active: number;
      }
    | undefined;

  if (!row || row.is_active !== 1 || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'بيانات الدخول غير صحيحة أو الحساب معطّل.' });
    return;
  }

  const user = {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    role: row.role,
  };
  res.json({ token: signStaffToken(user), user });
});

app.get('/api/auth/me', requireAuth(), (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

// ======================= WAITER & STAFF ORDER ROUTES =======================

app.get('/api/staff/orders', requireAuth(['waiter', 'admin']), (req, res) => {
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const rows =
    statusFilter === 'all'
      ? (db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 100').all() as Record<string, unknown>[])
      : (db
          .prepare('SELECT * FROM orders WHERE status = ? ORDER BY id DESC LIMIT 100')
          .all(statusFilter) as Record<string, unknown>[]);

  res.json({ orders: rows.map(hydrateOrder) });
});

app.get('/api/staff/orders/lookup', requireAuth(['waiter', 'admin']), (req, res) => {
  let code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
  if (code.startsWith('MEXICAIN39:')) {
    code = code.slice('MEXICAIN39:'.length).trim();
  }
  if (!code) {
    res.status(400).json({ error: 'رمز الطلب مطلوب.' });
    return;
  }

  const row = db
    .prepare('SELECT * FROM orders WHERE UPPER(order_code) = UPPER(?)')
    .get(code) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'لم يتم العثور على طلب بهذا الرمز.' });
    return;
  }
  res.json({ order: hydrateOrder(row) });
});

// Atomic claim: prevents 2 waiters from claiming the same order!
app.post('/api/staff/orders/:id/claim', requireAuth(['waiter', 'admin']), (req: AuthenticatedRequest, res) => {
  const orderId = Number(req.params.id);
  const confirmPresence = req.body?.confirmPresence !== false ? 1 : 0;
  if (!Number.isInteger(orderId) || orderId <= 0) {
    res.status(400).json({ error: 'معرّف الطلب غير صالح.' });
    return;
  }

  const user = req.user!;
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    // Only claim if status === 'new' and waiter_id IS NULL
    const result = db
      .prepare(`
        UPDATE orders
        SET status = 'received',
            waiter_id = ?,
            waiter_name = ?,
            customer_confirmed = CASE WHEN ? = 1 THEN 1 ELSE customer_confirmed END,
            updated_at = ?
        WHERE id = ? AND status = 'new' AND waiter_id IS NULL
      `)
      .run(user.id === 0 ? null : user.id, user.display_name, confirmPresence, nowIso, orderId);

    if (result.changes === 0) {
      db.exec('ROLLBACK');
      const existing = db.prepare('SELECT status, waiter_name FROM orders WHERE id = ?').get(orderId) as
        | { status: string; waiter_name: string | null }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'الطلب غير موجود.' });
        return;
      }
      res.status(409).json({
        error: existing.waiter_name
          ? `تم استلام هذا الطلب بالفعل من قِبل النادل (${existing.waiter_name}).`
          : 'لا يمكن استلام هذا الطلب في حالته الحالية.',
      });
      return;
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updatedRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown>;
  const hydrated = hydrateOrder(updatedRow);
  broadcastToStaff({ type: 'order:updated', order: hydrated });
  broadcastToOrderRoom(hydrated.order_code, { type: 'order:updated', order: hydrated });
  res.json({ order: hydrated });
});

app.patch('/api/staff/orders/:id/status', requireAuth(['waiter', 'admin']), (req: AuthenticatedRequest, res) => {
  const orderId = Number(req.params.id);
  const nextStatus = typeof req.body?.status === 'string' ? req.body.status : '';
  const confirmPresence = typeof req.body?.confirmPresence === 'boolean' ? req.body.confirmPresence : undefined;

  const allowedStatuses = new Set(['received', 'preparing', 'served', 'cancelled']);
  if (!Number.isInteger(orderId) || !allowedStatuses.has(nextStatus)) {
    res.status(400).json({ error: 'بيانات الحالة غير صالحة.' });
    return;
  }

  const user = req.user!;
  const current = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown> | undefined;
  if (!current) {
    res.status(404).json({ error: 'الطلب غير موجود.' });
    return;
  }

  // Prevent another waiter from modifying an order claimed by someone else (admins can override)
  if (
    user.role !== 'admin' &&
    current.waiter_id != null &&
    Number(current.waiter_id) !== user.id
  ) {
    res.status(403).json({ error: `هذا الطلب مُستلم من قِبل نادل آخر (${current.waiter_name}).` });
    return;
  }

  // If moving out of 'new' directly via status (e.g., cancelling an unclaimed order), claim/assign waiter atomically
  const curStatus = String(current.status);
  const validTransitions: Record<string, string[]> = {
    new: ['cancelled'],
    received: ['preparing', 'cancelled'],
    preparing: ['served', 'cancelled'],
    served: [],
    cancelled: [],
  };

  if (!validTransitions[curStatus]?.includes(nextStatus)) {
    res.status(409).json({ error: `لا يمكن تغيير حالة الطلب من "${curStatus}" إلى "${nextStatus}".` });
    return;
  }

  const nowIso = new Date().toISOString();
  const newConfirmed =
    confirmPresence !== undefined ? (confirmPresence ? 1 : 0) : Number(current.customer_confirmed);

  db.prepare(`
    UPDATE orders
    SET status = ?,
        customer_confirmed = ?,
        waiter_id = COALESCE(waiter_id, ?),
        waiter_name = COALESCE(waiter_name, ?),
        updated_at = ?
    WHERE id = ?
  `).run(nextStatus, newConfirmed, user.id === 0 ? null : user.id, user.display_name, nowIso, orderId);

  const updatedRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown>;
  const hydrated = hydrateOrder(updatedRow);
  broadcastToStaff({ type: 'order:updated', order: hydrated });
  broadcastToOrderRoom(hydrated.order_code, { type: 'order:updated', order: hydrated });
  res.json({ order: hydrated });
});

app.patch('/api/staff/orders/:id/confirm-presence', requireAuth(['waiter', 'admin']), (req: AuthenticatedRequest, res) => {
  const orderId = Number(req.params.id);
  const confirmed = req.body?.confirmed ? 1 : 0;
  const current = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown> | undefined;
  if (!current) {
    res.status(404).json({ error: 'الطلب غير موجود.' });
    return;
  }

  db.prepare('UPDATE orders SET customer_confirmed = ?, updated_at = ? WHERE id = ?').run(
    confirmed,
    new Date().toISOString(),
    orderId
  );

  const updatedRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as Record<string, unknown>;
  const hydrated = hydrateOrder(updatedRow);
  broadcastToStaff({ type: 'order:updated', order: hydrated });
  broadcastToOrderRoom(hydrated.order_code, { type: 'order:updated', order: hydrated });
  res.json({ order: hydrated });
});

// ======================= ADMIN ROUTES =======================

app.post('/api/admin/upload', requireAuth(['admin']), upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'لم يتم إرفاق أي ملف.' });
    return;
  }
  const mediaType = req.file.mimetype.startsWith('video/') ? 'video' : 'image';
  res.json({
    url: `/uploads/${req.file.filename}`,
    mediaType,
  });
});

app.put('/api/admin/settings', requireAuth(['admin']), (req, res) => {
  const b = req.body || {};
  const restaurantName = String(b.restaurant_name || 'Mexicain Food 39').trim().slice(0, 80);
  const logoUrl = sanitizeMediaUrl(b.logo_url);
  const welcomeTitleAr = String(b.welcome_title_ar || '').trim().slice(0, 140);
  const welcomeTitleFr = String(b.welcome_title_fr || '').trim().slice(0, 140);
  const welcomeSubtitleAr = String(b.welcome_subtitle_ar || '').trim().slice(0, 240);
  const welcomeSubtitleFr = String(b.welcome_subtitle_fr || '').trim().slice(0, 240);
  const currency = String(b.currency || '€').trim().slice(0, 10) || '€';

  db.prepare(`
    UPDATE site_settings
    SET restaurant_name = ?, logo_url = ?,
        welcome_title_ar = ?, welcome_title_fr = ?,
        welcome_subtitle_ar = ?, welcome_subtitle_fr = ?,
        currency = ?, instagram_url = ?, tiktok_url = ?, facebook_url = ?, whatsapp_url = ?, updated_at = ?
    WHERE id = 1
  `).run(
    restaurantName,
    logoUrl,
    welcomeTitleAr,
    welcomeTitleFr,
    welcomeSubtitleAr,
    welcomeSubtitleFr,
    currency,
    sanitizeOptionalUrl(b.instagram_url),
    sanitizeOptionalUrl(b.tiktok_url),
    sanitizeOptionalUrl(b.facebook_url),
    sanitizeOptionalUrl(b.whatsapp_url),
    new Date().toISOString()
  );

  const settings = db.prepare('SELECT * FROM site_settings WHERE id = 1').get();
  res.json({ settings });
});

// Admin Menu & Categories
app.get('/api/admin/menu', requireAuth(['admin']), (_req, res) => {
  res.json(getFullMenu(true));
});

app.post('/api/admin/categories', requireAuth(['admin']), (req, res) => {
  const nameAr = String(req.body?.name_ar || '').trim().slice(0, 80);
  const nameFr = String(req.body?.name_fr || '').trim().slice(0, 80);
  const sortOrder = Number(req.body?.sort_order) || 0;
  if (!nameAr || !nameFr) {
    res.status(400).json({ error: 'اسم الصنف بالعربية والفرنسية مطلوب.' });
    return;
  }
  const result = db
    .prepare('INSERT INTO categories (name_ar, name_fr, sort_order, is_active) VALUES (?, ?, ?, 1)')
    .run(nameAr, nameFr, sortOrder);
  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(Number(result.lastInsertRowid));
  res.status(201).json({ category });
});

app.patch('/api/admin/categories/:id', requireAuth(['admin']), (req, res) => {
  const id = Number(req.params.id);
  const nameAr = String(req.body?.name_ar || '').trim().slice(0, 80);
  const nameFr = String(req.body?.name_fr || '').trim().slice(0, 80);
  const sortOrder = Number(req.body?.sort_order) || 0;
  const isActive = req.body?.is_active === 0 || req.body?.is_active === false ? 0 : 1;
  if (!nameAr || !nameFr) {
    res.status(400).json({ error: 'اسم الصنف مطلوب.' });
    return;
  }
  db.prepare('UPDATE categories SET name_ar = ?, name_fr = ?, sort_order = ?, is_active = ? WHERE id = ?').run(
    nameAr,
    nameFr,
    sortOrder,
    isActive,
    id
  );
  const category = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  res.json({ category });
});

app.delete('/api/admin/categories/:id', requireAuth(['admin']), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/admin/menu-items', requireAuth(['admin']), (req, res) => {
  const b = req.body || {};
  const categoryId = Number(b.category_id);
  const nameAr = String(b.name_ar || '').trim().slice(0, 100);
  const nameFr = String(b.name_fr || '').trim().slice(0, 100);
  const descAr = String(b.description_ar || '').trim().slice(0, 300);
  const descFr = String(b.description_fr || '').trim().slice(0, 300);
  const priceCents = Math.round(Number(b.price_cents));
  const mediaUrl = sanitizeMediaUrl(b.media_url);
  const mediaType = b.media_type === 'video' ? 'video' : 'image';
  const isAvailable = b.is_available === 0 || b.is_available === false ? 0 : 1;
  const sortOrder = Number(b.sort_order) || 0;

  if (!Number.isInteger(categoryId) || !nameAr || !nameFr || !Number.isInteger(priceCents) || priceCents < 0) {
    res.status(400).json({ error: 'بيانات المنتج غير مكتملة أو السعر غير صالح.' });
    return;
  }

  const ingredients = Array.isArray(b.ingredients) ? b.ingredients : [];
  const addons = Array.isArray(b.addons) ? b.addons : [];
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  let itemId = 0;
  try {
    const result = db
      .prepare(`
        INSERT INTO menu_items (
          category_id, name_ar, name_fr, description_ar, description_fr,
          price_cents, media_url, media_type, is_available, sort_order, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(categoryId, nameAr, nameFr, descAr, descFr, priceCents, mediaUrl, mediaType, isAvailable, sortOrder, nowIso);
    itemId = Number(result.lastInsertRowid);

    const insIng = db.prepare('INSERT INTO item_ingredients (item_id, name_ar, name_fr, is_removable) VALUES (?, ?, ?, 1)');
    for (const ing of ingredients) {
      const iAr = String(ing?.name_ar || '').trim().slice(0, 80);
      const iFr = String(ing?.name_fr || '').trim().slice(0, 80);
      if (iAr && iFr) insIng.run(itemId, iAr, iFr);
    }

    const insAd = db.prepare(
      'INSERT INTO item_addons (item_id, name_ar, name_fr, price_cents, max_qty) VALUES (?, ?, ?, ?, ?)'
    );
    for (const ad of addons) {
      const aAr = String(ad?.name_ar || '').trim().slice(0, 80);
      const aFr = String(ad?.name_fr || '').trim().slice(0, 80);
      const aPrice = Math.max(0, Math.round(Number(ad?.price_cents) || 0));
      const aMax = Math.min(10, Math.max(1, Math.round(Number(ad?.max_qty) || 3)));
      if (aAr && aFr) insAd.run(itemId, aAr, aFr, aPrice, aMax);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.status(201).json({ id: itemId });
});

app.patch('/api/admin/menu-items/:id', requireAuth(['admin']), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'المنتج غير موجود.' });
    return;
  }

  const b = req.body || {};
  // Allow quick availability toggle without full payload
  if (Object.keys(b).length === 1 && typeof b.is_available !== 'undefined') {
    const avail = b.is_available === 0 || b.is_available === false ? 0 : 1;
    db.prepare('UPDATE menu_items SET is_available = ? WHERE id = ?').run(avail, id);
    res.json({ ok: true });
    return;
  }

  const categoryId = Number(b.category_id ?? existing.category_id);
  const nameAr = String(b.name_ar ?? existing.name_ar).trim().slice(0, 100);
  const nameFr = String(b.name_fr ?? existing.name_fr).trim().slice(0, 100);
  const descAr = String(b.description_ar ?? existing.description_ar).trim().slice(0, 300);
  const descFr = String(b.description_fr ?? existing.description_fr).trim().slice(0, 300);
  const priceCents = Math.round(Number(b.price_cents ?? existing.price_cents));
  const mediaUrl = b.media_url === null ? null : sanitizeMediaUrl(b.media_url ?? existing.media_url);
  const mediaType = (b.media_type ?? existing.media_type) === 'video' ? 'video' : 'image';
  const isAvailable = (b.is_available ?? existing.is_available) ? 1 : 0;
  const sortOrder = Number(b.sort_order ?? existing.sort_order) || 0;

  if (!nameAr || !nameFr || !Number.isInteger(priceCents) || priceCents < 0) {
    res.status(400).json({ error: 'بيانات المنتج غير صالحة.' });
    return;
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      UPDATE menu_items
      SET category_id = ?, name_ar = ?, name_fr = ?, description_ar = ?, description_fr = ?,
          price_cents = ?, media_url = ?, media_type = ?, is_available = ?, sort_order = ?
      WHERE id = ?
    `).run(categoryId, nameAr, nameFr, descAr, descFr, priceCents, mediaUrl, mediaType, isAvailable, sortOrder, id);

    if (Array.isArray(b.ingredients)) {
      db.prepare('DELETE FROM item_ingredients WHERE item_id = ?').run(id);
      const insIng = db.prepare('INSERT INTO item_ingredients (item_id, name_ar, name_fr, is_removable) VALUES (?, ?, ?, 1)');
      for (const ing of b.ingredients) {
        const iAr = String(ing?.name_ar || '').trim().slice(0, 80);
        const iFr = String(ing?.name_fr || '').trim().slice(0, 80);
        if (iAr && iFr) insIng.run(id, iAr, iFr);
      }
    }

    if (Array.isArray(b.addons)) {
      db.prepare('DELETE FROM item_addons WHERE item_id = ?').run(id);
      const insAd = db.prepare(
        'INSERT INTO item_addons (item_id, name_ar, name_fr, price_cents, max_qty) VALUES (?, ?, ?, ?, ?)'
      );
      for (const ad of b.addons) {
        const aAr = String(ad?.name_ar || '').trim().slice(0, 80);
        const aFr = String(ad?.name_fr || '').trim().slice(0, 80);
        const aPrice = Math.max(0, Math.round(Number(ad?.price_cents) || 0));
        const aMax = Math.min(10, Math.max(1, Math.round(Number(ad?.max_qty) || 3)));
        if (aAr && aFr) insAd.run(id, aAr, aFr, aPrice, aMax);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true });
});

app.delete('/api/admin/menu-items/:id', requireAuth(['admin']), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Admin Tables + QR generation & rotation
async function enrichTableWithQr(row: Record<string, unknown>, baseUrl: string) {
  const qrUrl = `${baseUrl}/?table=${row.id}&t=${row.qr_token}`;
  const qrSvg = await QRCode.toString(qrUrl, {
    type: 'svg',
    margin: 1,
    color: { dark: '#0B0908', light: '#FFFFFF' },
  });
  const qrPngDataUrl = await QRCode.toDataURL(qrUrl, {
    width: 512,
    margin: 2,
    color: { dark: '#0B0908', light: '#FFFFFF' },
  });
  return {
    ...row,
    qr_url: qrUrl,
    qr_svg: qrSvg,
    qr_png_data_url: qrPngDataUrl,
  };
}

app.get('/api/admin/tables', requireAuth(['admin']), async (req, res) => {
  const baseUrl = getBaseUrl(req);
  const rows = db.prepare('SELECT * FROM tables ORDER BY id ASC').all() as Record<string, unknown>[];
  const enriched = await Promise.all(rows.map((r) => enrichTableWithQr(r, baseUrl)));
  res.json({ tables: enriched });
});

app.post('/api/admin/tables', requireAuth(['admin']), async (req, res) => {
  const tableNumber = String(req.body?.table_number || '').trim().slice(0, 20);
  const labelAr = String(req.body?.label_ar || `طاولة ${tableNumber}`).trim().slice(0, 60);
  const labelFr = String(req.body?.label_fr || `Table ${tableNumber}`).trim().slice(0, 60);

  if (!tableNumber) {
    res.status(400).json({ error: 'رقم الطاولة مطلوب.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM tables WHERE table_number = ?').get(tableNumber);
  if (existing) {
    res.status(409).json({ error: 'رقم الطاولة موجود بالفعل.' });
    return;
  }

  const token = crypto.randomBytes(20).toString('hex');
  const nowIso = new Date().toISOString();
  const result = db
    .prepare(
      'INSERT INTO tables (table_number, label_ar, label_fr, qr_token, is_active, created_at, rotated_at) VALUES (?, ?, ?, ?, 1, ?, ?)'
    )
    .run(tableNumber, labelAr, labelFr, token, nowIso, nowIso);

  const row = db.prepare('SELECT * FROM tables WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<
    string,
    unknown
  >;
  const enriched = await enrichTableWithQr(row, getBaseUrl(req));
  res.status(201).json({ table: enriched });
});

app.post('/api/admin/tables/:id/rotate-token', requireAuth(['admin']), async (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM tables WHERE id = ?').get(id);
  if (!existing) {
    res.status(404).json({ error: 'الطاولة غير موجودة.' });
    return;
  }

  const newToken = crypto.randomBytes(20).toString('hex');
  const nowIso = new Date().toISOString();
  db.prepare('UPDATE tables SET qr_token = ?, rotated_at = ? WHERE id = ?').run(newToken, nowIso, id);

  const row = db.prepare('SELECT * FROM tables WHERE id = ?').get(id) as Record<string, unknown>;
  const enriched = await enrichTableWithQr(row, getBaseUrl(req));
  res.json({ table: enriched });
});

app.delete('/api/admin/tables/:id', requireAuth(['admin']), (req, res) => {
  const id = Number(req.params.id);
  // Check if orders reference this table; if so, deactivate instead of breaking foreign keys or delete orders?
  // Better: delete orders linked or prevent? Wait: user wants "إضافة وحذف" tables!
  // Let's check orders count: if orders exist, soft-delete or delete orders? Actually if table has historical orders,
  // deleting table could fail FK unless we set orders or delete table orders; let's handle gracefully:
  const orderRef = db.prepare('SELECT COUNT(*) as c FROM orders WHERE table_id = ?').get(id) as { c: number };
  if (orderRef.c > 0) {
    db.prepare('UPDATE tables SET is_active = 0 WHERE id = ?').run(id);
    res.json({ ok: true, deactivated: true });
    return;
  }
  db.prepare('DELETE FROM tables WHERE id = ?').run(id);
  res.json({ ok: true, deactivated: false });
});

// Admin Waiter Accounts CRUD
app.get('/api/admin/waiters', requireAuth(['admin']), (_req, res) => {
  const waiters = db
    .prepare("SELECT id, username, display_name, role, is_active, created_at FROM users WHERE role = 'waiter' ORDER BY id DESC")
    .all();
  res.json({ waiters });
});

app.post('/api/admin/waiters', requireAuth(['admin']), (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const displayName = String(req.body?.display_name || '').trim().slice(0, 60);
  const password = String(req.body?.password || '');

  if (!/^[a-z0-9_.-]{3,32}$/.test(username)) {
    res.status(400).json({ error: 'اسم المستخدم يجب أن يكون 3-32 حرفاً إنجليزياً أو رقماً.' });
    return;
  }
  if (displayName.length < 2) {
    res.status(400).json({ error: 'الاسم الظاهر مطلوب.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.' });
    return;
  }

  const dup = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (dup) {
    res.status(409).json({ error: 'اسم المستخدم مستخدم بالفعل.' });
    return;
  }

  const hash = hashPassword(password);
  const nowIso = new Date().toISOString();
  const result = db
    .prepare(
      "INSERT INTO users (username, display_name, role, password_hash, is_active, created_at) VALUES (?, ?, 'waiter', ?, 1, ?)"
    )
    .run(username, displayName, hash, nowIso);

  const waiter = db
    .prepare('SELECT id, username, display_name, role, is_active, created_at FROM users WHERE id = ?')
    .get(Number(result.lastInsertRowid));
  res.status(201).json({ waiter });
});

app.patch('/api/admin/waiters/:id', requireAuth(['admin']), (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'waiter'").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'الحساب غير موجود.' });
    return;
  }

  const displayName =
    typeof req.body?.display_name === 'string' && req.body.display_name.trim()
      ? req.body.display_name.trim().slice(0, 60)
      : String(existing.display_name);
  const isActive =
    typeof req.body?.is_active !== 'undefined' ? (req.body.is_active ? 1 : 0) : Number(existing.is_active);
  const newPassword = typeof req.body?.password === 'string' && req.body.password.length >= 6 ? req.body.password : null;

  if (newPassword) {
    const hash = hashPassword(newPassword);
    db.prepare('UPDATE users SET display_name = ?, is_active = ?, password_hash = ? WHERE id = ?').run(
      displayName,
      isActive,
      hash,
      id
    );
  } else {
    db.prepare('UPDATE users SET display_name = ?, is_active = ? WHERE id = ?').run(displayName, isActive, id);
  }

  const waiter = db
    .prepare('SELECT id, username, display_name, role, is_active, created_at FROM users WHERE id = ?')
    .get(id);
  res.json({ waiter });
});

app.delete('/api/admin/waiters/:id', requireAuth(['admin']), (req, res) => {
  const id = Number(req.params.id);
  db.prepare('UPDATE orders SET waiter_id = NULL WHERE waiter_id = ?').run(id);
  db.prepare("DELETE FROM users WHERE id = ? AND role = 'waiter'").run(id);
  res.json({ ok: true });
});

// ======================= SERVER & VITE MOUNT =======================

async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    const staffToken = url.searchParams.get('staffToken');
    const orderCode = url.searchParams.get('orderCode');
    const accessToken = url.searchParams.get('accessToken');

    if (staffToken) {
      const user = verifyStaffToken(staffToken);
      if (!user) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        const client: StaffWsClient = { ws, userId: user.id, role: user.role };
        staffClients.add(client);
        ws.on('close', () => staffClients.delete(client));
        ws.send(JSON.stringify({ type: 'ws:ready', role: user.role }));
      });
      return;
    }

    if (orderCode && accessToken) {
      const row = db
        .prepare('SELECT access_token FROM orders WHERE order_code = ?')
        .get(orderCode) as { access_token: string } | undefined;
      if (!row || !timingSafeStringEqual(row.access_token, accessToken)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        const client: CustomerWsClient = { ws, orderCode };
        if (!customerOrderClients.has(orderCode)) customerOrderClients.set(orderCode, new Set());
        customerOrderClients.get(orderCode)!.add(client);
        ws.on('close', () => {
          const set = customerOrderClients.get(orderCode);
          if (set) {
            set.delete(client);
            if (set.size === 0) customerOrderClients.delete(orderCode);
          }
        });
        ws.send(JSON.stringify({ type: 'ws:ready', orderCode }));
      });
      return;
    }

    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    socket.destroy();
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Mexicain Food 39 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
