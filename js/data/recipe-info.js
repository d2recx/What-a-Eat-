/**
 * Дополнительная информация о рецептах: пищевая ценность, вес порции,
 * условия хранения и необязательное изображение.
 *
 * nutritionPer100g — КБЖУ на 100 г готового блюда (справочно, приблизительно).
 * portionWeight — вес одной порции в граммах.
 * storage — как хранить готовое блюдо.
 * image — путь к картинке; если пусто, интерфейс рисует градиент с эмодзи.
 *
 * Значения не заменяют консультацию врача или диетолога.
 */
export const RECIPE_INFO = {
  yogurt_bowl: {
    nutritionPer100g: { kcal: 150, protein: 4.5, fat: 7, carbs: 18 },
    portionWeight: 360,
    storage: 'В холодильнике до 2 суток. Орехи добавляйте перед едой.',
  },
  peanut_sandwich: {
    nutritionPer100g: { kcal: 280, protein: 9, fat: 12, carbs: 36 },
    portionWeight: 210,
    storage: 'Собирайте перед едой: хлеб быстро размокает.',
  },
  fruit_salad: {
    nutritionPer100g: { kcal: 80, protein: 2, fat: 1.5, carbs: 16 },
    portionWeight: 300,
    storage: 'В холодильнике до 1 суток. Банан лучше добавить перед подачей.',
  },
  greek_salad: {
    nutritionPer100g: { kcal: 150, protein: 6, fat: 12, carbs: 4 },
    portionWeight: 260,
    storage: 'В холодильнике до 1 суток. Заправляйте перед подачей.',
  },
  berry_smoothie: {
    nutritionPer100g: { kcal: 75, protein: 2.5, fat: 1.5, carbs: 14 },
    portionWeight: 480,
    storage: 'Сразу после приготовления: свежий смузи вкуснее.',
  },
  mug_omelet: {
    nutritionPer100g: { kcal: 160, protein: 10, fat: 11, carbs: 4 },
    portionWeight: 200,
    storage: 'В холодильнике до 1 суток. Разогрейте в микроволновке.',
  },
  oatmeal_banana: {
    nutritionPer100g: { kcal: 120, protein: 3.8, fat: 4.5, carbs: 17 },
    portionWeight: 400,
    storage: 'В холодильнике до 2 суток. Разогрейте с ложкой молока.',
  },
  fried_eggs_tomato: {
    nutritionPer100g: { kcal: 170, protein: 8, fat: 11, carbs: 10 },
    portionWeight: 360,
    storage: 'Лучше сразу: яичница вкуснее свежей. В холодильнике до 1 суток.',
  },
  cheese_omelet: {
    nutritionPer100g: { kcal: 180, protein: 12, fat: 13, carbs: 3 },
    portionWeight: 180,
    storage: 'В холодильнике до 1 суток. Разогревайте на слабом огне.',
  },
  syrniki: {
    nutritionPer100g: { kcal: 230, protein: 14, fat: 10, carbs: 22 },
    portionWeight: 290,
    storage: 'В холодильнике до 2 суток. Разогрейте на сухой сковороде.',
  },
  avocado_toast: {
    nutritionPer100g: { kcal: 220, protein: 7, fat: 15, carbs: 17 },
    portionWeight: 310,
    storage: 'Собирайте перед едой: авокадо темнеет на воздухе.',
  },
  shakshuka: {
    nutritionPer100g: { kcal: 95, protein: 5, fat: 5, carbs: 7 },
    portionWeight: 520,
    storage: 'В холодильнике до 2 суток. Разогрейте под крышкой.',
  },
  garlic_croutons: {
    nutritionPer100g: { kcal: 330, protein: 12, fat: 17, carbs: 33 },
    portionWeight: 130,
    storage: 'В бумажном пакете до 2 суток, иначе размякнут.',
  },
  pasta_tomato: {
    nutritionPer100g: { kcal: 130, protein: 5, fat: 4, carbs: 19 },
    portionWeight: 390,
    storage: 'В холодильнике до 2 суток. Разогрейте с ложкой воды.',
  },
  sausages_pasta: {
    nutritionPer100g: { kcal: 240, protein: 9, fat: 11, carbs: 27 },
    portionWeight: 250,
    storage: 'В холодильнике до 2 суток. Разогрейте до горячего состояния.',
  },
  dumplings: {
    nutritionPer100g: { kcal: 230, protein: 9, fat: 11, carbs: 26 },
    portionWeight: 280,
    storage: 'В холодильнике до 2 суток. Лучше разогреть на пару или в микроволновке.',
  },
  fried_rice: {
    nutritionPer100g: { kcal: 170, protein: 6, fat: 6, carbs: 24 },
    portionWeight: 260,
    storage: 'В холодильнике до 2 суток. Разогрейте на сковороде.',
  },
  buckwheat_mushrooms: {
    nutritionPer100g: { kcal: 140, protein: 5, fat: 5, carbs: 20 },
    portionWeight: 290,
    storage: 'В холодильнике до 3 суток. Разогрейте с маслом.',
  },
  chicken_soup: {
    nutritionPer100g: { kcal: 55, protein: 5, fat: 1.5, carbs: 6 },
    portionWeight: 310,
    storage: 'В холодильнике до 3 суток. Прокипятите перед подачей.',
  },
  lentil_soup: {
    nutritionPer100g: { kcal: 95, protein: 5, fat: 3, carbs: 13 },
    portionWeight: 250,
    storage: 'В холодильнике до 3 суток. Суп густеет — добавьте воды.',
  },
  oven_chicken_veg: {
    nutritionPer100g: { kcal: 130, protein: 8, fat: 5, carbs: 13 },
    portionWeight: 570,
    storage: 'В холодильнике до 3 суток. Разогрейте в духовке или микроволновке.',
  },
  baked_fish: {
    nutritionPer100g: { kcal: 130, protein: 16, fat: 6, carbs: 3 },
    portionWeight: 280,
    storage: 'В холодильнике до 2 суток. Не разогревайте слишком долго.',
  },
  pilaf: {
    nutritionPer100g: { kcal: 150, protein: 9, fat: 5, carbs: 18 },
    portionWeight: 290,
    storage: 'В холодильнике до 3 суток. Разогрейте под крышкой.',
  },
  multicooker_chicken_buckwheat: {
    nutritionPer100g: { kcal: 150, protein: 10, fat: 6, carbs: 14 },
    portionWeight: 310,
    storage: 'В холодильнике до 3 суток. Разогрейте в микроволновке.',
  },
  cottage_bake: {
    nutritionPer100g: { kcal: 190, protein: 13, fat: 8, carbs: 18 },
    portionWeight: 210,
    storage: 'В холодильнике до 3 суток. Подавайте тёплой или холодной.',
  },
  canned_fish_toast: {
    nutritionPer100g: { kcal: 230, protein: 14, fat: 13, carbs: 14 },
    portionWeight: 240,
    storage: 'Собирайте перед едой. Начинку храните в холодильнике до 1 суток.',
  },
  bean_corn_salad: {
    nutritionPer100g: { kcal: 120, protein: 5, fat: 4, carbs: 17 },
    portionWeight: 300,
    storage: 'В холодильнике до 2 суток. Перемешайте перед подачей.',
  },
  lavash_roll: {
    nutritionPer100g: { kcal: 230, protein: 12, fat: 12, carbs: 20 },
    portionWeight: 250,
    storage: 'В холодильнике до 1 суток, заверните в плёнку.',
  },
  overnight_oats: {
    nutritionPer100g: { kcal: 110, protein: 4, fat: 3.5, carbs: 15 },
    portionWeight: 270,
    storage: 'В холодильнике до 2 суток. Перед едой перемешайте.',
  },
  couscous_apple: {
    nutritionPer100g: { kcal: 160, protein: 4, fat: 1, carbs: 34 },
    portionWeight: 200,
    storage: 'В холодильнике до 2 суток. Разогрейте или ешьте холодным.',
  },
  chickpea_curry: {
    nutritionPer100g: { kcal: 150, protein: 5, fat: 7, carbs: 18 },
    portionWeight: 370,
    storage: 'В холодильнике до 3 суток. Разогрейте на слабом огне.',
  },
  pumpkin_soup: {
    nutritionPer100g: { kcal: 60, protein: 2, fat: 3, carbs: 8 },
    portionWeight: 340,
    storage: 'В холодильнике до 3 суток. Разогрейте и перемешайте.',
  },
  shrimp_pasta: {
    nutritionPer100g: { kcal: 120, protein: 8, fat: 4, carbs: 14 },
    portionWeight: 410,
    storage: 'В холодильнике до 1 суток. Креветки не разогревайте дважды.',
  },
  eggplant_bake: {
    nutritionPer100g: { kcal: 110, protein: 6, fat: 7, carbs: 7 },
    portionWeight: 370,
    storage: 'В холодильнике до 3 суток. Разогрейте в духовке.',
  },
  instant_noodle_soup: {
    nutritionPer100g: { kcal: 130, protein: 4, fat: 5.5, carbs: 17 },
    portionWeight: 350,
    storage: 'Сразу после приготовления: лапша быстро разбухает.',
  },
};
