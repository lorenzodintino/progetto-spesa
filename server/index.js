// Avvio locale / su un server qualsiasi: API + frontend compilato sulla stessa porta.
import express from 'express';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import app from './app.js';
import { migrate } from './migrations.js';

const PORT = Number(process.env.PORT || 3000);
const dist = fileURLToPath(new URL('../web/dist', import.meta.url));

if (existsSync(dist)) {
  app.use(express.static(dist, {
    index: false,
    setHeaders: (res, path) => {
      if (path.includes('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      else res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(`${dist}/index.html`);
  });
}

await migrate({ log: (m) => console.log(m) });
app.listen(PORT, () => console.log(`Spesa in ascolto su http://localhost:${PORT}`));
