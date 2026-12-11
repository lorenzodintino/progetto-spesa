-- Copia della migrazione 002 della versione dell'amico (spesa-111226, 11/12/2026), così com'era:
-- serve ai test per simulare un database già aggiornato da quella versione.

-- 002: sessioni salvate come hash, indici mancanti, limite ai tentativi di accesso,
-- contatori di sincronizzazione aggiornati da trigger (atomici con la modifica).

-- Sessioni: nel database solo sha256(token). Le sessioni esistenti vengono convertite,
-- quindi nessuno deve rifare l'accesso.
ALTER TABLE sessions RENAME COLUMN token TO token_hash;
UPDATE sessions SET token_hash = encode(sha256(convert_to(token_hash, 'UTF8')), 'hex');
DELETE FROM sessions WHERE expires_at < now();

-- Indici mancanti
CREATE INDEX IF NOT EXISTS memberships_household ON memberships (household_id);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions (expires_at);
CREATE INDEX IF NOT EXISTS invites_household ON invites (household_id);
CREATE INDEX IF NOT EXISTS products_household ON products (household_id) WHERE household_id IS NOT NULL;

-- Tentativi di accesso/registrazione, per limitarli (funziona anche in serverless)
CREATE TABLE IF NOT EXISTS auth_attempts (
  id  BIGSERIAL PRIMARY KEY,
  key TEXT NOT NULL,
  at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_attempts_key_at ON auth_attempts (key, at);

-- Stato del catalogo globale caricato (per ricaricarlo solo quando cambia)
CREATE TABLE IF NOT EXISTS app_meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ---------- Contatori di sincronizzazione ----------
-- Trigger "per istruzione" con tabelle di transizione: un solo aggiornamento del contatore
-- anche quando un'istruzione tocca molte righe (es. "Fine spesa").

CREATE OR REPLACE FUNCTION touch_list() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE households SET rev_list = rev_list + 1 WHERE id IN (SELECT household_id FROM old_rows);
  ELSE
    UPDATE households SET rev_list = rev_list + 1 WHERE id IN (SELECT household_id FROM new_rows);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS list_items_ins ON list_items;
DROP TRIGGER IF EXISTS list_items_upd ON list_items;
DROP TRIGGER IF EXISTS list_items_del ON list_items;
CREATE TRIGGER list_items_ins AFTER INSERT ON list_items
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_list();
CREATE TRIGGER list_items_upd AFTER UPDATE ON list_items
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_list();
CREATE TRIGGER list_items_del AFTER DELETE ON list_items
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_list();

-- Prodotti della casa: cambia il catalogo; se cambia nome/icona/reparto cambia anche la lista
CREATE OR REPLACE FUNCTION touch_catalog() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE households SET rev_catalog = rev_catalog + 1, rev_list = rev_list + 1
      WHERE id IN (SELECT household_id FROM old_rows);
  ELSE
    UPDATE households SET rev_catalog = rev_catalog + 1,
                          rev_list = rev_list + CASE WHEN TG_OP = 'UPDATE' THEN 1 ELSE 0 END
      WHERE id IN (SELECT household_id FROM new_rows);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS products_ins ON products;
DROP TRIGGER IF EXISTS products_upd ON products;
DROP TRIGGER IF EXISTS products_del ON products;
CREATE TRIGGER products_ins AFTER INSERT ON products
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_catalog();
CREATE TRIGGER products_upd AFTER UPDATE ON products
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_catalog();
CREATE TRIGGER products_del AFTER DELETE ON products
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_catalog();

CREATE OR REPLACE FUNCTION touch_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE households SET rev_history = rev_history + 1 WHERE id IN (SELECT household_id FROM old_rows);
  ELSE
    UPDATE households SET rev_history = rev_history + 1 WHERE id IN (SELECT household_id FROM new_rows);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS history_ins ON purchase_history;
DROP TRIGGER IF EXISTS history_upd ON purchase_history;
DROP TRIGGER IF EXISTS history_del ON purchase_history;
CREATE TRIGGER history_ins AFTER INSERT ON purchase_history
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_history();
CREATE TRIGGER history_upd AFTER UPDATE ON purchase_history
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_history();
CREATE TRIGGER history_del AFTER DELETE ON purchase_history
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_history();

-- Membri che entrano o escono
CREATE OR REPLACE FUNCTION touch_household() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE households SET rev_household = rev_household + 1 WHERE id IN (SELECT household_id FROM old_rows);
  ELSE
    UPDATE households SET rev_household = rev_household + 1 WHERE id IN (SELECT household_id FROM new_rows);
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS memberships_ins ON memberships;
DROP TRIGGER IF EXISTS memberships_del ON memberships;
CREATE TRIGGER memberships_ins AFTER INSERT ON memberships
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_household();
CREATE TRIGGER memberships_del AFTER DELETE ON memberships
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION touch_household();
