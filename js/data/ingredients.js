import {
  PRODUCT_INFO,
  PRODUCT_UNITS,
  CATEGORY_STORAGE,
  CATEGORY_DESCRIPTION,
} from './product-info.js';
import { EXTRA_PRODUCTS } from './extra-products.js';
import { productEmoji } from './emoji.js';
import { HIDDEN_BASE_PRODUCTS } from './product-aliases.js';

/**
 * Справочник продуктов.
 *
 * category — id категории из CATEGORIES.
 * pantry: true — базовая кладовка (соль, масло, специи). Такие продукты
 *   не показываются в выборе, но всегда доступны рецептам.
 * stock: true — запас: бутилированная вода, консервы, крекеры и т.п.
 * waterSource: true — продукт может заменить воду для готовки,
 *   если водопровод отключён.
 * aliases / tags — синонимы для надёжного поиска.
 */
export const CATEGORIES = [
  { id: 'veg', name: 'Овощи и зелень', emoji: '🥬' },
  { id: 'fruit', name: 'Фрукты и ягоды', emoji: '🍎' },
  { id: 'protein', name: 'Мясо, птица, рыба', emoji: '🥩' },
  { id: 'dairy', name: 'Молочные продукты и яйца', emoji: '🥛' },
  { id: 'grains', name: 'Крупы, макароны, бобовые', emoji: '🌾' },
  { id: 'bakery', name: 'Хлеб и выпечка', emoji: '🍞' },
  { id: 'canned', name: 'Консервы и соленья', emoji: '🥫' },
  { id: 'sauces', name: 'Соусы, масла и специи', emoji: '🫙' },
  { id: 'sweets', name: 'Сладости, орехи и бакалея', emoji: '🍬' },
  { id: 'drinks', name: 'Напитки', emoji: '🥤' },
  { id: 'frozen', name: 'Заморозка и полуфабрикаты', emoji: '🧊' },
];

const BASE_INGREDIENTS = [
  // ---------- Овощи и зелень ----------
  { id: 'potato', name: 'Картофель', emoji: '🥔', category: 'veg', aliases: ['картошка', 'молодой картофель', 'картофелина'], tags: ['пюре', 'суп', 'жаркое', 'гарнир'] },
  { id: 'onion', name: 'Лук репчатый', emoji: '🧅', category: 'veg', aliases: ['лук', 'лучок', 'белый лук', 'красный лук'], tags: ['зажарка', 'суп', 'салат'] },
  { id: 'garlic', name: 'Чеснок', emoji: '🧄', category: 'veg', aliases: ['зубчик чеснока', 'чесночок'], tags: ['соус', 'зажарка'] },
  { id: 'carrot', name: 'Морковь', emoji: '🥕', category: 'veg', aliases: ['морковка', 'морковь свежая'], tags: ['зажарка', 'суп', 'салат'] },
  { id: 'tomato', name: 'Помидор', emoji: '🍅', category: 'veg', aliases: ['помидоры', 'томат', 'томаты', 'помидорка'], tags: ['салат', 'соус', 'завтрак'] },
  { id: 'cucumber', name: 'Огурец', emoji: '🥒', category: 'veg', aliases: ['огурцы', 'огурчик'], tags: ['салат', 'закуска'] },
  { id: 'bell_pepper', name: 'Перец болгарский', emoji: '🌶️', category: 'veg', aliases: ['сладкий перец', 'перец', 'болгарский перец'], tags: ['салат', 'зажарка'] },
  { id: 'mushroom', name: 'Шампиньоны', emoji: '🍄', category: 'veg', aliases: ['грибы', 'шампиньон', 'вешенки'], tags: ['жарка', 'суп'] },
  { id: 'greens', name: 'Зелень', emoji: '🌿', category: 'veg', aliases: ['укроп', 'петрушка', 'зеленый лук', 'зелёный лук', 'базилик', 'кинза', 'рукола'], tags: ['салат', 'украшение'] },
  { id: 'avocado', name: 'Авокадо', emoji: '🥑', category: 'fruit', aliases: ['авокадо спелое'], tags: ['тост', 'салат'] },
  { id: 'lemon', name: 'Лимон', emoji: '🍋', category: 'fruit', aliases: ['лимонный сок', 'лимон свежий'], tags: ['заправка', 'рыба'] },
  { id: 'chili', name: 'Перец чили', emoji: '🌶️', category: 'veg', aliases: ['острый перец', 'чили', 'перец острый'], tags: ['острое'] },
  { id: 'cabbage', name: 'Капуста', emoji: '🥬', category: 'veg', aliases: ['белокочанная капуста', 'капуста белая'], tags: ['салат', 'суп', 'тушение'] },
  { id: 'broccoli', name: 'Брокколи', emoji: '🥦', category: 'veg', aliases: ['брокколи свежая'], tags: ['гарнир', 'запекание'] },
  { id: 'zucchini', name: 'Кабачок', emoji: '🥒', category: 'veg', aliases: ['цукини', 'кабачки'], tags: ['жарка', 'запекание'] },
  { id: 'eggplant', name: 'Баклажан', emoji: '🍆', category: 'veg', aliases: ['баклажаны', 'синенькие'], tags: ['запекание', 'жарка'] },
  { id: 'pumpkin', name: 'Тыква', emoji: '🎃', category: 'veg', aliases: ['тыква свежая'], tags: ['суп', 'запекание'] },
  { id: 'beet', name: 'Свёкла', emoji: '🍠', category: 'veg', aliases: ['свекла', 'свекольный'], tags: ['салат', 'борщ'] },
  { id: 'radish', name: 'Редис', emoji: '🌶️', category: 'veg', aliases: ['редиска'], tags: ['салат'] },
  { id: 'celery', name: 'Сельдерей', emoji: '🌿', category: 'veg', aliases: ['стебель сельдерея', 'корень сельдерея'], tags: ['суп', 'салат'] },
  { id: 'spinach', name: 'Шпинат', emoji: '🌿', category: 'veg', aliases: ['шпинат свежий'], tags: ['салат', 'яичница'] },
  { id: 'lettuce', name: 'Салат листовой', emoji: '🥬', category: 'veg', aliases: ['листья салата', 'айсберг', 'ромэн'], tags: ['салат', 'бургер'] },
  { id: 'green_peas', name: 'Горошек свежий', emoji: '🟢', category: 'veg', aliases: ['зелёный горошек', 'горох свежий'], tags: ['гарнир', 'салат'] },
  { id: 'corn', name: 'Кукуруза в початках', emoji: '🌽', category: 'veg', aliases: ['кукуруза', 'початок кукурузы'], tags: ['гарнир'] },
  { id: 'ginger', name: 'Имбирь', emoji: '🌿', category: 'veg', aliases: ['корень имбиря'], tags: ['маринад', 'соус'] },
  { id: 'cauliflower', name: 'Цветная капуста', emoji: '🥦', category: 'veg', aliases: ['капуста цветная'], tags: ['гарнир', 'запекание'] },

  // ---------- Фрукты и ягоды ----------
  { id: 'banana', name: 'Банан', emoji: '🍌', category: 'fruit', aliases: ['бананы'], tags: ['завтрак', 'смузи', 'десерт'] },
  { id: 'apple', name: 'Яблоко', emoji: '🍎', category: 'fruit', aliases: ['яблоки', 'яблочко'], tags: ['завтрак', 'десерт', 'салат'] },
  { id: 'orange', name: 'Апельсин', emoji: '🍊', category: 'fruit', aliases: ['апельсины'], tags: ['смузи', 'салат'] },
  { id: 'pear', name: 'Груша', emoji: '🍐', category: 'fruit', aliases: ['груши'], tags: ['десерт', 'салат'] },
  { id: 'berries', name: 'Ягоды', emoji: '🍓', category: 'fruit', aliases: ['клубника', 'малина', 'смородина', 'черника', 'земляника'], tags: ['смузи', 'десерт', 'завтрак'] },
  { id: 'grapes', name: 'Виноград', emoji: '🍇', category: 'fruit', aliases: ['виноградинки'], tags: ['перекус', 'десерт'] },
  { id: 'kiwi', name: 'Киви', emoji: '🥝', category: 'fruit', aliases: ['киви фрукт'], tags: ['смузи', 'десерт'] },
  { id: 'peach', name: 'Персик', emoji: '🍑', category: 'fruit', aliases: ['персики', 'нектарин'], tags: ['десерт', 'салат'] },
  { id: 'plum', name: 'Слива', emoji: '🟣', category: 'fruit', aliases: ['сливы', 'венгерка'], tags: ['десерт', 'соус'] },
  { id: 'apricot', name: 'Абрикос', emoji: '🍑', category: 'fruit', aliases: ['абрикосы'], tags: ['десерт'] },
  { id: 'mango', name: 'Манго', emoji: '🥭', category: 'fruit', aliases: ['манго спелое'], tags: ['смузи', 'десерт'] },
  { id: 'pomegranate', name: 'Гранат', emoji: '🍎', category: 'fruit', aliases: ['гранатовые зёрна'], tags: ['салат', 'десерт'] },
  { id: 'melon', name: 'Дыня', emoji: '🍈', category: 'fruit', aliases: ['дыня свежая'], tags: ['десерт'] },
  { id: 'watermelon', name: 'Арбуз', emoji: '🍉', category: 'fruit', aliases: ['арбуз свежий'], tags: ['десерт'] },

  // ---------- Мясо, птица, рыба и морепродукты ----------
  { id: 'chicken_fillet', name: 'Куриная грудка', emoji: '🍗', category: 'protein', aliases: ['курица', 'куриное филе', 'филе курицы', 'грудка', 'куриная грудка'], tags: ['бульон', 'жарка', 'суп'] },
  { id: 'chicken_thigh', name: 'Куриные бёдра', emoji: '🍗', category: 'protein', aliases: ['курица', 'бедра', 'бёдра', 'окорочка', 'куриные ножки'], tags: ['запекание', 'жарка'] },
  { id: 'chicken_whole', name: 'Курица целая', emoji: '🍗', category: 'protein', aliases: ['тушка курицы', 'курочка', 'целая курица'], tags: ['запекание', 'бульон'], provides: ['chicken_fillet', 'chicken_thigh', 'chicken_wings', 'chicken_drumstick'] },
  { id: 'chicken_wings', name: 'Куриные крылья', emoji: '🍗', category: 'protein', aliases: ['крылышки', 'крыло курицы'], tags: ['запекание', 'гриль'] },
  { id: 'chicken_drumstick', name: 'Куриные голени', emoji: '🍗', category: 'protein', aliases: ['голень', 'ножка курицы', 'куриные ножки'], tags: ['запекание', 'тушение'] },
  { id: 'chicken_leg', name: 'Куриная нога', emoji: '🍗', category: 'protein', aliases: ['окорочок', 'окорочка', 'бедро с голенью'], tags: ['запекание', 'рагу'], provides: ['chicken_thigh', 'chicken_drumstick'] },
  { id: 'turkey_fillet', name: 'Индейка', emoji: '🦃', category: 'protein', aliases: ['филе индейки', 'индюшатина'], tags: ['жарка', 'запекание'] },
  { id: 'meat_mince', name: 'Фарш', emoji: '🥩', category: 'protein', aliases: ['мясной фарш', 'фарш говяжий', 'фарш свиной', 'котлетный фарш'], tags: ['котлеты', 'соус', 'тефтели'] },
  { id: 'beef', name: 'Говядина', emoji: '🥩', category: 'protein', aliases: ['мясо говядина', 'говяжья вырезка'], tags: ['тушение', 'жарка'] },
  { id: 'pork', name: 'Свинина', emoji: '🥩', category: 'protein', aliases: ['мясо свинина', 'свиная шея'], tags: ['жарка', 'запекание'] },
  { id: 'bacon', name: 'Бекон', emoji: '🥓', category: 'protein', aliases: ['грудинка', 'копчёный бекон'], tags: ['завтрак', 'жарка'] },
  { id: 'ham', name: 'Ветчина', emoji: '🍖', category: 'protein', aliases: ['ветчина варёная', 'окорок'], tags: ['бутерброд', 'салат'] },
  { id: 'sausage', name: 'Сосиски', emoji: '🌭', category: 'protein', aliases: ['сардельки', 'колбаски', 'сосиска'], tags: ['быстро', 'дети'] },
  { id: 'fish_fillet', name: 'Рыбное филе', emoji: '🐟', category: 'protein', aliases: ['рыба', 'минтай', 'треска', 'судак', 'лосось', 'филе рыбы'], tags: ['запекание', 'жарка', 'ужин'] },
  { id: 'salmon', name: 'Лосось', emoji: '🐟', category: 'protein', aliases: ['сёмга', 'семга', 'красная рыба'], tags: ['запекание', 'ужин'] },
  { id: 'herring', name: 'Сельдь', emoji: '🐟', category: 'protein', aliases: ['селёдка', 'селедка'], tags: ['салат', 'закуска'] },
  { id: 'shrimp', name: 'Креветки', emoji: '🦐', category: 'protein', aliases: ['креветка', 'морепродукты'], tags: ['паста', 'жарка'] },
  { id: 'squid', name: 'Кальмары', emoji: '🦑', category: 'protein', aliases: ['кальмар', 'морепродукты'], tags: ['салат', 'жарка'] },

  // ---------- Молочные продукты и яйца ----------
  { id: 'eggs', name: 'Яйца', emoji: '🥚', category: 'dairy', aliases: ['яйцо', 'куриное яйцо', 'яйца куриные'], tags: ['завтрак', 'омлет', 'яичница', 'выпечка'] },
  { id: 'milk', name: 'Молоко', emoji: '🥛', category: 'dairy', aliases: ['молочко', 'молоко коровье'], tags: ['завтрак', 'каша', 'выпечка'] },
  { id: 'butter', name: 'Масло сливочное', emoji: '🧈', category: 'dairy', aliases: ['сливочное масло', 'масло'], tags: ['бутерброд', 'жарка', 'выпечка'] },
  { id: 'cheese', name: 'Сыр', emoji: '🧀', category: 'dairy', aliases: ['твёрдый сыр', 'сырок', 'сыр твердый'], tags: ['бутерброд', 'запекание', 'паста'] },
  { id: 'sour_cream', name: 'Сметана', emoji: '🥣', category: 'dairy', aliases: ['сметанка'], tags: ['соус', 'заправка'] },
  { id: 'yogurt', name: 'Йогурт', emoji: '🥣', category: 'dairy', aliases: ['греческий йогурт', 'натуральный йогурт', 'йогурт без сахара'], tags: ['завтрак', 'заправка', 'смузи'] },
  { id: 'cottage_cheese', name: 'Творог', emoji: '🍚', category: 'dairy', aliases: ['творожок', 'творог нежирный'], tags: ['завтрак', 'выпечка', 'сырники'] },
  { id: 'kefir', name: 'Кефир', emoji: '🥛', category: 'dairy', aliases: ['кефирчик', 'кисломолочный напиток'], tags: ['завтрак', 'овсянка'] },
  { id: 'cream', name: 'Сливки', emoji: '🥛', category: 'dairy', aliases: ['сливки 10%', 'сливки 20%'], tags: ['соус', 'суп', 'десерт'] },
  { id: 'feta', name: 'Фета', emoji: '🧀', category: 'dairy', aliases: ['брынза', 'фета сыр', 'солёный сыр'], tags: ['салат', 'закуска'] },
  { id: 'processed_cheese', name: 'Плавленый сыр', emoji: '🧀', category: 'dairy', aliases: ['сыр плавленый', 'творожный сыр'], tags: ['бутерброд', 'завтрак'] },
  { id: 'condensed_milk', name: 'Сгущённое молоко', emoji: '🥫', category: 'dairy', aliases: ['сгущенка', 'сгущёнка'], tags: ['десерт', 'выпечка', 'запас'] },

  // ---------- Крупы, макароны, бобовые ----------
  { id: 'rice', name: 'Рис', emoji: '🍚', category: 'grains', aliases: ['рис круглый', 'рис длиннозерный', 'рис басмати'], tags: ['гарнир', 'плов', 'суп'] },
  { id: 'buckwheat', name: 'Гречка', emoji: '🌾', category: 'grains', aliases: ['гречневая крупа', 'греча', 'гречка ядрица'], tags: ['гарнир', 'каша'] },
  { id: 'pasta', name: 'Паста и макароны', emoji: '🍝', category: 'grains', aliases: ['макароны', 'спагетти', 'пенне', 'вермишель', 'рожки'], tags: ['паста', 'ужин', 'быстро'] },
  { id: 'oatmeal', name: 'Овсяные хлопья', emoji: '🥣', category: 'grains', aliases: ['овсянка', 'геркулес', 'хлопья овсяные'], tags: ['завтрак', 'каша'] },
  { id: 'semolina', name: 'Манная крупа', emoji: '🌾', category: 'grains', aliases: ['манка', 'манная каша'], tags: ['каша', 'выпечка'] },
  { id: 'flour', name: 'Мука', emoji: '🌾', category: 'grains', aliases: ['пшеничная мука', 'мука в/с'], tags: ['выпечка', 'блины', 'тесто'] },
  { id: 'lentils', name: 'Чечевица', emoji: '🌰', category: 'grains', aliases: ['красная чечевица', 'зелёная чечевица'], tags: ['суп', 'бобовые'] },
  { id: 'chickpeas', name: 'Нут', emoji: '🌰', category: 'grains', aliases: ['турецкий горох', 'нут сушёный'], tags: ['бобовые', 'карри', 'салат'] },
  { id: 'beans', name: 'Фасоль сухая', emoji: '🌰', category: 'grains', aliases: ['фасоль', 'красная фасоль', 'белая фасоль'], tags: ['бобовые', 'суп'] },
  { id: 'barley', name: 'Перловка', emoji: '🌾', category: 'grains', aliases: ['перловая крупа', 'ячневая крупа'], tags: ['каша', 'суп'] },
  { id: 'bulgur', name: 'Булгур', emoji: '🌾', category: 'grains', aliases: ['булгур крупа'], tags: ['гарнир', 'салат'] },
  { id: 'couscous', name: 'Кускус', emoji: '🌾', category: 'grains', aliases: ['кус-кус', 'кускус крупа'], tags: ['гарнир', 'быстро'] },
  { id: 'noodles', name: 'Лапша', emoji: '🍜', category: 'grains', aliases: ['рисовая лапша', 'яичная лапша', 'удон'], tags: ['суп', 'вок'] },
  { id: 'peas', name: 'Горох сушёный', emoji: '🟢', category: 'grains', aliases: ['горох', 'горох колотый'], tags: ['суп', 'бобовые'] },
  { id: 'cornmeal', name: 'Кукурузная крупа', emoji: '🌽', category: 'grains', aliases: ['полента', 'кукурузная каша'], tags: ['каша', 'гарнир'] },
  { id: 'quinoa', name: 'Киноа', emoji: '🌾', category: 'grains', aliases: ['киноа крупа'], tags: ['гарнир', 'салат'] },

  // ---------- Хлеб и выпечка ----------
  { id: 'bread', name: 'Хлеб', emoji: '🍞', category: 'bakery', aliases: ['батон', 'булка', 'тостовый хлеб', 'белый хлеб', 'чёрный хлеб'], tags: ['бутерброд', 'тост', 'завтрак'] },
  { id: 'lavash', name: 'Лаваш', emoji: '🍞', category: 'bakery', aliases: ['тонкий лаваш', 'армянский лаваш'], tags: ['ролл', 'шаурма', 'быстро'] },
  { id: 'pita', name: 'Пита', emoji: '🍞', category: 'bakery', aliases: ['пита хлеб', 'лепёшка'], tags: ['бутерброд', 'ролл'] },
  { id: 'crackers', name: 'Крекеры', emoji: '🍘', category: 'bakery', aliases: ['галеты', 'сухарики', 'хлебцы'], tags: ['перекус', 'запас'], stock: true },
  { id: 'breadcrumbs', name: 'Панировочные сухари', emoji: '🍞', category: 'bakery', aliases: ['сухари панировочные', 'панировка'], tags: ['котлеты', 'запекание'] },
  { id: 'tortilla', name: 'Тортилья', emoji: '🌮', category: 'bakery', aliases: ['лепёшка тортилья', 'пшеничная лепёшка'], tags: ['ролл', 'мексика'] },

  // ---------- Консервы и соленья ----------
  { id: 'canned_tomato', name: 'Томаты в собственном соку', emoji: '🥫', category: 'canned', aliases: ['консервированные томаты', 'пассата', 'томаты в банке'], tags: ['паста', 'соус', 'запас'], stock: true },
  { id: 'tomato_paste', name: 'Томатная паста', emoji: '🥫', category: 'canned', aliases: ['паста томатная', 'томат-паста'], tags: ['соус', 'суп', 'запас'], stock: true },
  { id: 'olives', name: 'Оливки', emoji: '🥫', category: 'canned', aliases: ['маслины', 'оливки без косточки'], tags: ['салат', 'закуска', 'запас'], stock: true },
  { id: 'jam', name: 'Варенье', emoji: '🍓', category: 'canned', aliases: ['джем', 'повидло', 'конфитюр'], tags: ['десерт', 'запас'], stock: true },
  { id: 'canned_corn', name: 'Кукуруза консервированная', emoji: '🌽', category: 'canned', aliases: ['консервированная кукуруза', 'кукуруза в банке'], tags: ['салат', 'запас'], stock: true },
  { id: 'canned_peas', name: 'Горошек консервированный', emoji: '🥫', category: 'canned', aliases: ['зелёный горошек', 'горошек в банке'], tags: ['салат', 'запас'], stock: true },
  { id: 'canned_beans', name: 'Фасоль консервированная', emoji: '🥫', category: 'canned', aliases: ['фасоль в банке', 'консервированная фасоль'], tags: ['салат', 'запас'], stock: true },
  { id: 'canned_chickpeas', name: 'Нут консервированный', emoji: '🥫', category: 'canned', aliases: ['нут в банке', 'консервированный нут'], tags: ['карри', 'салат', 'запас'], stock: true },
  { id: 'canned_fish', name: 'Рыбные консервы', emoji: '🐟', category: 'canned', aliases: ['тунец', 'сайра', 'сардины', 'шпроты', 'рыба в банке'], tags: ['бутерброд', 'салат', 'запас'], stock: true },
  { id: 'canned_meat', name: 'Мясные консервы', emoji: '🥫', category: 'canned', aliases: ['тушёнка', 'тушенка', 'мясо в банке'], tags: ['суп', 'запас'], stock: true },
  { id: 'canned_mushrooms', name: 'Грибы маринованные', emoji: '🍄', category: 'canned', aliases: ['маринованные грибы', 'шампиньоны в банке'], tags: ['салат', 'закуска', 'запас'], stock: true },
  { id: 'pickles', name: 'Огурцы солёные', emoji: '🥒', category: 'canned', aliases: ['солёные огурцы', 'маринованные огурцы', 'корнишоны'], tags: ['закуска', 'салат', 'запас'], stock: true },
  { id: 'sauerkraut', name: 'Капуста квашеная', emoji: '🥬', category: 'canned', aliases: ['квашеная капуста', 'кислая капуста'], tags: ['закуска', 'тушение', 'запас'], stock: true },
  { id: 'sun_dried_tomatoes', name: 'Томаты вяленые', emoji: '🍅', category: 'canned', aliases: ['вяленые томаты', 'сушёные помидоры'], tags: ['паста', 'закуска', 'запас'], stock: true },

  // ---------- Соусы, масла, специи, бакалея ----------
  { id: 'soy_sauce', name: 'Соевый соус', emoji: '🍶', category: 'sauces', aliases: ['соевый'], tags: ['азиатское', 'соус'] },
  { id: 'ketchup', name: 'Кетчуп', emoji: '🍅', category: 'sauces', aliases: ['томатный кетчуп'], tags: ['соус', 'быстро'] },
  { id: 'mayonnaise', name: 'Майонез', emoji: '🥣', category: 'sauces', aliases: ['майонезный соус', 'майо'], tags: ['соус', 'салат'] },
  { id: 'mustard', name: 'Горчица', emoji: '🌭', category: 'sauces', aliases: ['горчичный соус'], tags: ['соус'] },
  { id: 'vinegar', name: 'Уксус', emoji: '🍶', category: 'sauces', aliases: ['столовый уксус', 'яблочный уксус'], tags: ['маринад', 'заправка'] },
  { id: 'honey', name: 'Мёд', emoji: '🍯', category: 'sweets', aliases: ['мед'], tags: ['десерт', 'завтрак'] },
  { id: 'peanut_butter', name: 'Арахисовая паста', emoji: '🥜', category: 'sweets', aliases: ['паста арахисовая', 'peanut butter'], tags: ['бутерброд', 'завтрак'] },
  { id: 'nuts', name: 'Орехи', emoji: '🥜', category: 'sweets', aliases: ['грецкие орехи', 'миндаль', 'фундук', 'кешью', 'семечки'], tags: ['перекус', 'салат', 'десерт'] },
  { id: 'raisins', name: 'Изюм', emoji: '🍇', category: 'sweets', aliases: ['сушёный виноград', 'кишмиш'], tags: ['выпечка', 'каша', 'десерт'] },
  { id: 'sesame', name: 'Кунжут', emoji: '🌾', category: 'sweets', aliases: ['семена кунжута', 'кунжутное семя'], tags: ['посыпка', 'азиатское'] },
  { id: 'broth_cube', name: 'Бульонный кубик', emoji: '🧂', category: 'sauces', aliases: ['бульон', 'кубик бульонный', 'приправа бульон'], tags: ['суп', 'запас'], stock: true },
  { id: 'coconut_milk', name: 'Кокосовое молоко', emoji: '🥥', category: 'sauces', aliases: ['кокосовые сливки', 'молоко кокосовое'], tags: ['карри', 'азиатское', 'запас'], stock: true },
  { id: 'chocolate', name: 'Шоколад', emoji: '🍫', category: 'sweets', aliases: ['тёмный шоколад', 'плитка шоколада'], tags: ['десерт', 'перекус'] },
  { id: 'cocoa', name: 'Какао', emoji: '🍫', category: 'sweets', aliases: ['какао-порошок', 'порошок какао'], tags: ['выпечка', 'напиток'] },
  { id: 'salt', name: 'Соль', emoji: '🧂', category: 'sauces', pantry: true, aliases: ['поваренная соль'], tags: ['база'] },
  { id: 'pepper', name: 'Перец чёрный', emoji: '🌶️', category: 'sauces', pantry: true, aliases: ['чёрный перец', 'перец молотый'], tags: ['база'] },
  { id: 'oil', name: 'Масло растительное', emoji: '🫒', category: 'sauces', pantry: true, aliases: ['растительное масло', 'подсолнечное масло', 'оливковое масло'], tags: ['база'] },
  { id: 'sugar', name: 'Сахар', emoji: '🍬', category: 'sweets', pantry: true, aliases: ['сахарный песок', 'сахар-песок'], tags: ['база'] },
  { id: 'spices', name: 'Специи', emoji: '🧂', category: 'sauces', pantry: true, aliases: ['приправы', 'паприка', 'куркума', 'лавровый лист', 'орегано'], tags: ['база'] },

  // ---------- Напитки и полуфабрикаты ----------
  { id: 'bottled_water', name: 'Вода питьевая', emoji: '💧', category: 'drinks', aliases: ['бутилированная вода', 'вода в бутылках', 'запас воды', 'питьевая вода'], tags: ['запас', 'вода'], stock: true, waterSource: true },
  { id: 'mineral_water', name: 'Минеральная вода', emoji: '💦', category: 'drinks', aliases: ['минералка', 'газированная вода'], tags: ['напиток', 'запас'], stock: true, waterSource: true },
  { id: 'juice', name: 'Сок', emoji: '🧃', category: 'drinks', aliases: ['сок фруктовый', 'нектар'], tags: ['напиток'] },
  { id: 'lemonade', name: 'Лимонад', emoji: '🥤', category: 'drinks', aliases: ['сладкая газировка', 'газированный напиток'], tags: ['напиток'] },
  { id: 'tea', name: 'Чай', emoji: '🍵', category: 'drinks', aliases: ['чайный пакетик', 'чёрный чай', 'зелёный чай'], tags: ['напиток', 'запас'], stock: true },
  { id: 'coffee', name: 'Кофе', emoji: '☕', category: 'drinks', aliases: ['растворимый кофе', 'кофе молотый'], tags: ['напиток', 'запас'], stock: true },
  { id: 'frozen_veg', name: 'Овощная смесь', emoji: '🥦', category: 'frozen', aliases: ['замороженные овощи', 'овощи заморозка', 'овощная смесь'], tags: ['заморозка', 'полуфабрикат'] },
  { id: 'frozen_dumplings', name: 'Пельмени', emoji: '🥟', category: 'frozen', aliases: ['замороженные пельмени', 'вареники', 'пельмени замороженные'], tags: ['заморозка', 'полуфабрикат', 'быстро'] },
  { id: 'frozen_berries', name: 'Замороженные ягоды', emoji: '🫐', category: 'frozen', aliases: ['ягоды заморозка', 'замороженная клубника'], tags: ['заморозка', 'смузи'] },
  { id: 'ice_cream', name: 'Мороженое', emoji: '🍨', category: 'frozen', aliases: ['пломбир', 'мороженое сливочное'], tags: ['десерт', 'заморозка'] },
  { id: 'frozen_pizza', name: 'Замороженная пицца', emoji: '🍕', category: 'frozen', aliases: ['пицца замороженная', 'полуфабрикат пицца'], tags: ['полуфабрикат', 'быстро'] },
  { id: 'instant_noodles', name: 'Лапша быстрого приготовления', emoji: '🍜', category: 'frozen', aliases: ['бомж-пакет', 'лапша в стакане', 'инстант-лапша'], tags: ['запас', 'полуфабрикат', 'быстро'], stock: true },
];

/**
 * Дополняем базовый каталог информацией о КБЖУ, хранении и описании.
 * Если для продукта нет отдельной записи, берём нейтральный текст категории.
 */
export const INGREDIENTS = [...BASE_INGREDIENTS, ...EXTRA_PRODUCTS].map(
  (ingredient) => {
    const extra = PRODUCT_INFO[ingredient.id] ?? {};
    const units = PRODUCT_UNITS[ingredient.id] ?? {};
    const merged = {
      ...ingredient,
      ...extra,
      ...units,
      storage:
        extra.storage ||
        ingredient.storage ||
        CATEGORY_STORAGE[ingredient.category] ||
        'Храните согласно сроку на упаковке.',
      description:
        extra.description ||
        ingredient.description ||
        CATEGORY_DESCRIPTION[ingredient.category] ||
        'Информация о продукте.',
    };
    merged.emoji = productEmoji(merged);
    return merged;
  },
);

export const INGREDIENT_BY_ID = Object.fromEntries(
  INGREDIENTS.map((ingredient) => [ingredient.id, ingredient]),
);

export const CATEGORY_BY_ID = Object.fromEntries(
  CATEGORIES.map((category) => [category.id, category]),
);

/** Скрытые базовые дубли не показываются в каталоге и выборе. */
export function isHiddenBaseProduct(id) {
  return Object.prototype.hasOwnProperty.call(HIDDEN_BASE_PRODUCTS, id);
}

export function hiddenBaseFamilies(id) {
  return HIDDEN_BASE_PRODUCTS[id]?.families ?? [];
}

/** Продукты, которые показываем в выборе (без кладовки и скрытых дублей). */
export const SELECTABLE_INGREDIENTS = INGREDIENTS.filter(
  (ingredient) =>
    !ingredient.pantry && !isHiddenBaseProduct(ingredient.id),
);

/** Полный каталог: видимые встроенные продукты + продукты пользователя. */
export function getIngredientCatalog(customProducts = []) {
  return [
    ...INGREDIENTS.filter((ingredient) => !isHiddenBaseProduct(ingredient.id)),
    ...customProducts,
  ];
}

/** Каталог, доступный для выбора на шаге продуктов. */
export function getSelectableIngredients(customProducts = []) {
  return getIngredientCatalog(customProducts).filter(
    (ingredient) => !ingredient.pantry,
  );
}

/**
 * Ищет выбираемый продукт, который может заменить скрытый базовый id.
 * Например, старый выбор «Помидор» превращается в «Томаты черри».
 */
export function resolveHiddenProduct(id, customProducts = []) {
  if (!isHiddenBaseProduct(id)) {
    return INGREDIENT_BY_ID[id] ?? null;
  }
  const families = new Set(hiddenBaseFamilies(id));
  const catalog = getSelectableIngredients(customProducts);
  return (
    catalog.find(
      (ingredient) =>
        ingredient.variationGroup && families.has(ingredient.variationGroup),
    ) ??
    catalog.find((ingredient) => families.has(ingredient.id)) ??
    null
  );
}

/**
 * Превращает сохранённый старый выбор в видимый продукт каталога.
 * Возвращает исходный id, если он не скрытый.
 */
export function resolveSelectedProductId(id, customProducts = []) {
  if (!isHiddenBaseProduct(id)) return id;
  return resolveHiddenProduct(id, customProducts)?.id ?? null;
}

export function buildIngredientMap(customProducts = []) {
  const map = { ...INGREDIENT_BY_ID };
  for (const product of customProducts) {
    if (product?.id) map[product.id] = product;
  }
  return map;
}
