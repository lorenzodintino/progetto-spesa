// Utilità per i test dei componenti: finto server /api e dati di esempio.
import { vi } from 'vitest';

// Sostituisce fetch: registra le chiamate e risponde con handler(url, method, body).
// handler può ritornare { status, body } oppure lanciare un TypeError per simulare l'assenza di rete.
export function fakeServer(handler = () => ({ status: 200, body: { ok: true } })) {
  const calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url, opts = {}) => {
    const method = opts.method ?? 'GET';
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    calls.push({ url, method, body });
    const res = await handler(url, method, body);
    return new Response(JSON.stringify(res.body ?? {}), { status: res.status ?? 200 });
  }));
  return calls;
}

export const offline = () => { throw new TypeError('Failed to fetch'); };

export function listItem(id, name, extra = {}) {
  return {
    id, product_id: id * 10, name, icon: '🛒', quantity: '', status: 'todo',
    category_id: 1, category: 'Frutta', category_icon: '🍎', aisle_order: 10, added_by: 'Anna',
    ...extra,
  };
}

export function me(members = [{ id: 1, name: 'Anna' }]) {
  return {
    user: { id: 1, name: 'Anna', email: 'anna@example.com' },
    households: [{ id: 7, name: 'Casa Rossi', members }],
    activeHouseholdId: 7,
  };
}
