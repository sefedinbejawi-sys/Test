import crypto from 'node:crypto';
import { db } from './db.ts';

export function seedInitialData() {
  const now = new Date().toISOString();

  // 1. Ensure site_settings row exists
  const settingsCount = db.prepare('SELECT COUNT(*) as c FROM site_settings').get() as { c: number };
  if (settingsCount.c === 0) {
    db.prepare(`
      INSERT INTO site_settings (
        id, restaurant_name, logo_url,
        welcome_title_ar, welcome_title_fr,
        welcome_subtitle_ar, welcome_subtitle_fr,
        currency, instagram_url, tiktok_url, facebook_url, whatsapp_url, updated_at
      ) VALUES (1, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'Mexicain Food 39',
      'أهلاً بك في Mexicain Food 39',
      'Bienvenue chez Mexicain Food 39',
      'تاكو مقرمش، بوريتو مشوي، ونكهات مكسيكية أصلية تُحضّر الآن لطاولتك.',
      'Tacos dorés, burritos grillés et saveurs mexicaines authentiques préparés minute.',
      '€',
      'https://instagram.com',
      'https://tiktok.com',
      'https://facebook.com',
      '',
      now
    );
  }

  // 2. Seed initial categories and authentic Mexican menu items (WITHOUT fake images!)
  const catCount = db.prepare('SELECT COUNT(*) as c FROM categories').get() as { c: number };
  if (catCount.c === 0) {
    const insertCat = db.prepare(
      'INSERT INTO categories (name_ar, name_fr, sort_order, is_active) VALUES (?, ?, ?, 1)'
    );
    const insertItem = db.prepare(`
      INSERT INTO menu_items (
        category_id, name_ar, name_fr, description_ar, description_fr,
        price_cents, media_url, media_type, is_available, sort_order, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'image', 1, ?, ?)
    `);
    const insertIng = db.prepare(
      'INSERT INTO item_ingredients (item_id, name_ar, name_fr, is_removable) VALUES (?, ?, ?, 1)'
    );
    const insertAddon = db.prepare(
      'INSERT INTO item_addons (item_id, name_ar, name_fr, price_cents, max_qty) VALUES (?, ?, ?, ?, ?)'
    );

    const catTacos = Number(insertCat.run('تاكو مكسيكي', 'Tacos Mexicains', 1).lastInsertRowid);
    const catBurritos = Number(insertCat.run('بوريتو مشوي', 'Burritos Grillés', 2).lastInsertRowid);
    const catQuesadillas = Number(insertCat.run('كيساديا', 'Quesadillas', 3).lastInsertRowid);
    const catBowls = Number(insertCat.run('ناتشوز وأطباق', 'Nachos & Bowls', 4).lastInsertRowid);
    const catDrinks = Number(insertCat.run('مشروبات وحلويات', 'Boissons & Desserts', 5).lastInsertRowid);

    const addDish = (
      catId: number,
      nameAr: string,
      nameFr: string,
      descAr: string,
      descFr: string,
      priceCents: number,
      sort: number,
      ingredients: [string, string][],
      addons: [string, string, number, number][]
    ) => {
      const itemId = Number(
        insertItem.run(catId, nameAr, nameFr, descAr, descFr, priceCents, sort, now).lastInsertRowid
      );
      for (const [ingAr, ingFr] of ingredients) {
        insertIng.run(itemId, ingAr, ingFr);
      }
      for (const [adAr, adFr, adPrice, maxQ] of addons) {
        insertAddon.run(itemId, adAr, adFr, adPrice, maxQ);
      }
    };

    addDish(
      catTacos,
      'تاكو بيريا باللحم المطهو',
      'Tacos Birria Bœuf',
      'تورتيلا ذرة مقرمشة محشوة بلحم بقري مطهو ببطء مع جبن ذائب ومرق البيريا.',
      'Tortillas de maïs dorées au bœuf mijoté 6h, fromage fondant et consommé birria.',
      1150,
      1,
      [
        ['بصل أحمر مفروم', 'Oignons rouges'],
        ['كزبرة طازجة', 'Coriandre fraîche'],
        ['ليمون أخضر', 'Citron vert'],
        ['صلصة تشيبوتلي حارة', 'Sauce chipotle'],
      ],
      [
        ['غواكامولي طازج', 'Guacamole maison', 250, 3],
        ['جبن شيدر إضافي', 'Extra Cheddar fondu', 150, 4],
        ['فلفل هلابينو', 'Jalapeños marinés', 100, 3],
        ['حصة لحم إضافية', 'Double viande birria', 350, 2],
      ]
    );

    addDish(
      catTacos,
      'تاكو بولو أساذو المشوي',
      'Tacos Pollo Asado',
      'قطع دجاج متبلة بالأعشاب المكسيكية والبرتقال المشوي على الجريل.',
      'Poulet mariné aux agrumes et épices mexicaines, grillé à la flamme.',
      990,
      2,
      [
        ['طماطم بيكو دي غايو', 'Pico de gallo'],
        ['خس مقرمش', 'Laitue croquante'],
        ['كريمة حامضة', 'Crème fraîche'],
      ],
      [
        ['غواكامولي طازج', 'Guacamole maison', 250, 3],
        ['أناناس مشوي', 'Ananas rôti', 150, 2],
        ['صلصة جالابينو خضراء', 'Salsa verde', 100, 3],
      ]
    );

    addDish(
      catBurritos,
      'بوريتو 39 سبيشال XXL',
      'Burrito 39 Spécial XXL',
      'تورتيلا قمح كبيرة محشوة باللحم المفروم المتبل، أرز مكسيكي، فاصوليا سوداء وجبن.',
      'Grande tortilla garnie de bœuf épicé, riz mexicain, haricots noirs et fromage.',
      1350,
      1,
      [
        ['فاصوليا سوداء', 'Haricots noirs'],
        ['بصل مشوي', 'Oignons grillés'],
        ['ذرة حلوة', 'Maïs doux'],
        ['صلصة رانشيرا', 'Sauce ranchera'],
      ],
      [
        ['بطاطس مقرمشة بالداخل', 'Frites à l’intérieur', 200, 2],
        ['غواكامولي طازج', 'Guacamole maison', 250, 3],
        ['كريمة شيدر دافئة', 'Sauce cheddar', 180, 3],
      ]
    );

    addDish(
      catBurritos,
      'بوريتو دجاج كريسبي تكس مكس',
      'Burrito Poulet Crispy Tex-Mex',
      'تندرز دجاج مقرمش مع صوص تكس مكس المدخن وأرز بالكزبرة.',
      'Tenders de poulet croustillants, sauce Tex-Mex fumée et riz à la coriandre.',
      1250,
      2,
      [
        ['بصل مقلي', 'Oignons frits'],
        ['طماطم طازجة', 'Tomates fraîches'],
        ['صلصة حارة', 'Sauce piquante'],
      ],
      [
        ['شريحة جبن شيدر', 'Supplément cheddar', 150, 4],
        ['هلابينو', 'Jalapeños', 100, 3],
      ]
    );

    addDish(
      catQuesadillas,
      'كيساديا ثلاث أجبان والدجاج',
      'Quesadilla 3 Fromages & Poulet',
      'تورتيلا محمصة مليئة بالموزاريلا والشيدر والجبن الأبيض مع دجاج مشوي.',
      'Tortilla toastée garnie de mozzarella, cheddar, queso blanco et poulet grillé.',
      1050,
      1,
      [
        ['فلفل ألوان مشوي', 'Poivrons grillés'],
        ['كزبرة', 'Coriandre'],
      ],
      [
        ['صلصة كريمة حامضة', 'Crème fraîche', 120, 3],
        ['غواكامولي', 'Guacamole', 250, 3],
      ]
    );

    addDish(
      catBowls,
      'ناتشوز سوبريم للمشاركة',
      'Nachos Suprême',
      'رقائق ذرة مقرمشة مغطاة بجبن الشيدر الساخن، لحم متبل، هلابينو وغواكامولي.',
      'Chips de maïs croustillantes nappées de cheddar chaud, bœuf épicé et guacamole.',
      1100,
      1,
      [
        ['فلفل هلابينو', 'Jalapeños'],
        ['فاصوليا سوداء', 'Haricots noirs'],
        ['بصل أخضر', 'Ciboule'],
      ],
      [
        ['حصة غواكامولي إضافية', 'Extra Guacamole', 250, 3],
        ['لحم مفروم إضافي', 'Extra Bœuf haché', 300, 2],
      ]
    );

    addDish(
      catBowls,
      'بوول مكسيكي متكامل',
      'Mexican Power Bowl',
      'أرز بالليمون والكزبرة مع اختيارك من الدجاج المشوي، أفوكادو، ذرة وفاصوليا.',
      'Riz citron-coriandre, poulet grillé, avocat frais, maïs rôti et haricots noirs.',
      1290,
      2,
      [
        ['كزبرة', 'Coriandre'],
        ['بصل أحمر', 'Oignons rouges'],
        ['صلصة فينغريت بالليمون', 'Vinaigrette citron vert'],
      ],
      [
        ['أفوكادو إضافي', 'Extra Avocat', 250, 2],
        ['دجاج إضافي', 'Extra Poulet', 350, 2],
      ]
    );

    addDish(
      catDrinks,
      'أغوا فريسكا كركديه وليمون',
      'Agua Fresca Hibiscus Citron',
      'مشروب مكسيكي منعش محضر يومياً من زهر الكركديه والليمون الأخضر.',
      'Boisson mexicaine fraîche infusée à la fleur d’hibiscus et citron vert.',
      450,
      1,
      [['ثلج', 'Glaçons'], ['شريحة ليمون', 'Tranche de citron']],
      [['حجم كبير XL', 'Format XL', 150, 2]]
    );

    addDish(
      catDrinks,
      'تشوروز بالشكولاتة الداكنة',
      'Churros Sauce Chocolat',
      'أصابع تشوروز ساخنة مقرمشة مغلفة بالسكر والقرفة مع صوص شوكولاتة.',
      'Churros chauds croustillants à la cannelle avec sauce chocolat noir.',
      650,
      2,
      [['قرفة', 'Cannelle']],
      [['صوص كراميل مملح إضافي', 'Extra Caramel beurre salé', 150, 3]]
    );
  }

  // 3. Seed 5 sample restaurant tables with random cryptographically strong QR tokens
  const tableCount = db.prepare('SELECT COUNT(*) as c FROM tables').get() as { c: number };
  if (tableCount.c === 0) {
    const insertTable = db.prepare(`
      INSERT INTO tables (table_number, label_ar, label_fr, qr_token, is_active, created_at, rotated_at)
      VALUES (?, ?, ?, ?, 1, ?, ?)
    `);
    for (let i = 1; i <= 5; i++) {
      const token = crypto.randomBytes(20).toString('hex');
      insertTable.run(String(i), `طاولة ${i}`, `Table ${i}`, token, now, now);
    }
  }
}
