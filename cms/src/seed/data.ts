export type SeedVariant = {
  name: string
  sku: string
  priceCentavos: number
  stock: number
  options?: Array<{ name: string; value: string }>
}

export type SeedProduct = {
  title: string
  slug: string
  description: string
  category: string
  brand: string
  priceCentavos: number
  compareAtCentavos?: number
  tags: string[]
  variants: SeedVariant[]
}

export const categories = [
  { title: 'Home & Living', slug: 'home-living', description: 'Warm, practical pieces for Philippine homes.' },
  { title: 'Kitchen & Dining', slug: 'kitchen-dining', description: 'Everyday tableware and cooking tools.' },
  { title: 'Accessories', slug: 'accessories', description: 'Small pieces made by local artisans.' },
]

export const brands = [
  { name: 'Tahanan Studio', slug: 'tahanan-studio' },
  { name: 'Likhang Bahay', slug: 'likhang-bahay' },
  { name: 'Ani Goods', slug: 'ani-goods' },
]

export const products: SeedProduct[] = [
  {
    title: 'Abaca Market Basket',
    slug: 'abaca-market-basket',
    description: 'Handwoven abaca basket with leather handles. Fits a week of market runs.',
    category: 'home-living',
    brand: 'likhang-bahay',
    priceCentavos: 185000,
    compareAtCentavos: 220000,
    tags: ['abaca', 'basket', 'market', 'woven', 'regalo', 'pangregalo'],
    variants: [
      { name: 'Natural', sku: 'BAS-NAT', priceCentavos: 185000, stock: 12, options: [{ name: 'Color', value: 'Natural' }] },
      { name: 'Black', sku: 'BAS-BLK', priceCentavos: 195000, stock: 6, options: [{ name: 'Color', value: 'Black' }] },
    ],
  },
  {
    title: 'Capiz Shell Pendant Lamp',
    slug: 'capiz-pendant-lamp',
    description: 'Soft capiz shell pendant that throws a warm, diffused light.',
    category: 'home-living',
    brand: 'tahanan-studio',
    priceCentavos: 345000,
    tags: ['capiz', 'lamp', 'lighting', 'pendant', 'ilaw'],
    variants: [
      { name: 'Round', sku: 'LMP-RND', priceCentavos: 345000, stock: 4 },
      { name: 'Dome', sku: 'LMP-DOM', priceCentavos: 375000, stock: 3 },
    ],
  },
  {
    title: 'Woven Rattan Stool',
    slug: 'woven-rattan-stool',
    description: 'Low rattan stool for the sala or the garden. Light enough to move around.',
    category: 'home-living',
    brand: 'likhang-bahay',
    priceCentavos: 450000,
    tags: ['rattan', 'stool', 'furniture', 'upuan', 'matibay'],
    variants: [{ name: 'Natural', sku: 'STL-NAT', priceCentavos: 450000, stock: 5 }],
  },
  {
    title: 'Linen Throw Blanket',
    slug: 'linen-throw-blanket',
    description: 'Breathable washed linen throw for air-conditioned evenings.',
    category: 'home-living',
    brand: 'ani-goods',
    priceCentavos: 265000,
    tags: ['linen', 'blanket', 'throw', 'kumot'],
    variants: [
      { name: 'Sand', sku: 'THR-SND', priceCentavos: 265000, stock: 9 },
      { name: 'Moss', sku: 'THR-MOS', priceCentavos: 265000, stock: 7 },
    ],
  },
  {
    title: 'Hand-thrown Ceramic Mug',
    slug: 'ceramic-mug',
    description: 'Stoneware mug with a soft matte glaze. Holds 350 ml.',
    category: 'kitchen-dining',
    brand: 'tahanan-studio',
    priceCentavos: 62000,
    tags: ['ceramic', 'mug', 'coffee', 'stoneware', 'baso'],
    variants: [
      { name: 'Oat', sku: 'MUG-OAT', priceCentavos: 62000, stock: 24 },
      { name: 'Charcoal', sku: 'MUG-CHR', priceCentavos: 62000, stock: 18 },
    ],
  },
  {
    title: 'Coconut Serving Bowl',
    slug: 'coconut-serving-bowl',
    description: 'Polished coconut shell bowl for fruits, salads, or keys by the door.',
    category: 'kitchen-dining',
    brand: 'ani-goods',
    priceCentavos: 48000,
    tags: ['coconut', 'bowl', 'serving', 'plato'],
    variants: [{ name: 'Natural', sku: 'BWL-COC', priceCentavos: 48000, stock: 20 }],
  },
  {
    title: 'Bamboo Utensil Set',
    slug: 'bamboo-utensil-set',
    description: 'Five-piece bamboo serving set, finished with food-safe oil.',
    category: 'kitchen-dining',
    brand: 'ani-goods',
    priceCentavos: 39000,
    tags: ['bamboo', 'utensils', 'zero-waste', 'sulit', 'mura'],
    variants: [{ name: 'Set of 5', sku: 'UTN-SET5', priceCentavos: 39000, stock: 30 }],
  },
  {
    title: 'Acacia Wood Serving Tray',
    slug: 'acacia-serving-tray',
    description: 'Solid acacia tray with cutout handles. Great for merienda.',
    category: 'kitchen-dining',
    brand: 'tahanan-studio',
    priceCentavos: 128000,
    tags: ['acacia', 'tray', 'wood', 'matibay'],
    variants: [
      { name: 'Small', sku: 'TRY-S', priceCentavos: 128000, stock: 8 },
      { name: 'Large', sku: 'TRY-L', priceCentavos: 168000, stock: 4 },
    ],
  },
  {
    title: 'Bayong Tote',
    slug: 'bayong-tote',
    description: 'Everyday bayong tote with a cotton lining and inner pocket.',
    category: 'accessories',
    brand: 'likhang-bahay',
    priceCentavos: 95000,
    tags: ['bayong', 'tote', 'bag', 'sulit', 'mura'],
    variants: [
      { name: 'Natural', sku: 'TOT-NAT', priceCentavos: 95000, stock: 14 },
      { name: 'Stripe', sku: 'TOT-STR', priceCentavos: 105000, stock: 8 },
    ],
  },
  {
    title: 'Capiz Shell Earrings',
    slug: 'capiz-earrings',
    description: 'Lightweight capiz drop earrings on hypoallergenic hooks.',
    category: 'accessories',
    brand: 'tahanan-studio',
    priceCentavos: 35000,
    tags: ['capiz', 'earrings', 'jewelry', 'sulit', 'mura'],
    variants: [
      { name: 'Pearl', sku: 'EAR-PRL', priceCentavos: 35000, stock: 22 },
      { name: 'Amber', sku: 'EAR-AMB', priceCentavos: 35000, stock: 15 },
    ],
  },
  {
    title: 'Sampaguita Soy Candle',
    slug: 'sampaguita-candle',
    description: 'Soy wax candle with a clean sampaguita scent. 40-hour burn time.',
    category: 'home-living',
    brand: 'ani-goods',
    priceCentavos: 85000,
    tags: ['candle', 'sampaguita', 'soy', 'kandila'],
    variants: [{ name: '200 g', sku: 'CND-SMP', priceCentavos: 85000, stock: 25 }],
  },
  {
    title: 'Woven Placemat Set',
    slug: 'woven-placemat-set',
    description: 'Set of four pandan placemats, rolled and tied with abaca twine.',
    category: 'kitchen-dining',
    brand: 'likhang-bahay',
    priceCentavos: 72000,
    tags: ['pandan', 'placemat', 'table', 'mesa', 'sulit', 'mura'],
    variants: [
      { name: 'Set of 4', sku: 'PLC-4', priceCentavos: 72000, stock: 16 },
      { name: 'Set of 6', sku: 'PLC-6', priceCentavos: 98000, stock: 9 },
    ],
  },
]
