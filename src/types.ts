export type Lang = 'ar' | 'fr';

export type OrderStatus = 'new' | 'received' | 'preparing' | 'served' | 'cancelled';

export interface SiteSettings {
  restaurant_name: string;
  logo_url: string | null;
  welcome_title_ar: string;
  welcome_title_fr: string;
  welcome_subtitle_ar: string;
  welcome_subtitle_fr: string;
  currency: string;
  instagram_url: string;
  tiktok_url: string;
  facebook_url: string;
  whatsapp_url: string;
}

export interface Category {
  id: number;
  name_ar: string;
  name_fr: string;
  sort_order: number;
  is_active: number;
}

export interface ItemIngredient {
  id: number;
  item_id: number;
  name_ar: string;
  name_fr: string;
  is_removable: number;
}

export interface ItemAddon {
  id: number;
  item_id: number;
  name_ar: string;
  name_fr: string;
  price_cents: number;
  max_qty: number;
}

export interface MenuItem {
  id: number;
  category_id: number;
  name_ar: string;
  name_fr: string;
  description_ar: string;
  description_fr: string;
  price_cents: number;
  media_url: string | null;
  media_type: 'image' | 'video';
  is_available: number;
  sort_order: number;
  ingredients: ItemIngredient[];
  addons: ItemAddon[];
}

export interface TableSessionInfo {
  id: number;
  table_number: string;
  label_ar: string;
  label_fr: string;
}

export interface CartAddonSelection {
  addonId: number;
  name_ar: string;
  name_fr: string;
  price_cents: number;
  quantity: number;
}

export interface CartItem {
  cartKey: string;
  item: MenuItem;
  quantity: number;
  removedIngredientIds: number[];
  removedIngredientNamesAr: string[];
  removedIngredientNamesFr: string[];
  selectedAddons: CartAddonSelection[];
  note: string;
}

export interface OrderItemRecord {
  id: number;
  item_id: number;
  item_name_ar: string;
  item_name_fr: string;
  unit_price_cents: number;
  quantity: number;
  removed_ingredients: { id: number; name_ar: string; name_fr: string }[];
  addons: {
    addonId: number;
    name_ar: string;
    name_fr: string;
    price_cents: number;
    quantity: number;
  }[];
  note: string;
  line_total_cents: number;
}

export interface OrderRecord {
  id: number;
  order_code: string;
  table_id: number;
  table_number: string;
  status: OrderStatus;
  customer_confirmed: number;
  waiter_id: number | null;
  waiter_name: string | null;
  total_cents: number;
  customer_note: string;
  created_at: string;
  updated_at: string;
  items: OrderItemRecord[];
  qr_data_url?: string;
}

export interface StaffUser {
  id: number;
  username: string;
  display_name: string;
  role: 'admin' | 'waiter';
  is_active: number;
  created_at?: string;
}

export interface AdminTableRecord {
  id: number;
  table_number: string;
  label_ar: string;
  label_fr: string;
  qr_token: string;
  is_active: number;
  created_at: string;
  rotated_at: string;
  qr_url: string;
  qr_svg: string;
  qr_png_data_url: string;
}
