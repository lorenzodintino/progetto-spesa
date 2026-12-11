// Coda delle modifiche alla lista fatte senza rete (o mentre la coda non è vuota).
// Le operazioni sono idempotenti (stato finale, non "inverti"), quindi riprovarle è sicuro.
// Voci: { op: 'patch', id, body, hid } | { op: 'add', body, hid } | { op: 'delete', id, hid }

// Errori definitivi: riprovare non servirebbe, l'operazione si scarta.
// Tutto il resto (0 = offline, 401 = sessione scaduta, 408/429, 5xx = server o database
// che si sta svegliando) ferma la coda, che riproverà più tardi senza perdere nulla.
const DEFINITIVE = new Set([400, 403, 404, 405, 409, 410, 413, 415, 422]);
/** @param {number | undefined} status */
export const isDefinitiveError = (status) => status !== undefined && DEFINITIVE.has(status);

// Una voce che riceve sempre 5xx mentre il resto del server risponde (es. un bug su quel dato)
// bloccherebbe per sempre la coda: dopo questi tentativi si scarta.
export const MAX_SERVER_ERRORS = 5;

/** @typedef {import('./types').OutboxEntry} OutboxEntry */

/**
 * @param {{
 *   storage: Pick<Storage, 'getItem' | 'setItem'>,
 *   key?: string,
 *   send: (e: OutboxEntry) => Promise<unknown>,
 *   onChange?: (size: number) => void,
 *   serverOk?: () => boolean,
 * }} options
 * serverOk: true se il server risponde normalmente (es. l'ultimo poll è andato a buon fine).
 */
export function createOutbox({ storage, key = 'spesa:outbox', send, onChange = () => {}, serverOk = () => false }) {
  /** @returns {OutboxEntry[]} */
  const read = () => {
    try { return JSON.parse(storage.getItem(key) ?? '[]') || []; } catch { return []; }
  };
  /** @param {OutboxEntry[]} o */
  const write = (o) => {
    storage.setItem(key, JSON.stringify(o));
    onChange(o.length);
  };

  let seq = 0;
  const uid = () => `${Date.now().toString(36)}-${(seq++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  // voci salvate da versioni precedenti senza identificativo: assegnalo una volta
  const legacy = read();
  if (legacy.some((e) => !e.uid)) write(legacy.map((e) => (e.uid ? e : { ...e, uid: uid() })));

  /** @param {OutboxEntry} entry */
  function enqueue(entry) {
    let o = read();
    // per lo stesso elemento conta solo l'ultima modifica dello stesso campo
    if (entry.op === 'patch') {
      const fields = Object.keys(entry.body).sort().join();
      o = o.filter((e) => !(e.op === 'patch' && e.id === entry.id && e.hid === entry.hid
        && Object.keys(e.body).sort().join() === fields));
    }
    o.push({ ...entry, uid: uid() });
    write(o);
  }

  /** @param {(e: OutboxEntry) => boolean} predicate */
  function remove(predicate) {
    write(read().filter((e) => !predicate(e)));
  }

  /** @typedef {{ sent: number, discarded: number, failed: number, stopped: unknown }} FlushResult */
  /** @type {Promise<FlushResult> | null} */
  let flushing = null;
  // Invia in ordine. Ritorna { sent, discarded, failed, stopped }: discarded = rifiutate dal server (4xx),
  // failed = scartate dopo troppi 5xx, stopped = errore temporaneo che ha fermato la coda.
  function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      /** @type {FlushResult} */
      const result = { sent: 0, discarded: 0, failed: 0, stopped: null };
      for (;;) {
        const [first] = read();
        if (!first) break;
        try {
          await send(first);
          result.sent++;
        } catch (err) {
          const status = /** @type {{ status?: number }} */ (err)?.status ?? 0;
          if (isDefinitiveError(status)) result.discarded++;
          else if (status >= 500 && (first.fails ?? 0) + 1 >= MAX_SERVER_ERRORS && serverOk()) result.failed++;
          else {
            // si conta solo il 5xx: senza rete o con la sessione scaduta si aspetta senza limiti
            if (status >= 500) write(read().map((e) => (e.uid === first.uid ? { ...e, fails: (e.fails ?? 0) + 1 } : e)));
            result.stopped = err;
            break;
          }
        }
        // rilegge e toglie proprio quella voce: durante l'invio la coda può essere cambiata
        write(read().filter((e) => e.uid !== first.uid));
      }
      return result;
    })().finally(() => { flushing = null; });
    return flushing;
  }

  return { read, enqueue, remove, flush, get size() { return read().length; } };
}
