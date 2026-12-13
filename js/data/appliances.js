/**
 * Кухонные приборы.
 * energy: 'gas' — работает от газа, 'electric' — от электричества,
 *   'none' — сам не потребляет энергию (например, обычный чайник на плите).
 * requires — приборы, без которых он не работает. Достаточно любого из списка.
 * icon — id символа из SVG-спрайта в index.html.
 */
export const APPLIANCES = [
  {
    id: 'stove_gas',
    name: 'Газовая плита',
    shortName: 'Газ. плита',
    energy: 'gas',
    icon: 'stove',
    hint: 'Конфорки для жарки и варки',
  },
  {
    id: 'stove_electric',
    name: 'Электрическая плита',
    shortName: 'Электроплита',
    energy: 'electric',
    icon: 'stove',
    hint: 'Конфорки для жарки и варки',
  },
  {
    id: 'oven_gas',
    name: 'Газовая духовка',
    shortName: 'Газ. духовка',
    energy: 'gas',
    icon: 'oven',
    hint: 'Запекание и выпечка',
  },
  {
    id: 'oven_electric',
    name: 'Электрическая духовка',
    shortName: 'Духовка',
    energy: 'electric',
    icon: 'oven',
    hint: 'Запекание и выпечка',
  },
  {
    id: 'microwave',
    name: 'Микроволновка',
    shortName: 'Микроволновка',
    energy: 'electric',
    icon: 'microwave',
    hint: 'Разогрев и быстрые блюда',
  },
  {
    id: 'kettle',
    name: 'Электрочайник',
    shortName: 'Чайник',
    energy: 'electric',
    icon: 'kettle',
    hint: 'Кипяток за пару минут',
  },
  {
    id: 'stovetop_kettle',
    name: 'Обычный чайник',
    shortName: 'Обычный чайник',
    energy: 'none',
    icon: 'kettle',
    hint: 'Кипятится на газовой или электрической плите',
    requires: ['stove_gas', 'stove_electric'],
  },
  {
    id: 'multicooker',
    name: 'Мультиварка',
    shortName: 'Мультиварка',
    energy: 'electric',
    icon: 'multicooker',
    hint: 'Тушит, варит и печёт',
  },
  {
    id: 'blender',
    name: 'Блендер',
    shortName: 'Блендер',
    energy: 'electric',
    icon: 'blender',
    hint: 'Смузи, супы-пюре, тесто',
  },
];

export const APPLIANCE_BY_ID = Object.fromEntries(
  APPLIANCES.map((appliance) => [appliance.id, appliance]),
);

/** Подписи для карточек рецептов, когда в группе несколько альтернатив. */
export function applianceNames(ids) {
  return ids.map((id) => APPLIANCE_BY_ID[id]?.shortName ?? id);
}
