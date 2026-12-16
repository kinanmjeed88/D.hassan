import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  PLAIN_FORMAT,
  applyFormatAction,
  rangeFormat,
  type FormatAction,
  type RichText,
  type TextFormat,
} from '@/core/richText';
import {
  insertPlainText,
  readRichText,
  richTextToHtml,
  selectionOffsets,
  setSelectionOffsets,
} from '@/ui/richTextDom';
import { t, type Language } from '@/ui/i18n';

export interface RichTextEditorProps {
  readonly value: RichText;
  readonly language: Language;
  readonly placeholder: string;
  readonly ariaLabel: string;
  /** `page` fills an absolute box of the printed sheet; `form` sits in a card. */
  readonly variant: 'page' | 'form';
  readonly className?: string;
  readonly style?: React.CSSProperties;
  readonly onChange: (next: RichText) => void;
}

/** Identity of a rich value: two equal signatures mean "the DOM is already right". */
function signatureOf(rich: RichText): string {
  const spans = rich.spans
    .map(
      (span) =>
        `${span.start}-${span.end}:${span.format.bold ? 'b' : ''}${span.format.underline ? 'u' : ''}${span.format.scale}`,
    )
    .join('|');
  return `${rich.text}\u0000${spans}`;
}

/**
 * The rich-text narrative editor (Report and Conclusion only).
 *
 * It is a `contentEditable` surface rather than a `textarea` because a textarea
 * can only show one font size: enlarged words would then be laid out by the
 * browser at body size and drift away from the caret. The DOM is written only
 * when the value changes *outside* the editor (report switch, restore), so
 * typing and IME composition are never interrupted; every input is read back
 * into the string + spans model the rest of the app uses.
 */
export function RichTextEditor(props: RichTextEditorProps): JSX.Element {
  const { value, language, placeholder, ariaLabel, variant, className, style, onChange } = props;
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastSignature = useRef<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [format, setFormat] = useState<TextFormat>(PLAIN_FORMAT);

  const writeDom = useCallback((rich: RichText, caret?: { start: number; end: number }) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.innerHTML = richTextToHtml(rich);
    lastSignature.current = signatureOf(rich);
    if (caret) setSelectionOffsets(editor, caret.start, caret.end);
  }, []);

  // Paint on mount and whenever the value changes from the outside.
  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (signatureOf(value) === lastSignature.current) return;
    const caret = selectionOffsets(editor);
    writeDom(value, caret ?? undefined);
  }, [value, writeDom]);

  // Track the caret so the toolbar reflects the style under it.
  useEffect(() => {
    const read = (): void => {
      const editor = editorRef.current;
      if (!editor) return;
      const offsets = selectionOffsets(editor);
      if (!offsets) return;
      setSelection(offsets);
      setFormat(rangeFormat(value, offsets.start, offsets.end));
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [value]);

  const sync = useCallback((): void => {
    const editor = editorRef.current;
    if (!editor) return;
    const next = readRichText(editor);
    lastSignature.current = signatureOf(next);
    onChange(next);
  }, [onChange]);

  const apply = useCallback(
    (action: FormatAction): void => {
      const editor = editorRef.current;
      if (!editor) return;
      const offsets = selectionOffsets(editor) ?? { start: selection.start, end: selection.end };
      // The DOM is the freshest copy of the value: two buttons pressed in quick
      // succession must stack their styles, not each undo the other.
      const current = readRichText(editor);
      const next = applyFormatAction(current, offsets.start, offsets.end, action);
      if (signatureOf(next) === signatureOf(current)) return;
      // Keep the caret where it was: focusing after the rewrite would collapse
      // the selection to the start of the box in some engines.
      if (document.activeElement !== editor) editor.focus();
      writeDom(next, offsets);
      setFormat(rangeFormat(next, offsets.start, offsets.end));
      onChange(next);
    },
    [onChange, selection.end, selection.start, writeDom],
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const modifier = event.metaKey || event.ctrlKey;
    if (modifier && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === 'b') {
        event.preventDefault();
        apply('bold');
        return;
      }
      if (key === 'u') {
        event.preventDefault();
        apply('underline');
        return;
      }
    }
    // The surface is `pre-wrap`, so a literal newline is a paragraph break and
    // the model never has to know about <div>/<br> structures.
    if (event.key === 'Enter') {
      event.preventDefault();
      insertPlainText('\n');
      sync();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>): void => {
    // Plain text only: pasted web markup must never inject foreign styling.
    event.preventDefault();
    const text = event.clipboardData.getData('text/plain');
    if (!text) return;
    insertPlainText(text.replace(/\r\n?/g, '\n'));
    sync();
  };

  return (
    <>
      <div
        ref={editorRef}
        className={`rich-text-editor is-${variant}${className ? ` ${className}` : ''}`}
        style={style}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        data-placeholder={placeholder}
        dir="auto"
        spellCheck
        onInput={sync}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {focused ? (
        <FormatToolbar anchor={editorRef.current} format={format} language={language} onAction={apply} />
      ) : null}
    </>
  );
}

export interface FormatToolbarProps {
  readonly anchor: HTMLElement | null;
  readonly format: TextFormat;
  readonly language: Language;
  readonly onAction: (action: FormatAction) => void;
}

const TOOLBAR_WIDTH = 214;
const TOOLBAR_HEIGHT = 42;

/**
 * Floating formatting toolbar.
 *
 * It is rendered in a portal with fixed coordinates so it keeps a readable,
 * clickable size while the page itself is CSS-scaled to fit the window, and it
 * always sits above or below the box being edited.
 */
export function FormatToolbar({
  anchor,
  format,
  language,
  onAction,
}: FormatToolbarProps): JSX.Element | null {
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    if (!anchor || typeof window === 'undefined') return;
    const update = (): void => {
      const rect = anchor.getBoundingClientRect();
      const left = Math.max(8, Math.min(rect.right - TOOLBAR_WIDTH, window.innerWidth - TOOLBAR_WIDTH - 8));
      let top = rect.top - TOOLBAR_HEIGHT - 8;
      if (top < 8) top = Math.min(window.innerHeight - TOOLBAR_HEIGHT - 8, rect.bottom + 8);
      setPosition({ left, top });
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchor]);

  if (!anchor || !position || typeof document === 'undefined') return null;

  const buttons: {
    action: FormatAction;
    label: string;
    content: JSX.Element | string;
    active?: boolean;
    modifier: string;
  }[] = [
    {
      action: 'bold',
      label: t('formatBold', language),
      content: <strong>B</strong>,
      active: format.bold,
      modifier: 'is-bold',
    },
    {
      action: 'underline',
      label: t('formatUnderline', language),
      content: <span style={{ textDecoration: 'underline' }}>U</span>,
      active: format.underline,
      modifier: 'is-underline',
    },
    {
      action: 'size',
      label: t('formatEnlarge', language),
      content: (
        <span>
          A<sup>+</sup>
        </span>
      ),
      active: format.scale > 1,
      modifier: 'is-size',
    },
    {
      action: 'clear',
      label: t('formatClear', language),
      content: (
        <span>
          A<sub>⌫</sub>
        </span>
      ),
      modifier: 'is-clear',
    },
  ];

  return createPortal(
    <div
      className="format-toolbar"
      role="toolbar"
      aria-label={t('formatting', language)}
      style={{ left: position.left, top: position.top }}
      // The editor must keep its selection while a button is pressed.
      onMouseDown={(event) => event.preventDefault()}
    >
      {buttons.map((button) => (
        <button
          key={button.action}
          type="button"
          className={`format-button ${button.modifier}${button.active ? ' is-active' : ''}`}
          aria-label={button.label}
          aria-pressed={button.active}
          title={button.label}
          onClick={() => onAction(button.action)}
        >
          {button.content}
        </button>
      ))}
    </div>,
    document.body,
  );
}
