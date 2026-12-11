// Header di sicurezza (S3), uguali su Vercel e su un server proprio.
// - Content-Security-Policy: la pagina carica solo script, stili, caratteri e immagini del sito
//   stesso; l'unico script inline ammesso è quello del tema in web/index.html, con la sua impronta
//   (sha256). Se quello script cambia, l'impronta va ricalcolata: lo segnala test/sicurezza.test.js.
//   frame-ancestors 'none' impedisce di mostrare l'app dentro un altro sito.
// - Referrer-Policy: il link d'invito (/invito/<token>) non arriva ad altri siti.
// - X-Content-Type-Options: il browser non indovina il tipo dei file.
// Sul server proprio li aggiunge app.js; su Vercel li manda vercel.json, che deve restare uguale.
export const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'sha256-rgw6wYUq585Nm9BZ+VjdOmKMDA+r3m+djcr2lUfmdpg='",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export function securityHeaders(_req, res, next) {
  res.set(SECURITY_HEADERS);
  next();
}
