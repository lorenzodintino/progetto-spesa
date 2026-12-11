// Tipi dei dati scambiati con il server (usati da svelte-check tramite JSDoc).

export interface Member { id: number; name: string }
export interface Household { id: number; name: string; members: Member[] }
export interface User { id: number; name: string; email: string }
export interface Me { user: User; households: Household[]; activeHouseholdId: number | null }

export interface Category { id: number; name: string; icon: string; aisle_order: number }
export interface Product { id: number; name: string; icon: string; category_id: number; custom?: boolean }
export interface Catalog { categories: Category[]; products: Product[] }

/** Prodotto da creare (senza id) o da modificare (con id) nel pannello */
export interface ProductDraft { id?: number; name: string; icon?: string; category_id: number | null; custom?: boolean }

export interface ListItem {
  id: number | string; // stringa "tmp-<product_id>" se aggiunto offline e non ancora sul server
  product_id: number;
  name: string;
  icon: string;
  quantity: string;
  status: 'todo' | 'taken';
  taken_at?: string | null;
  added_at?: string;
  category_id: number;
  category?: string;
  category_icon?: string;
  aisle_order: number;
  added_by?: string | null;
}

export interface Suggestion {
  id: number; name: string; icon: string; category_id: number;
  times: number; daysSince: number; avgInterval: number | null; due: boolean; score: number;
}

export interface HistoryEntry {
  id: number; purchased_at: string; quantity: string; product_id: number; name: string; icon: string;
  purchased_by: string | null;
}

export interface Invite { household: string; invitedBy: string | null; valid: boolean; error?: string }

export interface ToastAction { label: string; fn: () => unknown }
export interface Toast { msg: string; action?: ToastAction }

export type View = 'spesa' | 'lista' | 'storico' | 'casa';

export interface AppState {
  me: Me | null;
  loading: boolean;
  list: ListItem[];
  catalog: Catalog;
  suggestions: Suggestion[];
  history: HistoryEntry[];
  online: boolean;
  live: boolean;
  pending: number;
  toast: Toast | null;
}

export type OutboxEntry =
  | { op: 'patch'; id: number | string; body: { status?: 'todo' | 'taken'; quantity?: string }; hid?: number | null; uid?: string; fails?: number }
  | { op: 'add'; body: { product_id: number; quantity?: string; status?: 'todo' | 'taken' }; hid?: number | null; uid?: string; fails?: number }
  | { op: 'delete'; id: number | string; hid?: number | null; uid?: string; fails?: number };

export interface PollResult { householdId: number; list: number; catalog: number; history: number; household: number }
