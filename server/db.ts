import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'mexicain_food_39.sqlite');

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS site_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    restaurant_name TEXT NOT NULL DEFAULT 'Mexicain Food 39',
    logo_url TEXT,
    welcome_title_ar TEXT NOT NULL DEFAULT 'أهلاً بك في Mexicain Food 39',
    welcome_title_fr TEXT NOT NULL DEFAULT 'Bienvenue chez Mexicain Food 39',
    welcome_subtitle_ar TEXT NOT NULL DEFAULT 'نكهات مكسيكية مشوية على النار، تُحضّر طازجة لطاولتك الآن.',
    welcome_subtitle_fr TEXT NOT NULL DEFAULT 'Saveurs mexicaines grillées à la flamme, préparées minute pour votre table.',
    currency TEXT NOT NULL DEFAULT '€',
    instagram_url TEXT NOT NULL DEFAULT 'https://instagram.com',
    tiktok_url TEXT NOT NULL DEFAULT 'https://tiktok.com',
    facebook_url TEXT NOT NULL DEFAULT 'https://facebook.com',
    whatsapp_url TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'waiter')),
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name_ar TEXT NOT NULL,
    name_fr TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    name_ar TEXT NOT NULL,
    name_fr TEXT NOT NULL,
    description_ar TEXT NOT NULL DEFAULT '',
    description_fr TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
    media_url TEXT,
    media_type TEXT NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
    is_available INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS item_ingredients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    name_ar TEXT NOT NULL,
    name_fr TEXT NOT NULL,
    is_removable INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS item_addons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    name_ar TEXT NOT NULL,
    name_fr TEXT NOT NULL,
    price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
    max_qty INTEGER NOT NULL DEFAULT 5 CHECK (max_qty >= 1)
  );

  CREATE TABLE IF NOT EXISTS tables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_number TEXT NOT NULL UNIQUE,
    label_ar TEXT NOT NULL,
    label_fr TEXT NOT NULL,
    qr_token TEXT NOT NULL UNIQUE,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    rotated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code TEXT NOT NULL UNIQUE,
    table_id INTEGER NOT NULL REFERENCES tables(id),
    table_number TEXT NOT NULL,
    access_token TEXT NOT NULL,
    client_request_id TEXT UNIQUE,
    status TEXT NOT NULL CHECK (status IN ('new', 'received', 'preparing', 'served', 'cancelled')),
    customer_confirmed INTEGER NOT NULL DEFAULT 0,
    waiter_id INTEGER REFERENCES users(id),
    waiter_name TEXT,
    total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
    customer_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    item_id INTEGER NOT NULL,
    item_name_ar TEXT NOT NULL,
    item_name_fr TEXT NOT NULL,
    unit_price_cents INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    removed_ingredients_json TEXT NOT NULL DEFAULT '[]',
    addons_json TEXT NOT NULL DEFAULT '[]',
    note TEXT NOT NULL DEFAULT '',
    line_total_cents INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS order_rate_limits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_id INTEGER NOT NULL,
    client_ip TEXT NOT NULL,
    created_at_ms INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_orders_table_created ON orders(table_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_rate_limits_table_ip ON order_rate_limits(table_id, client_ip, created_at_ms DESC);
`);
