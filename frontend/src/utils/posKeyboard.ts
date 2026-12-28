/**
 * Helpers for 100% Enter- and Arrow-key operated POS workflows.
 */

export function focusEl(id: string | null | undefined, selectText = true): boolean {
  if (!id || typeof document === 'undefined') return false;
  const el = document.getElementById(id) as HTMLElement | null;
  if (!el) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  el.focus();
  if (selectText && el instanceof HTMLInputElement && el.type !== 'checkbox' && el.type !== 'radio') {
    try {
      el.select();
    } catch {
      // number inputs in some browsers throw on select()
    }
  }
  return true;
}

export function focusFirstAvailable(ids: string[], selectText = true): boolean {
  for (const id of ids) {
    if (focusEl(id, selectText)) return true;
  }
  return false;
}

/**
 * Chrome/Edge return `selectionStart === null` for `<input type="number">`,
 * so treat `null` as navigable for ArrowLeft / ArrowRight cell traversal.
 */
export function isCaretAtStart(el: HTMLInputElement): boolean {
  if (!el.value) return true;
  if (el.selectionStart === null) return true;
  if (el.selectionStart === 0 && el.selectionEnd === el.value.length) return true;
  return el.selectionStart === 0;
}

export function isCaretAtEnd(el: HTMLInputElement): boolean {
  if (!el.value) return true;
  if (el.selectionStart === null) return true;
  if (el.selectionStart === 0 && el.selectionEnd === el.value.length) return true;
  return el.selectionStart === el.value.length;
}
