-- 001: schema di base (idempotente: va bene anche su database creati con le versioni precedenti).

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  active_household_id INT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS households (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS memberships (
  user_id      INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  household_id INT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, household_id)
);

CREATE TABLE IF NOT EXISTS invites (
  id           SERIAL PRIMARY KEY,
  household_id INT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  token        TEXT NOT NULL UNIQUE,
  created_by   INT REFERENCES users(id) ON DELETE SET NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  used         BOOLEAN NOT NULL DEFAULT false,
  used_by      INT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  icon       TEXT NOT NULL,
  aisle_order INT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL,
  icon         TEXT NOT NULL DEFAULT '🛒',
  category_id  INT NOT NULL REFERENCES categories(id),
  household_id INT REFERENCES households(id) ON DELETE CASCADE -- NULL = catalogo globale
);
CREATE UNIQUE INDEX IF NOT EXISTS products_global_name ON products (lower(name)) WHERE household_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS products_household_name ON products (household_id, lower(name)) WHERE household_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS list_items (
  id           SERIAL PRIMARY KEY,
  household_id INT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  product_id   INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity     TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'taken')),
  added_by     INT REFERENCES users(id) ON DELETE SET NULL,
  added_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  taken_at     TIMESTAMPTZ
);
-- un prodotto compare una sola volta nella lista di una casa
CREATE UNIQUE INDEX IF NOT EXISTS list_items_unique ON list_items (household_id, product_id);

CREATE TABLE IF NOT EXISTS purchase_history (
  id           SERIAL PRIMARY KEY,
  household_id INT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  product_id   INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity     TEXT NOT NULL DEFAULT '',
  purchased_by INT REFERENCES users(id) ON DELETE SET NULL,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS purchase_history_hh ON purchase_history (household_id, product_id, purchased_at);

-- Contatori di modifica per la sincronizzazione (vedi GET /api/poll)
ALTER TABLE households ADD COLUMN IF NOT EXISTS rev_list      INT NOT NULL DEFAULT 0;
ALTER TABLE households ADD COLUMN IF NOT EXISTS rev_catalog   INT NOT NULL DEFAULT 0;
ALTER TABLE households ADD COLUMN IF NOT EXISTS rev_history   INT NOT NULL DEFAULT 0;
ALTER TABLE households ADD COLUMN IF NOT EXISTS rev_household INT NOT NULL DEFAULT 0;

-- Posizione del prodotto nel catalogo globale (per mostrarli raggruppati per tipo, non in ordine alfabetico)
ALTER TABLE products ADD COLUMN IF NOT EXISTS sort_order INT;

-- Prodotti della casa eliminati: nascosti dal catalogo ma conservati per lo storico
ALTER TABLE products ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT false;
