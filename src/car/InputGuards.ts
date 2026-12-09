/** Native editing widgets retain their letter keys; pre-start gallery & help modal pause driving shortcuts. */
export function isEditingTarget(target: EventTarget | null) {
  if (typeof document !== 'undefined' && typeof document.querySelector === 'function' && document.querySelector('.prestart[data-phase="loading"], .prestart[data-phase="gallery"], .help-backdrop:not([hidden])')) return true
  return target instanceof HTMLElement && (target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName) || target.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button', 'submit', 'reset'].includes((target as HTMLInputElement).type))
}
