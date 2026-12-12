/**
 * Sindibad menu — copied from the menu screens in the restaurant (Dec 2026).
 * Prices are in CAD dollars, before tax. This one file is used by both the Order page and the
 * payment function (api/checkout.ts), so the price charged is always the price shown here.
 */

export interface MenuOptionChoice { id: string; label: string; price?: number }
export interface MenuOption {
  id: string
  label: string
  /** 'one' = pick exactly one; 'extras' = any number of each, each with its own price */
  kind: 'one' | 'extras'
  choices: MenuOptionChoice[]
}
export interface MenuItem {
  id: string
  name: string
  price: number
  description?: string
  /** photo on the card; defaults to assets/menu/<id>.webp — replace that file to change it */
  image?: string
  options?: MenuOption[]
}
export interface MenuCategory { id: string; title: string; note?: string; items: MenuItem[] }

const skewerExtras: MenuOption = {
  id: 'add-skewer',
  label: 'Add a skewer to your platter',
  kind: 'extras',
  choices: [
    { id: 'beef-skewer', label: 'Beef skewer', price: 4.99 },
    { id: 'shish-skewer', label: 'Shish tawook skewer', price: 5.99 },
    { id: 'tenderloin-skewer', label: 'Tenderloin skewer', price: 7.99 },
    { id: 'marinated-veggies', label: 'Marinated veggies', price: 5.99 },
  ],
}
const combo: MenuOption = {
  id: 'combo',
  label: 'Make it a combo',
  kind: 'one',
  choices: [
    { id: 'no-combo', label: 'Burger only' },
    { id: 'combo', label: 'Add fries & a drink', price: 5.99 },
  ],
}

export const menu: MenuCategory[] = [
  {
    id: 'platters',
    title: 'Platters',
    note: 'Your chosen protein served on rice with marinated veggies, garlic potatoes, garlic sauce and tahini.',
    items: [
      { id: 'half-chicken-platter', name: 'Half Chicken Platter', price: 24.99, options: [skewerExtras] },
      { id: 'chicken-shish-tawook', name: 'Chicken Shish Tawook', price: 18.99, options: [skewerExtras] },
      { id: 'beef-kebab-platter', name: 'Beef Kebab Platter', price: 18.99, options: [skewerExtras] },
      { id: 'beef-tenderloin', name: 'Beef Tenderloin', price: 22.99, options: [skewerExtras] },
      { id: 'chicken-shawarma-platter', name: 'Chicken Shawarma', price: 17.99, options: [skewerExtras] },
      { id: 'mix-platter', name: 'Mix Platter', price: 18.99, options: [skewerExtras] },
      { id: 'sindibad-special-platter', name: 'Sindibad Special Platter', price: 24.99, description: 'Kebab, shish & tenderloin', options: [skewerExtras] },
      { id: 'falafel-platter', name: 'Veg. Falafel Platter', price: 15.99, options: [skewerExtras] },
      { id: 'lamb-mandi', name: 'Lamb Mandi', price: 22.99 },
    ],
  },
  {
    id: 'family',
    title: 'Family Meals',
    note: 'Comes with rice, garlic potatoes, BBQ veggies, pickles, turnips, hummus and garlic.',
    items: [
      { id: 'family-beef-kebab', name: 'The Family Beef Kebab', price: 69.99, description: '8 beef kebab skewers' },
      { id: 'family-chicken-shish', name: 'The Family Chicken Shish', price: 69.99, description: '8 shish tawook skewers' },
      { id: 'sindibad-grill-mix', name: 'Sindibad Grill Mix', price: 69.99, description: '2 kebab · 2 shish · 2 tenderloin' },
      { id: 'mix-shish-kebab', name: 'Mix Shish & Beef Kebab', price: 69.99, description: '4 kebab · 4 shish tawook' },
      { id: 'family-shawarma', name: 'The Family Shawarma', price: 69.99, description: 'Grilled chicken shawarma' },
      { id: 'veggie-family', name: 'The Veggie Family', price: 54.99, description: '16 falafel & grilled veggies' },
      { id: 'big-family-mix', name: 'The Big Family Mix Grill', price: 89.99, description: '4 kebab · 4 shish · 4 tenderloin' },
      { id: 'full-chicken', name: 'Full Chicken', price: 44.99 },
    ],
  },
  {
    id: 'wraps',
    title: 'Wraps',
    items: [
      { id: 'chicken-shawarma-wrap', name: 'Chicken Shawarma Wrap', price: 11.99 },
      { id: 'beef-kebab-wrap', name: 'Beef Kebab Wrap', price: 11.99 },
      { id: 'shish-tawook-wrap', name: 'Shish Tawook Wrap', price: 11.99 },
      { id: 'beef-tenderloin-wrap', name: 'Beef Tenderloin Wrap', price: 12.99 },
      { id: 'falafel-wrap', name: 'Falafel Wrap', price: 9.99 },
      {
        id: 'chefs-special-wrap', name: "Chef's Special Wrap", price: 13.99,
        description: 'Kebab or shish + special sauce',
        options: [{ id: 'protein', label: 'Choose your protein', kind: 'one', choices: [{ id: 'beef-kebab', label: 'Beef kebab' }, { id: 'shish-tawook', label: 'Chicken shish tawook' }] }],
      },
    ],
  },
  {
    id: 'special',
    title: '$9.99 Special',
    note: 'Served with rice, fries or half-and-half, your choice of protein, garlic sauce and Sindibad sauce.',
    items: [
      {
        id: 'special-999', name: '$9.99 Special', price: 9.99,
        options: [
          { id: 'base', label: 'Served with', kind: 'one', choices: [{ id: 'rice', label: 'Rice' }, { id: 'fries', label: 'Fries' }, { id: 'half', label: 'Half rice, half fries' }] },
          // PLACEHOLDER proteins — confirm the list with the restaurant
          { id: 'protein', label: 'Choose your protein', kind: 'one', choices: [{ id: 'shish-tawook', label: 'Chicken shish tawook' }, { id: 'beef-kebab', label: 'Beef kebab' }, { id: 'chicken-shawarma', label: 'Chicken shawarma' }] },
        ],
      },
    ],
  },
  {
    id: 'burgers',
    title: 'Burgers',
    items: [
      { id: 'chicken-burger', name: 'Chicken Burger', price: 8.99, options: [combo] },
      { id: 'smashed-beef-burger', name: 'Smashed Beef Burger', price: 9.99, options: [combo] },
      { id: 'veggie-burger', name: 'Veggie Burger', price: 8.99, options: [combo] },
    ],
  },
  {
    id: 'appetizers',
    title: 'Appetizers',
    items: [
      { id: 'kebbeh', name: 'Kebbeh', price: 2.99 },
      { id: 'falafel-5', name: 'Falafel (5 pcs)', price: 5.99 },
      { id: 'garlic-potatoes', name: 'Garlic Potatoes', price: 5.99 },
      { id: 'hummus', name: 'Hummus', price: 7.99 },
      { id: 'garlic-dip', name: 'Garlic Dip', price: 7.99 },
      { id: 'veg-samboushek', name: 'Veg Samboushek (3 pcs)', price: 5.99 },
      { id: 'meat-samboushek', name: 'Meat Samboushek (3 pcs)', price: 7.99 },
      { id: 'chicken-samboushek', name: 'Chicken Samboushek (3 pcs)', price: 7.99 },
      { id: 'french-fries', name: 'French Fries', price: 5.99 },
      { id: 'classic-poutine', name: 'Classic Poutine', price: 7.99 },
      { id: 'fattoush', name: 'Fattoush Salad', price: 11.99 },
    ],
  },
  {
    id: 'drinks',
    title: 'Drinks',
    items: [
      { id: 'pop', name: 'Can of Pop', price: 1.99 },
      { id: 'arabic-tea-coffee', name: 'Arabic Tea / Coffee', price: 2.99 },
      { id: 'kadak-chai', name: 'Kadak Chai', price: 3.49 },
      { id: 'ayran', name: 'Ayran', price: 3.49 },
      { id: 'barbican', name: 'Barbican', price: 3.49 },
    ],
  },
  {
    id: 'desserts',
    title: 'Desserts',
    items: [
      { id: 'baklava-3', name: 'Baklava (3 pcs)', price: 5.99 },
      { id: 'kunafa', name: 'Kunafa', price: 9.99 },
    ],
  },
]

export const allItems = menu.flatMap((c) => c.items)
export const imageOf = (item: MenuItem) => item.image ?? `assets/menu/${item.id}.webp`
export const findItem = (id: string) => allItems.find((i) => i.id === id)

/** What the customer picked for one item. One-of options: choice id. Extras: { choiceId: quantity }. */
export type Selection = Record<string, string | Record<string, number>>

export interface PricedLine { unit: number; summary: string; valid: boolean }

/** Unit price and a readable summary for an item + selection. Used by the page and by the payment function. */
export function priceLine(item: MenuItem, sel: Selection = {}): PricedLine {
  let unit = item.price
  const parts: string[] = []
  let valid = true
  for (const opt of item.options ?? []) {
    const v = sel[opt.id]
    if (opt.kind === 'one') {
      const choice = opt.choices.find((c) => c.id === v) ?? opt.choices[0]
      if (v !== undefined && !opt.choices.some((c) => c.id === v)) valid = false
      unit += choice.price ?? 0
      if (!(opt.id === 'combo' && choice.id === 'no-combo')) parts.push(choice.label)
    } else {
      const extras = (typeof v === 'object' && v) || {}
      for (const [cid, qty] of Object.entries(extras)) {
        const choice = opt.choices.find((c) => c.id === cid)
        const n = Math.floor(Number(qty))
        if (!choice || !(n >= 0 && n <= 10)) { valid = false; continue }
        if (n === 0) continue
        unit += (choice.price ?? 0) * n
        parts.push(n > 1 ? `${n} × ${choice.label}` : choice.label)
      }
    }
  }
  return { unit: Math.round(unit * 100) / 100, summary: parts.join(' · '), valid }
}

export const money = (n: number) => `$${n.toFixed(2)}`
