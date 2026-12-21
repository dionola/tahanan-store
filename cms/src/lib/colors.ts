/** Color families used by the color filter. Variants keep their own name ("Sage green") too. */
export const COLOR_FAMILIES = [
  'White', 'Beige', 'Brown', 'Black', 'Gray', 'Green', 'Blue', 'Pink', 'Red', 'Orange', 'Yellow',
  'Purple', 'Gold', 'Silver', 'Clear', 'Multicolor',
] as const

export type ColorFamily = (typeof COLOR_FAMILIES)[number]

/** Words a shopper types that clearly mean a color. Ambiguous ones (rose, sand, clear) are left out. */
const COLOR_WORDS: Record<string, ColorFamily> = {
  white: 'White', beige: 'Beige', brown: 'Brown', black: 'Black', gray: 'Gray', grey: 'Gray',
  green: 'Green', blue: 'Blue', navy: 'Blue', teal: 'Blue', pink: 'Pink', red: 'Red', burgundy: 'Red',
  orange: 'Orange', yellow: 'Yellow', mustard: 'Yellow', purple: 'Purple', gold: 'Gold', silver: 'Silver',
  multicolor: 'Multicolor', multicolored: 'Multicolor',
}

type ColoredVariant = { color?: string | null; colorFamily?: string | null }

/** The color words in a query: "sage green lamp" gives [{ word: 'green', family: 'Green' }]. */
export function queryColors(words: string[]): Array<{ word: string; family: ColorFamily }> {
  return words.flatMap((word) => (COLOR_WORDS[word] ? [{ word, family: COLOR_WORDS[word] }] : []))
}

/** True when the variant is of the asked color, by family ("Green") or by name ("Teal green"). */
export function variantHasColor(
  variant: ColoredVariant,
  color: { word: string; family: ColorFamily },
): boolean {
  if (variant.colorFamily === color.family) return true
  return (variant.color ?? '').toLowerCase().split(/[^a-z]+/).includes(color.word)
}
