/**
 * Справочник продуктов.
 * category — id категории из CATEGORIES.
 * pantry: true — базовая кладовка, всегда считается доступной.
 * aliases — дополнительные слова для поиска.
 */
export const CATEGORIES = [
  { id: 'veg', name: 'Овощи и зелень', emoji: '🥬' },
  { id: 'fruit', name: 'Фрукты и ягоды', emoji: '🍎' },
  { id: 'protein', name: 'Мясо, рыба, яйца', emoji: '🍗' },
  { id: 'dairy', name: 'Молочное', emoji: '🥛' },
  { id: 'grains', name: 'Крупы, паста, хлеб', emoji: '🍚' },
  { id: 'sauces', name: 'Соусы и консервы', emoji: '🥫' },
  { id: 'frozen', name: 'Заморозка', emoji: '🧊' },
  { id: 'pantry', name: 'Базовая кладовка', emoji: '🧂' },
];

export const INGREDIENTS = [
  // Овощи и зелень
  { id: 'potato', name: 'Картофель', emoji: '🥔', category: 'veg', aliases: ['картошка', 'молодой картофель'] },
  { id: 'onion', name: 'Лук репчатый', emoji: '🧅', category: 'veg', aliases: ['лук', 'лучок'] },
  { id: 'garlic', name: 'Чеснок', emoji: '🧄', category: 'veg', aliases: ['зубчик чеснока'] },
  { id: 'carrot', name: 'Морковь', emoji: '🥕', category: 'veg', aliases: ['морковка'] },
  { id: 'tomato', name: 'Помидор', emoji: '🍅', category: 'veg', aliases: ['помидоры', 'томат', 'томаты'] },
  { id: 'cucumber', name: 'Огурец', emoji: '🥒', category: 'veg', aliases: ['огурцы'] },
  { id: 'bell_pepper', name: 'Перец болгарский', emoji: '🫑', category: 'veg', aliases: ['сладкий перец', 'перец'] },
  { id: 'mushroom', name: 'Шампиньоны', emoji: '🍄', category: 'veg', aliases: ['грибы', 'шампиньон'] },
  { id: 'greens', name: 'Зелень', emoji: '🌿', category: 'veg', aliases: ['укроп', 'петрушка', 'зеленый лук', 'базилик'] },
  { id: 'avocado', name: 'Авокадо', emoji: '🥑', category: 'veg', aliases: [] },
  { id: 'lemon', name: 'Лимон', emoji: '🍋', category: 'veg', aliases: ['лимонный сок'] },
  { id: 'chili', name: 'Перец чили', emoji: '🌶️', category: 'veg', aliases: ['острый перец', 'чили'] },
  { id: 'cabbage', name: 'Капуста', emoji: '🥬', category: 'veg', aliases: ['белокочанная'] },
  { id: 'broccoli', name: 'Брокколи', emoji: '🥦', category: 'veg', aliases: [] },
  { id: 'zucchini', name: 'Кабачок', emoji: '🥒', category: 'veg', aliases: ['цукини'] },

  // Фрукты и ягоды
  { id: 'banana', name: 'Банан', emoji: '🍌', category: 'fruit', aliases: ['бананы'] },
  { id: 'apple', name: 'Яблоко', emoji: '🍎', category: 'fruit', aliases: ['яблоки'] },
  { id: 'orange', name: 'Апельсин', emoji: '🍊', category: 'fruit', aliases: ['апельсины'] },
  { id: 'pear', name: 'Груша', emoji: '🍐', category: 'fruit', aliases: ['груши'] },
  { id: 'berries', name: 'Ягоды', emoji: '🫐', category: 'fruit', aliases: ['клубника', 'малина', 'смородина', 'черника'] },

  // Мясо, рыба, яйца
  { id: 'eggs', name: 'Яйца', emoji: '🥚', category: 'protein', aliases: ['яйцо', 'куриное яйцо'] },
  { id: 'chicken_fillet', name: 'Куриная грудка', emoji: '🍗', category: 'protein', aliases: ['курица', 'филе курицы', 'грудка'] },
  { id: 'chicken_thigh', name: 'Куриные бёдра', emoji: '🍗', category: 'protein', aliases: ['курица', 'бедра', 'окорочка'] },
  { id: 'sausage', name: 'Сосиски', emoji: '🌭', category: 'protein', aliases: ['сардельки', 'колбаски'] },
  { id: 'fish_fillet', name: 'Рыбное филе', emoji: '🐟', category: 'protein', aliases: ['рыба', 'минтай', 'треска', 'судак', 'лосось'] },

  // Молочное
  { id: 'milk', name: 'Молоко', emoji: '🥛', category: 'dairy', aliases: ['молочко'] },
  { id: 'butter', name: 'Масло сливочное', emoji: '🧈', category: 'dairy', aliases: ['сливочное масло', 'масло'] },
  { id: 'cheese', name: 'Сыр', emoji: '🧀', category: 'dairy', aliases: ['твёрдый сыр', 'сырок'] },
  { id: 'sour_cream', name: 'Сметана', emoji: '🥣', category: 'dairy', aliases: [] },
  { id: 'yogurt', name: 'Йогурт', emoji: '🥣', category: 'dairy', aliases: ['греческий йогурт', 'натуральный йогурт'] },
  { id: 'cottage_cheese', name: 'Творог', emoji: '🍚', category: 'dairy', aliases: ['творожок'] },

  // Крупы, паста, хлеб
  { id: 'rice', name: 'Рис', emoji: '🍚', category: 'grains', aliases: ['рис круглый', 'рис длиннозерный'] },
  { id: 'buckwheat', name: 'Гречка', emoji: '🌾', category: 'grains', aliases: ['гречневая крупа', 'греча'] },
  { id: 'pasta', name: 'Паста и макароны', emoji: '🍝', category: 'grains', aliases: ['макароны', 'спагетти', 'пенне', 'вермишель'] },
  { id: 'oatmeal', name: 'Овсяные хлопья', emoji: '🥣', category: 'grains', aliases: ['овсянка', 'геркулес', 'хлопья'] },
  { id: 'semolina', name: 'Манная крупа', emoji: '🌾', category: 'grains', aliases: ['манка'] },
  { id: 'flour', name: 'Мука', emoji: '🌾', category: 'grains', aliases: ['пшеничная мука'] },
  { id: 'bread', name: 'Хлеб', emoji: '🍞', category: 'grains', aliases: ['батон', 'булка', 'тостовый хлеб'] },
  { id: 'lentils', name: 'Чечевица', emoji: '🫘', category: 'grains', aliases: ['красная чечевица'] },

  // Соусы и консервы
  { id: 'canned_tomato', name: 'Томаты в собственном соку', emoji: '🥫', category: 'sauces', aliases: ['консервированные томаты', 'пассата', 'томаты'] },
  { id: 'tomato_paste', name: 'Томатная паста', emoji: '🥫', category: 'sauces', aliases: ['паста томатная'] },
  { id: 'soy_sauce', name: 'Соевый соус', emoji: '🍶', category: 'sauces', aliases: ['соевый'] },
  { id: 'ketchup', name: 'Кетчуп', emoji: '🍅', category: 'sauces', aliases: [] },
  { id: 'honey', name: 'Мёд', emoji: '🍯', category: 'sauces', aliases: ['мед'] },
  { id: 'peanut_butter', name: 'Арахисовая паста', emoji: '🥜', category: 'sauces', aliases: ['паста арахисовая'] },
  { id: 'olives', name: 'Оливки', emoji: '🫒', category: 'sauces', aliases: ['маслины'] },
  { id: 'nuts', name: 'Орехи', emoji: '🥜', category: 'sauces', aliases: ['грецкие орехи', 'миндаль', 'фундук', 'семечки'] },
  { id: 'jam', name: 'Варенье', emoji: '🍓', category: 'sauces', aliases: ['джем', 'повидло'] },
  { id: 'raisins', name: 'Изюм', emoji: '🍇', category: 'sauces', aliases: ['сушёный виноград'] },

  // Заморозка
  { id: 'frozen_veg', name: 'Овощная смесь', emoji: '🧊', category: 'frozen', aliases: ['замороженные овощи', 'овощи заморозка'] },
  { id: 'frozen_dumplings', name: 'Пельмени', emoji: '🥟', category: 'frozen', aliases: ['замороженные пельмени', 'вареники'] },

  // Базовая кладовка
  { id: 'salt', name: 'Соль', emoji: '🧂', category: 'pantry', pantry: true, aliases: [] },
  { id: 'pepper', name: 'Перец чёрный', emoji: '🌶️', category: 'pantry', pantry: true, aliases: ['чёрный перец', 'перец молотый'] },
  { id: 'oil', name: 'Масло растительное', emoji: '🫗', category: 'pantry', pantry: true, aliases: ['растительное масло', 'подсолнечное масло'] },
  { id: 'sugar', name: 'Сахар', emoji: '🍬', category: 'pantry', pantry: true, aliases: ['сахарный песок'] },
  { id: 'spices', name: 'Специи', emoji: '🧂', category: 'pantry', pantry: true, aliases: ['приправы', 'паприка', 'куркума', 'лавровый лист'] },
];

export const INGREDIENT_BY_ID = Object.fromEntries(
  INGREDIENTS.map((ingredient) => [ingredient.id, ingredient]),
);

export const CATEGORY_BY_ID = Object.fromEntries(
  CATEGORIES.map((category) => [category.id, category]),
);

/** Продукты, которые показываем в выборе (без базовой кладовки). */
export const SELECTABLE_INGREDIENTS = INGREDIENTS.filter(
  (ingredient) => ingredient.category !== 'pantry',
);
