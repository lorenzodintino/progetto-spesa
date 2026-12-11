<script>
  import { slide } from 'svelte/transition';
  import { app, setStatus, finishShopping, toast, errorMessage } from './store.svelte.js';
  import { groupByCategory } from './group.js';
  import Icon from './Icon.svelte';
  import Strike from './Strike.svelte';

  /** @type {{ goToList: () => void }} */
  let { goToList } = $props();

  let tab = $state('todo'); // 'todo' | 'taken'
  let confirming = $state(false);
  let busy = $state(false);

  const todo = $derived(app.list.filter((i) => i.status === 'todo'));
  const taken = $derived(app.list.filter((i) => i.status === 'taken'));
  const groups = $derived(groupByCategory(tab === 'todo' ? todo : taken));

  // spuntando un prodotto la penna lo cancella, poi la riga passa tra i presi
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  /** @type {(number | string)[]} id dei prodotti che si stanno cancellando */
  let striking = $state([]);

  /** @param {import('./types').ListItem} item */
  function toggle(item) {
    if (navigator.vibrate) navigator.vibrate(15);
    if (item.status === 'todo' && !reduceMotion) {
      if (striking.includes(item.id)) return;
      striking = [...striking, item.id];
      setTimeout(() => {
        striking = striking.filter((id) => id !== item.id);
        setStatus(item, 'taken');
      }, 320);
    } else {
      setStatus(item, item.status === 'todo' ? 'taken' : 'todo');
    }
  }

  // «Fine spesa» e la sua conferma galleggiano in basso: gli avvisi (App.svelte) salgono sopra di loro
  // invece di coprirli, e seguono l'altezza quando si apre la conferma. Senza il pulsante tornano giù.
  /** @param {HTMLElement} el */
  function liftToasts(el) {
    const root = document.documentElement.style;
    // 16px fra il fondo e il pulsante, 16px fra il pulsante e l'avviso
    const place = () => root.setProperty('--toast-bottom', `${el.offsetHeight + 32}px`);
    place();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.removeProperty('--toast-bottom');
    };
  }

  async function finish() {
    busy = true;
    try {
      const n = await finishShopping();
      toast(`Spesa conclusa: ${n} prodott${n === 1 ? 'o' : 'i'} nello storico`);
      confirming = false;
      tab = 'todo';
    } catch (e) {
      const msg = errorMessage(e);
      toast(msg === 'Sei offline' ? 'Serve la connessione per chiudere la spesa' : msg);
    } finally {
      busy = false;
    }
  }
</script>

<div class="seg" role="tablist">
  <button role="tab" aria-selected={tab === 'todo'} class:active={tab === 'todo'} onclick={() => (tab = 'todo')}>Da prendere <span class="n">{todo.length}</span></button>
  <button role="tab" aria-selected={tab === 'taken'} class:active={tab === 'taken'} onclick={() => (tab = 'taken')}>Presi <span class="n">{taken.length}</span></button>
</div>

{#if !app.list.length}
  <div class="empty">
    <Icon name="basket" size={32} />
    La lista è vuota.
    <button class="btn ghost" onclick={goToList}>Prepara la lista</button>
  </div>
{:else if !groups.length}
  <div class="empty">
    {#if tab === 'todo'}
      <Icon name="checks" size={32} />Hai preso tutto.
    {:else}
      <Icon name="tap" size={32} />Tocca un prodotto in «Da prendere» quando lo metti nel carrello.
    {/if}
  </div>
{/if}

{#each groups as g (g.id)}
  <section transition:slide={{ duration: 180 }}>
    <h2 class="heading"><span class="demoji">{g.icon}</span>{g.name}<span class="count">{g.items.length}</span></h2>
    <ul>
      {#each g.items as item (item.id)}
        {@const crossed = item.status === 'taken' || striking.includes(item.id)}
        <li transition:slide={{ duration: 180 }}>
          <button class="row" class:crossed aria-pressed={item.status === 'taken'} onclick={() => toggle(item)}>
            <span class="pic">{item.icon}</span>
            <span class="name">
              <span class="txt">{item.name}{#if crossed}<Strike seed={item.id} still={item.status === 'taken'} />{/if}</span>
              {#if item.quantity}<span class="qty">{item.quantity}</span>{/if}
            </span>
            <span class="check">{#if crossed}<Icon name="check" size={18} />{/if}</span>
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/each}

{#if taken.length}
  <div class="finish-space"></div>
  <div class="finish" {@attach liftToasts}>
    {#if confirming}
      <div class="confirm">
        <p>
          <b>{taken.length}</b> prodott{taken.length === 1 ? 'o va' : 'i vanno'} nello storico.
          {#if todo.length}<br /><span class="muted">{todo.length} non pres{todo.length === 1 ? 'o resta' : 'i restano'} in lista.</span>{/if}
        </p>
        <div class="actions">
          <button class="btn quiet" onclick={() => (confirming = false)}>Annulla</button>
          <button class="btn" disabled={busy} onclick={finish}>Conferma</button>
        </div>
      </div>
    {:else}
      <button class="btn block go" onclick={() => (confirming = true)}>
        <Icon name="check" />Fine spesa<span class="sub">· {taken.length} pres{taken.length === 1 ? 'o' : 'i'}</span>
      </button>
    {/if}
  </div>
{/if}

<style>
  .seg {
    display: flex; gap: 24px; height: 48px; align-items: stretch;
    position: sticky; top: calc(var(--head-h) + var(--tabs-h)); z-index: 4; background-color: var(--paper); background-image: var(--quadretti); background-size: 16px 16px; box-shadow: inset 0 -1px var(--line);
  }
  .seg button { font-size: var(--t-sm); color: var(--pencil); box-shadow: inset 0 -2px 0 transparent; line-height: 16px; padding-top: calc(16px - 0.6em); }
  .seg button.active { color: var(--ink); font-weight: 500; box-shadow: inset 0 -2px 0 var(--biro); }
  .n { margin-left: 4px; }
  .active .n { color: var(--biro); }

  .demoji { font-size: 16px; }
  ul { list-style: none; margin: 0; padding: 0; }
  /* quadretti: ogni riga è alta quattro quadretti; nome, quantità e cerchio poggiano sulla terza riga,
     con un quadretto vuoto sopra e uno sotto */
  li { box-shadow: inset 0 -1px var(--line); }
  .row { width: 100%; display: grid; grid-template-columns: 48px 1fr 48px; grid-template-rows: 16px auto 16px; text-align: left; }
  .row:active { background: var(--biro-soft); }
  .pic { grid-row: 2; font-size: 28px; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .name { grid-row: 2; min-width: 0; font-size: 18px; font-weight: 500; line-height: 32px; translate: 0 calc(16px - 0.3em); }
  .txt { position: relative; display: inline-block; }
  .qty { margin-left: 8px; font-size: var(--t-sm); font-weight: 600; color: var(--biro); font-variant-numeric: tabular-nums; }
  .check {
    grid-row: 2; justify-self: end; width: 32px; height: 32px; border-radius: 50%; border: 1.75px solid var(--mark);
    display: grid; place-items: center; color: var(--biro);
  }
  .check :global(.icon) { stroke-width: 2.5; }
  .row.crossed .txt { color: var(--pencil); }
  .row.crossed .pic { opacity: 0.45; }
  .row.crossed .check { border-color: var(--biro); }

  /* «Fine spesa» resta fermo in basso, sopra la lista; lo spazio vuoto in fondo fa arrivare l'ultimo prodotto sopra il pulsante */
  .finish-space { height: 96px; }
  .finish { position: fixed; z-index: 6; left: 0; right: 0; bottom: calc(16px + var(--safe-bottom)); max-width: 640px; margin: 0 auto; padding: 0 var(--gx); }
  .go { box-shadow: var(--shadow-float); }
  .go .sub { font-weight: 400; opacity: 0.85; }
  .confirm { padding: 16px; background: var(--sheet); border: 1px solid var(--line); border-radius: var(--r-lg); box-shadow: var(--shadow-float); }
  .confirm p { margin: 0 0 16px; line-height: 1.5; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
</style>
