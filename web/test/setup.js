// jsdom non ha le Web Animations usate dalle transizioni di Svelte: basta una versione che finisce subito.
if (!Element.prototype.animate) {
  Element.prototype.animate = function () {
    const a = { onfinish: null, cancel() {}, finished: Promise.resolve() };
    queueMicrotask(() => a.onfinish?.());
    return /** @type {any} */ (a);
  };
}
