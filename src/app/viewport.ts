/**
 * iOS keeps the layout viewport at full height while the keyboard is open and shifts the page
 * instead. The visible part is measured, so header, list and input stay on screen together.
 * Android resizes the layout itself (`interactive-widget` in index.html).
 */
export function watchViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const update = () => {
    const keyboard = vv.scale < 1.05 && window.innerHeight - vv.height > 120;
    root.classList.toggle('has-keyboard', keyboard);
    if (keyboard) {
      root.style.setProperty('--vv-height', `${Math.round(vv.height)}px`);
      root.style.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`);
    } else {
      root.style.removeProperty('--vv-height');
      root.style.removeProperty('--vv-top');
    }
  };
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
}
