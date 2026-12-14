import { useLayoutEffect, useRef } from 'react';

/** Fit the displayed name, never its stored value. Leave the IME and selection
 * geometry alone while the user edits. */
export function usePatientName(name: string) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field) return;
    const reset = () => field.style.removeProperty('font-size');
    const fit = () => {
      if (document.activeElement === field) return;
      reset();
      const width = field.clientWidth;
      if (!width || field.scrollWidth <= width) return;
      const style = getComputedStyle(field);
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const available = width - padding;
      if (available > 0) {
        field.style.fontSize = `${Math.max(10, Math.floor((parseFloat(style.fontSize) * available) / (field.scrollWidth - padding)))}px`;
      }
    };
    fit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    observer?.observe(field, { box: 'border-box' });
    field.addEventListener('focus', reset);
    field.addEventListener('blur', fit);
    return () => {
      observer?.disconnect();
      field.removeEventListener('focus', reset);
      field.removeEventListener('blur', fit);
    };
  }, [name]);
  return { ref, autoComplete: 'off', autoCorrect: 'off', spellCheck: false, title: name };
}
