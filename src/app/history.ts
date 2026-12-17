/**
 * Coordinates overlay history entries with hash navigation, so that
 * - the system back gesture closes the top-most sheet instead of leaving the app,
 * - closing a sheet programmatically never closes its parent,
 * - navigating from inside a sheet is never undone by the sheet's history cleanup.
 */
let ignorePops = 0;
let pending: (() => void)[] = [];

window.addEventListener('popstate', () => {
  if (ignorePops > 0) {
    // Defer: every other popstate listener must still see this pop as ignored.
    setTimeout(() => {
      ignorePops--;
      const run = pending;
      pending = [];
      run.forEach((fn) => fn());
    }, 0);
  }
});

export function consumeIgnoredPop(): boolean {
  return ignorePops > 0;
}

export function programmaticBack() {
  ignorePops++;
  history.back();
}

export function navigate(path: string) {
  const go = () => {
    const target = `#${path}`;
    if (location.hash !== target) location.hash = target;
  };
  if (ignorePops > 0) pending.push(go);
  else go();
}
