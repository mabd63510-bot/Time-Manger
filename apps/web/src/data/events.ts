/** Tiny pub/sub so data changed outside a page (ASTA confirmed an action, a reminder fired) refreshes the open screen. */
const NAME = "tm:data-changed";

export function notifyDataChanged(): void {
  window.dispatchEvent(new Event(NAME));
}

export function onDataChanged(cb: () => void): () => void {
  window.addEventListener(NAME, cb);
  return () => window.removeEventListener(NAME, cb);
}
