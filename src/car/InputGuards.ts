/** Native editing widgets retain their letter keys; buttons and checkboxes do not swallow vehicle actions. */
export function isEditingTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName) || target.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button', 'submit', 'reset'].includes((target as HTMLInputElement).type))
}
