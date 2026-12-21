/** Color families in display order, with the dot shown in the color filter. Same list as cms/src/lib/colors.ts. */
export const COLOR_FAMILIES: Array<{ name: string; swatch: string }> = [
  { name: 'White', swatch: '#ffffff' },
  { name: 'Beige', swatch: '#dccdb4' },
  { name: 'Brown', swatch: '#7a5238' },
  { name: 'Black', swatch: '#1a1a1a' },
  { name: 'Gray', swatch: '#8f8f8f' },
  { name: 'Green', swatch: '#5f7a55' },
  { name: 'Blue', swatch: '#3f6ea8' },
  { name: 'Pink', swatch: '#e6a9ae' },
  { name: 'Red', swatch: '#a8242a' },
  { name: 'Orange', swatch: '#d2691e' },
  { name: 'Yellow', swatch: '#d9ab2b' },
  { name: 'Purple', swatch: '#7d5a86' },
  { name: 'Gold', swatch: 'linear-gradient(135deg,#8f6b2a,#e7cd8b 50%,#a47d35)' },
  { name: 'Silver', swatch: 'linear-gradient(135deg,#8c8e90,#eceded 50%,#9b9d9f)' },
  { name: 'Clear', swatch: 'linear-gradient(135deg,#ffffff 45%,#cfd6d6 46%,#cfd6d6 54%,#ffffff 55%)' },
  { name: 'Multicolor', swatch: 'conic-gradient(#a8242a,#d9ab2b,#5f7a55,#3f6ea8,#7d5a86,#a8242a)' },
]

export function colorSlug(color: string): string {
  return color.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
