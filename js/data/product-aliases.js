/**
 * Скрытые базовые продукты-дубли.
 *
 * В каталоге остаются поколения вариантов (например, «Томаты черри»,
 * «Томаты розовые» и т. д.). Старый базовый id «tomato» больше не
 * показывается отдельной карточкой, но продолжает работать внутри
 * рецептов и сохранённых выборов.
 *
 * families — семейства вариантов, которые могут закрыть этот продукт.
 * Замену для старого выбора ищем в первом подходящем семействе.
 */
export const HIDDEN_BASE_PRODUCTS = {
  // Овощи и зелень
  tomato: { families: ['veg_tomatoes'] },
  cucumber: { families: ['veg_cucumbers'] },
  bell_pepper: { families: ['veg_sweet_peppers'] },
  chili: { families: ['veg_hot_peppers'] },
  onion: { families: ['veg_onions'] },
  carrot: { families: ['veg_carrots'] },
  beet: { families: ['veg_beets'] },
  potato: { families: ['veg_potatoes'] },
  cabbage: { families: ['veg_cabbage'] },
  zucchini: { families: ['veg_zucchini'] },
  pumpkin: { families: ['veg_pumpkin'] },
  eggplant: { families: ['veg_eggplant'] },
  celery: { families: ['veg_celery'] },
  spinach: { families: ['veg_leafy_greens'] },
  lettuce: { families: ['veg_salad_leaves'] },
  mushroom: { families: ['veg_mushrooms'] },

  // Фрукты и ягоды
  apple: { families: ['fruit_apples'] },
  pear: { families: ['fruit_pears'] },
  orange: { families: ['fruit_citrus_sweet'] },
  lemon: { families: ['fruit_citrus_sour'] },
  berries: { families: ['fruit_berries_garden', 'fruit_berries_wild'] },
  grapes: { families: ['fruit_grapes'] },
  peach: { families: ['fruit_peaches'] },
  plum: { families: ['fruit_plums'] },
  mango: { families: ['fruit_mango'] },
  avocado: { families: ['fruit_avocado'] },
  melon: { families: ['fruit_melons'] },

  // Мясо, птица, рыба и морепродукты
  chicken_fillet: { families: ['protein_chicken_breast'] },
  chicken_thigh: { families: ['protein_chicken_thigh'] },
  fish_fillet: {
    families: ['protein_fish_white', 'protein_fish_red', 'protein_fish_small'],
  },
  salmon: { families: ['protein_fish_red'] },
  herring: { families: ['protein_fish_small'] },
  shrimp: { families: ['protein_shrimp'] },
  squid: { families: ['protein_shellfish'] },

  // Молочные продукты
  milk: { families: ['dairy_milk'] },
  butter: { families: ['dairy_butter'] },
  cheese: {
    families: ['dairy_cheese_hard', 'dairy_cheese_soft', 'dairy_cheese_blue'],
  },
  sour_cream: { families: ['dairy_sour_cream'] },
  yogurt: { families: ['dairy_yogurt'] },
  cottage_cheese: { families: ['dairy_cottage'] },
  kefir: { families: ['dairy_kefir'] },
  cream: { families: ['dairy_cream'] },

  // Крупы, макароны, бобовые
  rice: { families: ['grains_rice'] },
  buckwheat: { families: ['grains_buckwheat'] },
  pasta: { families: ['grains_pasta'] },
  oatmeal: { families: ['grains_flakes'] },
  flour: { families: ['grains_flour'] },
  lentils: { families: ['grains_lentils'] },
  beans: { families: ['grains_beans'] },
  bulgur: { families: ['grains_bulgur'] },
  noodles: { families: ['grains_noodles'] },

  // Хлеб и выпечка
  bread: { families: ['bakery_bread'] },

  // Консервы и соленья
  canned_tomato: { families: ['canned_tomatoes'] },
  tomato_paste: { families: ['canned_tomato_products'] },
  olives: { families: ['canned_olives'] },
  jam: { families: ['canned_jam'] },
  canned_corn: { families: ['canned_corn'] },
  canned_beans: { families: ['canned_beans'] },
  canned_fish: { families: ['canned_fish'] },
  canned_meat: { families: ['canned_stew'] },
  canned_mushrooms: { families: ['canned_mushrooms'] },
  pickles: { families: ['canned_pickled_cucumbers'] },

  // Бакалея и сладости
  honey: { families: ['grocery_honey'] },
  nuts: { families: ['grocery_nuts', 'grocery_seeds'] },
  chocolate: { families: ['grocery_chocolate'] },

  // Заморозка и полуфабрикаты
  frozen_veg: { families: ['frozen_vegetables'] },
  frozen_dumplings: { families: ['frozen_pelmeni'] },
  frozen_berries: { families: ['frozen_berries'] },
  ice_cream: { families: ['frozen_ice_cream'] },
};
