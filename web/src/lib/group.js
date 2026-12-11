// Raggruppa gli elementi per reparto, nell'ordine fisso dei reparti.
/**
 * @param {import('./types').ListItem[]} items
 * @returns {{ id: number, name: string | undefined, icon: string | undefined, items: import('./types').ListItem[] }[]}
 */
export function groupByCategory(items) {
  /** @type {Map<number, { id: number, name: string | undefined, icon: string | undefined, items: import('./types').ListItem[] }>} */
  const groups = new Map();
  const sorted = [...items].sort((a, b) => a.aisle_order - b.aisle_order || a.name.localeCompare(b.name, 'it'));
  for (const it of sorted) {
    if (!groups.has(it.category_id)) groups.set(it.category_id, { id: it.category_id, name: it.category, icon: it.category_icon, items: [] });
    groups.get(it.category_id)?.items.push(it);
  }
  return [...groups.values()];
}
