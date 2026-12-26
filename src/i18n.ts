import type { Lang, OrderStatus } from './types';

export function formatMoney(cents: number, currency: string): string {
  const amount = (cents / 100).toFixed(2);
  return `${amount} ${currency}`;
}

export const STATUS_LABELS: Record<OrderStatus, { ar: string; fr: string; tone: string }> = {
  new: {
    ar: 'جديد',
    fr: 'Nouvelle',
    tone: 'text-[#F59E0B] border-[#F59E0B]/40 bg-[#F59E0B]/10',
  },
  received: {
    ar: 'مستلم',
    fr: 'Reçue',
    tone: 'text-[#38BDF8] border-[#38BDF8]/40 bg-[#38BDF8]/10',
  },
  preparing: {
    ar: 'قيد التحضير',
    fr: 'En préparation',
    tone: 'text-[#E84A27] border-[#E84A27]/40 bg-[#E84A27]/10',
  },
  served: {
    ar: 'مُقدَّم',
    fr: 'Servie',
    tone: 'text-[#22C55E] border-[#22C55E]/40 bg-[#22C55E]/10',
  },
  cancelled: {
    ar: 'ملغى',
    fr: 'Annulée',
    tone: 'text-[#EF4444] border-[#EF4444]/40 bg-[#EF4444]/10',
  },
};

export const T = {
  ar: {
    discoverMenu: 'اكتشف القائمة',
    tableLabel: 'طاولة رقم',
    dineInOnly: 'للطلب داخل المطعم فقط · خدمة مباشرة إلى طاولتك',
    scanRequiredBanner: 'تصفح فقط · امسح رمز QR على طاولتك لتفعيل إرسال الطلبات',
    reelsView: 'Reels',
    gridView: 'شبكة',
    allCategories: 'الكل',
    customizeAndOrder: 'تخصيص وطلب',
    addToCart: 'أضف إلى السلة',
    updateItem: 'تحديث السلة',
    cartTitle: 'سلة طلباتك',
    emptyCart: 'سلتك فارغة حالياً',
    confirmOrder: 'تأكيد الطلب',
    sendingOrder: 'جاري إرسال الطلب...',
    removableIngredients: 'المكونات الأساسية (اضغط للحذف)',
    addonsTitle: 'إضافات شهية',
    noteLabel: 'ملاحظة للمطبخ',
    notePlaceholder: 'مثال: بدون صلصة حارة، تسوية جيدة...',
    quantity: 'الكمية',
    total: 'المجموع',
    orderConfirmedTitle: 'تم إرسال طلبك بنجاح',
    orderCodeLabel: 'رقم الطلب',
    showQrToWaiter: 'أبرز هذا الرمز للنادل عند الوصول لطاولتك',
    liveStatus: 'حالة الطلب مباشرة',
    presenceConfirmed: 'تم تأكيد وجودك على الطاولة من قِبل النادل',
    presenceWaiting: 'بانتظار تأكيد النادل لوجودك على الطاولة',
    orderSummary: 'ملخص الطلب',
    removedPrefix: 'بدون:',
    orderMore: 'طلب أطباق إضافية',
    staffPortal: 'بوابة الطاقم',
    backToMenu: 'القائمة',
    noPhotoYet: 'مساحة مخصصة لصورة الطبق',
    outOfStock: 'نفد مؤقتاً',
    followUs: 'تواصل معنا',
    generalNote: 'ملاحظة عامة على الطلب',
    myOrders: 'طلباتي',
  },
  fr: {
    discoverMenu: 'Découvrir le menu',
    tableLabel: 'Table N°',
    dineInOnly: 'Commande sur place uniquement · Service direct à table',
    scanRequiredBanner: 'Consultation seule · Scannez le QR de votre table pour commander',
    reelsView: 'Reels',
    gridView: 'Grille',
    allCategories: 'Tout',
    customizeAndOrder: 'Personnaliser',
    addToCart: 'Ajouter au panier',
    updateItem: 'Mettre à jour',
    cartTitle: 'Votre panier',
    emptyCart: 'Votre panier est vide',
    confirmOrder: 'Confirmer la commande',
    sendingOrder: 'Envoi en cours...',
    removableIngredients: 'Ingrédients de base (appuyez pour retirer)',
    addonsTitle: 'Suppléments',
    noteLabel: 'Note pour la cuisine',
    notePlaceholder: 'Ex: peu épicé, bien cuit...',
    quantity: 'Quantité',
    total: 'Total',
    orderConfirmedTitle: 'Commande envoyée',
    orderCodeLabel: 'Numéro de commande',
    showQrToWaiter: 'Présentez ce QR code au serveur à votre table',
    liveStatus: 'Statut en direct',
    presenceConfirmed: 'Présence confirmée par le serveur',
    presenceWaiting: 'En attente de confirmation du serveur',
    orderSummary: 'Résumé de la commande',
    removedPrefix: 'Sans :',
    orderMore: 'Ajouter d’autres plats',
    staffPortal: 'Espace Staff',
    backToMenu: 'Menu',
    noPhotoYet: 'Emplacement photo du plat',
    outOfStock: 'Épuisé',
    followUs: 'Suivez-nous',
    generalNote: 'Note générale sur la commande',
    myOrders: 'Mes commandes',
  },
} as const;

export function pickText(lang: Lang, ar: string, fr: string): string {
  return lang === 'ar' ? ar : fr;
}
