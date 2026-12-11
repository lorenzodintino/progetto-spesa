<script>
  // Il tratto di biro che cancella un prodotto preso: va dentro un elemento con position: relative.
  // Ogni prodotto ha il suo tratto (onda, inclinazione, dove finisce), come fatto a mano,
  // ma sempre uguale per lo stesso prodotto: seed è il suo id.
  /** @type {{ seed?: number | string, still?: boolean }} still: già cancellato, senza animazione */
  let { seed = 0, still = false } = $props();

  const H = 14;
  let width = $state(0);
  // misura la larghezza appena montato: il testo non cambia larghezza mentre è cancellato
  /** @param {HTMLElement} node */
  const measure = (node) => {
    width = node.offsetWidth;
  };

  // numeri pseudo-casuali ripetibili a partire dal seed
  /** @param {number | string} seed */
  function random(seed) {
    let h = 2166136261;
    for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    return () => {
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
  }

  const d = $derived.by(() => {
    if (!width) return '';
    const rnd = random(seed);
    const amp = 0.8 + rnd() * 1.4;      // altezza dell'onda, in px
    const period = 26 + rnd() * 18;     // lunghezza dell'onda, in px
    const phase = rnd() * Math.PI * 2;
    const tilt = (rnd() - 0.5) * 3.5;   // dislivello tra inizio e fine, in px
    const start = rnd() * 3;
    const end = width - rnd() * 6;      // a volte si ferma prima, a volte sborda
    /** @param {number} x */
    const y = (x) => H / 2 + tilt * (x / width - 0.5) + amp * Math.sin((2 * Math.PI * x) / period + phase);
    const pts = [[start, y(start) - 0.8]]; // la penna attacca un po' più in alto
    for (let x = start + 4; x < end; x += 4) pts.push([x, y(x)]);
    pts.push([end, y(end)]);
    return 'M' + pts.map(([x, py]) => `${x.toFixed(1)} ${py.toFixed(1)}`).join('L');
  });
</script>

<span class="strike" class:still {@attach measure} aria-hidden="true">
  {#if d}<svg width={width} height={H} viewBox="0 0 {width} {H}"><path {d} /></svg>{/if}
</span>

<style>
  .strike {
    position: absolute;
    left: -3px;
    right: -6px;
    top: 50%;
    height: 14px;
    transform: translateY(-50%);
    pointer-events: none;
    animation: draw 300ms var(--ease) both; /* la penna scorre da sinistra a destra */
  }
  .strike.still { animation: none; }
  svg { display: block; overflow: visible; }
  path {
    fill: none;
    stroke: var(--biro);
    stroke-width: 2.25px;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  @keyframes draw {
    from { clip-path: inset(0 100% 0 0); }
    to { clip-path: inset(0 0 0 0); }
  }
</style>
