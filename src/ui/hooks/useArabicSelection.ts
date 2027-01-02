import { useEffect } from 'react';

/**
 * Work in logical UTF-16 offsets, even for backward selections in mixed RTL text.
 *
 * Desktop only. This interception was built for the Windows shell, where the
 * selection the browser reports is reliable; it must NOT run on Android:
 * Chromium's mobile IME plumbing misreports the selection around Gboard
 * compositions, so a plain collapsed-caret Backspace can arrive while the
 * `input` still claims a stale non-collapsed Arabic range. Intercepting that
 * (preventDefault + manual replace) turned one transient desync into a
 * permanent one — Backspace then deletes nothing and the caret is parked at
 * the start of the range, which is exactly the reported device behaviour.
 */
export function useArabicSelection(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const remove = (event: InputEvent) => {
      const field = event.target;
      if (
        !event.cancelable ||
        event.isComposing ||
        !['deleteContentBackward', 'deleteContentForward'].includes(event.inputType)
      )
        return;
      if (
        !(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) ||
        field.readOnly ||
        field.disabled ||
        !field.closest('.app')
      )
        return;
      const start = field.selectionStart;
      let end = field.selectionEnd;
      if (
        start === null ||
        end === null ||
        start === end ||
        !/[\u0600-\u06ff]/u.test(field.value.slice(start, end))
      )
        return;
      // A selection can stop just before the vowel marks on the last letter.
      while (end < field.value.length && /\p{Mark}/u.test(field.value[end]!)) end++;
      event.preventDefault();
      field.setRangeText('', start, end, 'start');
      field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: event.inputType }));
    };
    document.addEventListener('beforeinput', remove);
    return () => document.removeEventListener('beforeinput', remove);
  }, [enabled]);
}
