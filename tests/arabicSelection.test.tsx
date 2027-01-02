import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useArabicSelection } from '@/ui/hooks/useArabicSelection';

function Host({ enabled }: { enabled: boolean }): JSX.Element {
  useArabicSelection(enabled);
  return (
    <div className="app">
      <input aria-label="field" defaultValue="سلام عليك" />
    </div>
  );
}

function field(): HTMLInputElement {
  const input = document.querySelector('input[aria-label="field"]');
  if (!input) throw new Error('field missing');
  return input as HTMLInputElement;
}

/** Dispatches a Backspace-shaped `beforeinput` and reports `defaultPrevented`. */
function pressDelete(target: HTMLInputElement): boolean {
  return (
    target.dispatchEvent(
      new InputEvent('beforeinput', {
        bubbles: true,
        cancelable: true,
        inputType: 'deleteContentBackward',
      }),
    ) === false
  );
}

describe('useArabicSelection', () => {
  it('intercepts a delete over an Arabic selection on desktop (enabled)', () => {
    const { container } = render(<Host enabled />);
    expect(container.querySelector('.app')).toBeTruthy();
    const input = field();
    input.focus();
    input.setSelectionRange(0, 2); // "سل"
    expect(pressDelete(input)).toBe(true);
    // The hook performed the deletion itself, in logical offsets.
    expect(input.value).toBe('ام عليك');
  });

  it('leaves plain collapsed-caret Backspace alone (enabled)', () => {
    render(<Host enabled />);
    const input = field();
    input.focus();
    input.setSelectionRange(3, 3);
    expect(pressDelete(input)).toBe(false);
    expect(input.value).toBe('سلام عليك');
  });

  it('is not installed at all when disabled (Android)', () => {
    render(<Host enabled={false} />);
    const input = field();
    input.focus();
    // Even a delete over a selected Arabic range is never intercepted: the
    // mobile IME misreports selections around compositions, so interception
    // there turned one desync into a permanent deletion failure.
    input.setSelectionRange(0, 2);
    expect(pressDelete(input)).toBe(false);
    expect(input.value).toBe('سلام عليك');
  });
});
