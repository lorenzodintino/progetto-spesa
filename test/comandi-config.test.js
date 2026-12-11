import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { argomentiCreaContainer, leggiConfig, parseEnv, urlDatabase } from '../comandi/lib/config.mjs';

function cartellaCon(env) {
  const dir = mkdtempSync(join(tmpdir(), 'spesa-config-'));
  if (env !== undefined) writeFileSync(join(dir, '.env'), env);
  return dir;
}

test('parseEnv ignora commenti e righe vuote, accetta CRLF, spazi e virgolette', () => {
  expect(parseEnv('# c\r\nA = 1\r\n\r\nB="due"\n')).toEqual({ A: '1', B: 'due' });
});

test('senza .env usa i valori predefiniti e lo segnala', () => {
  expect(leggiConfig(cartellaCon())).toEqual({
    container: 'spesa-postgres', portaDb: 5433, portaApp: 3000,
    predefiniti: ['DOCKER_CONTAINER', 'DOCKER_PORTA', 'PORTA'],
  });
});

test('usa i valori di .env e segnala solo quelli mancanti', () => {
  expect(leggiConfig(cartellaCon('DOCKER_CONTAINER=prova\nDOCKER_PORTA=6000\n'))).toEqual({
    container: 'prova', portaDb: 6000, portaApp: 3000, predefiniti: ['PORTA'],
  });
});

test('una porta non valida è un errore chiaro', () => {
  expect(() => leggiConfig(cartellaCon('PORTA=abc'))).toThrow('PORTA non valida: abc');
  expect(() => leggiConfig(cartellaCon('DOCKER_PORTA=70000'))).toThrow('DOCKER_PORTA non valida: 70000');
});

test('il database del container è raggiungibile solo da questo PC', () => {
  const args = argomentiCreaContainer({ container: 'spesa-postgres', portaDb: 5433 });
  expect(args[args.indexOf('-p') + 1]).toBe('127.0.0.1:5433:5432');
  expect(args).toContain('spesa-postgres-dati:/var/lib/postgresql/data');
  expect(args.at(-1)).toBe('postgres:17');
});

test("indirizzo del database dell'app nel container", () => {
  expect(urlDatabase(5433)).toBe('postgres://spesa:spesa@localhost:5433/spesa');
});
