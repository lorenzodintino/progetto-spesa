-- 003: tentativi di accesso falliti e registrazioni, per rete (S1: limiti contro chi prova password a
-- raffica). Le righe servono solo per un'ora e vengono cancellate a ogni nuovo tentativo.
-- La tabella si ricrea da zero: un database aggiornato dalla versione dell'amico ne ha una con altre
-- colonne (key, at), uno creato dal vecchio schema.sql ha già questa. I dati sono solo temporanei.
DROP TABLE IF EXISTS auth_attempts;
CREATE TABLE auth_attempts (
  id    BIGSERIAL PRIMARY KEY,
  kind  TEXT NOT NULL CHECK (kind IN ('login', 'register')),
  net   TEXT NOT NULL,          -- IPv4, oppure la rete /64 per IPv6
  email TEXT,                   -- solo per gli accessi falliti
  at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX auth_attempts_net ON auth_attempts (kind, net, at);
CREATE INDEX auth_attempts_at ON auth_attempts (at);
