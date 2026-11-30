/** Lower-case, strip accents, expand ß, collapse German digraphs (ue = ü = u), drop punctuation. Used on both sides of a search. */
export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/ae|oe|ue/g, (m) => m[0] as string)
    .replace(/[.,'"()\-/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
