import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  PLAIN_FORMAT,
  applyFormatAction,
  insertTextAt,
  normaliseLineStarts,
  rangeFormat,
  type FormatAction,
  type RichText,
  type TextFormat,
} from '@/core/richText';
import { SUGGESTION_MIN_PREFIX, matchByPrefix, partialWordBefore } from '@/core/suggestions';
import { capitaliseFor, convertTypedKeys } from '@/core/keymap';
import {
  insertPlainText,
  patchTextInPlace,
  readRichText,
  richTextToHtml,
  selectionOffsets,
  setSelectionOffsets,
} from '@/ui/richTextDom';
import { copySelection, cutSelection, readClipboardText } from '@/ui/clipboard';
import { t, type Language } from '@/ui/i18n';

/** Clipboard actions offered next to the formatting buttons. */
export type EditAction = 'cut' | 'copy' | 'paste';

export interface RichTextEditorProps {
  readonly value: RichText;
  readonly language: Language;
  readonly placeholder: string;
  readonly ariaLabel: string;
  readonly className?: string;
  readonly style?: React.CSSProperties;
  /** Section title the editing bar is aligned with (defaults to the box top). */
  readonly titleAnchorRef?: RefObject<HTMLElement | null>;
  /**
   * Fixed suggestions (the Conclusion box). When set, the editor answers from
   * this list only: nothing is learned and nothing is stored, by request.
   */
  readonly fixedSuggestions?: readonly string[];
  /** `column` stacks the suggestions one below the other (the fixed list is long). */
  readonly suggestionLayout?: 'row' | 'column';
  /**
   * Writing language forced on the box (the Windows entry policy: names are
   * Arabic, measurements and narratives English). Omitted keeps `dir="auto"`
   * and no key folding. When set, everything the clinician types is folded to
   * this script — an Arabic keyboard still writes English here and vice versa.
   */
  readonly entryLanguage?: Language;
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
 *
 * While the clinician writes, two assistants run over the same flow: every new
 * line is opened with a capital letter, and the Conclusion box offers the fixed
 * phrase list from the first typed letter (nothing is learned or stored).
 */
export function RichTextEditor(props: RichTextEditorProps): JSX.Element {
  const {
    value,
    language,
    placeholder,
    ariaLabel,
    className,
    style,
    titleAnchorRef,
    fixedSuggestions,
    suggestionLayout = 'row',
    entryLanguage,
    onChange,
  } = props;
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastSignature = useRef<string | null>(null);
  /** Plain text as of the last sync — the baseline the typed-key diff runs against. */
  const lastSyncedText = useRef<string>('');
  const composingRef = useRef(false);
  /** Shift/CapsLock state of the keystroke being folded (the Arabic layout ignores CapsLock). */
  const capsRef = useRef(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [pasteAssist, setPasteAssist] = useState(false);
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [format, setFormat] = useState<TextFormat>(PLAIN_FORMAT);
  const [suggestions, setSuggestions] = useState<readonly string[]>([]);

  const writeDom = useCallback((rich: RichText, caret?: { start: number; end: number }) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.innerHTML = richTextToHtml(rich);
    // A trailing line break leaves the caret nowhere to rest on the new line;
    // an empty text node after the last <br> is its anchor.
    if (rich.text.endsWith('\n')) editor.appendChild(document.createTextNode(''));
    lastSignature.current = signatureOf(rich);
    lastSyncedText.current = rich.text;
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

  // Suggestions follow the caret: the fragment left of it is the prefix. The
  // fixed list is the only source — there is no learned vocabulary anymore.
  const refreshSuggestions = useCallback(
    (rich: RichText, caret: number): void => {
      const { word } = partialWordBefore(rich.text, caret);
      setSuggestions(
        fixedSuggestions && word.length >= SUGGESTION_MIN_PREFIX ? matchByPrefix(fixedSuggestions, word) : [],
      );
    },
    [fixedSuggestions],
  );

  // Track the caret so the toolbar reflects the style under it.
  useEffect(() => {
    const read = (): void => {
      const editor = editorRef.current;
      if (!editor) return;
      const offsets = selectionOffsets(editor);
      if (!offsets) return;
      setSelection(offsets);
      const current = readRichText(editor);
      setFormat(rangeFormat(current, offsets.start, offsets.end));
      refreshSuggestions(current, offsets.end);
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [refreshSuggestions, value]);

  const sync = useCallback((): void => {
    const editor = editorRef.current;
    if (!editor) return;
    let next = readRichText(editor);
    if (!composingRef.current) {
      // Fixed writing language (Windows): every character typed since the last
      // edit is folded to the script the box demands — an Arabic keyboard still
      // writes English here, and an English keyboard still writes Arabic in the
      // Arabic fields. Content already in the box is never rewritten.
      const converted = entryLanguage
        ? convertTypedKeys(next, lastSyncedText.current, entryLanguage, { capitalise: capsRef.current })
        : null;
      const candidate = converted ? converted.rich : next;
      // Every new line opens with a capital letter. The transform is
      // length-preserving; it is skipped mid-composition so an IME candidate
      // window is never disturbed. The change lands in the DOM through an
      // in-place text patch — rebuilding the whole innerHTML here resets the
      // keyboard's surrounding-text model and Backspace stops deleting on
      // Android until the editor is refocused.
      const normalised = normaliseLineStarts(candidate);
      if (normalised.text !== next.text) {
        if (patchTextInPlace(editor, next.text, normalised.text)) {
          next = normalised;
        } else {
          const caret = selectionOffsets(editor);
          const mapped =
            converted && caret
              ? { start: converted.mapCaret(caret.start), end: converted.mapCaret(caret.end) }
              : (caret ?? undefined);
          writeDom(normalised, mapped);
          next = normalised;
        }
      }
    }
    lastSignature.current = signatureOf(next);
    if (!composingRef.current) {
      lastSyncedText.current = next.text;
      // The modifier state belonged to the keystroke just folded.
      capsRef.current = false;
    }
    onChange(next);
    const caret = selectionOffsets(editor);
    refreshSuggestions(next, caret ? caret.end : next.text.length);
  }, [entryLanguage, onChange, refreshSuggestions, writeDom]);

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

  /** Cut / copy / paste, sharing the caret-preserving discipline of `apply`. */
  const runEdit = useCallback(
    (action: EditAction): void => {
      const editor = editorRef.current;
      if (!editor) return;
      if (document.activeElement !== editor) editor.focus();
      if (action === 'copy') {
        void copySelection();
        return;
      }
      if (action === 'cut') {
        const offsets = selectionOffsets(editor) ?? { start: selection.start, end: selection.end };
        if (offsets.end <= offsets.start) return;
        void cutSelection(() => {
          setSelectionOffsets(editor, offsets.start, offsets.end);
          insertPlainText('');
          sync();
          setSelection({ start: offsets.start, end: offsets.start });
        });
        return;
      }
      // Paste: plain text only, through the same path as Ctrl+V.
      void (async () => {
        const text = await readClipboardText();
        if (text !== null && text !== '') {
          insertPlainText(text);
          sync();
          return;
        }
        // The clipboard read is refused (sandboxed frame, no permission): the
        // paste box takes over — the browser's own paste event still works.
        setPasteAssist(true);
      })();
    },
    [selection.end, selection.start, sync],
  );

  /** Accepts a suggestion in place of the partially typed word. */
  const acceptSuggestion = useCallback(
    (word: string): void => {
      const editor = editorRef.current;
      if (!editor) return;
      const offsets = selectionOffsets(editor) ?? { start: selection.start, end: selection.end };
      const current = readRichText(editor);
      const partial = partialWordBefore(current.text, offsets.end);
      if (partial.word.length < SUGGESTION_MIN_PREFIX) return;
      if (document.activeElement !== editor) editor.focus();
      setSelectionOffsets(editor, partial.start, partial.end);
      insertPlainText(word);
      sync();
    },
    [selection.end, selection.start, sync],
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    // Remember the Shift/CapsLock state of the key being typed (English XOR
    // rule): the Arabic (101) layout ignores CapsLock, so its base letters
    // arrive unshifted and the folded Latin letter has to be capitalised here.
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const capsLock = typeof event.getModifierState === 'function' && event.getModifierState('CapsLock');
      capsRef.current = capitaliseFor(event.shiftKey, capsLock);
    }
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
    if (event.key === 'Enter') {
      // While an IME composition is live the keyboard owns Enter: its native
      // break lands in the DOM and `readRichText` reads block boundaries as new
      // lines, so fighting the keyboard here would lose the break.
      if (composingRef.current || event.nativeEvent.isComposing) return;
      // One press, one new line. The browser's default break is cancelled and
      // re-created through its OWN editing pipeline: `insertLineBreak` paints
      // the caret on the new line, keeps undo working, and leaves the
      // keyboard's view of the field coherent. The model rewrite below places
      // the caret inside an empty text node after the trailing break —
      // Chromium gives that no line box, so the new line never rendered and
      // the first press looked dead until a second one laid a real line out
      // (the reported "the second Enter works"). Engines without execCommand
      // (jsdom) take the model path, which stays as the contract-tested
      // fallback.
      event.preventDefault();
      if (typeof document.execCommand === 'function' && document.execCommand('insertLineBreak')) {
        sync();
        return;
      }
      // One press, one new line — decided by the model, never by the browser:
      // the break is inserted into the text at the caret and the DOM is
      // rewritten from the model with the caret on the new line. This works
      // even where a DOM-level insertion silently fails (a selection the
      // browser just rebuilt, a trailing break, a scaled surface).
      const editor = editorRef.current;
      if (!editor) return;
      const current = readRichText(editor);
      const offsets = selectionOffsets(editor);
      const at = offsets ? offsets.start : current.text.length;
      const next = insertTextAt(current, at, '\n');
      if (document.activeElement !== editor) editor.focus();
      writeDom(next, { start: at + 1, end: at + 1 });
      setSelection({ start: at + 1, end: at + 1 });
      onChange(next);
      refreshSuggestions(next, at + 1);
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
        className={`rich-text-editor${className ? ` ${className}` : ''}${
          entryLanguage === 'en' ? ' is-ltr' : ''
        }`}
        style={style}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        data-placeholder={placeholder}
        // The Windows entry policy fixes the writing direction (names Arabic,
        // measurements and narratives English); every other shell keeps the
        // content-derived `auto` direction.
        dir={entryLanguage === 'ar' ? 'rtl' : entryLanguage === 'en' ? 'ltr' : 'auto'}
        lang={entryLanguage}
        spellCheck
        onInput={sync}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onCompositionStart={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={() => {
          composingRef.current = false;
          sync();
        }}
        onFocus={() => {
          setDismissed(false);
          setFocused(true);
        }}
        onBlur={() => setFocused(false)}
      />
      {focused && !dismissed ? (
        <FormatToolbar
          anchor={editorRef.current}
          titleAnchorRef={titleAnchorRef}
          format={format}
          language={language}
          suggestions={suggestions}
          suggestionLayout={suggestionLayout}
          onAction={apply}
          onEditAction={runEdit}
          onSuggestion={acceptSuggestion}
          onDismiss={() => editorRef.current?.blur()}
        />
      ) : null}
      {pasteAssist ? (
        <PasteBox
          language={language}
          onPasteText={(text) => {
            setPasteAssist(false);
            const editor = editorRef.current;
            if (!editor) return;
            if (document.activeElement !== editor) editor.focus();
            // The caret left the editor with the focus — put it back where the
            // paste belongs before inserting.
            setSelectionOffsets(editor, selection.start, selection.end);
            insertPlainText(text);
            sync();
          }}
          onClose={() => {
            setPasteAssist(false);
            editorRef.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}

interface PasteBoxProps {
  readonly language: Language;
  readonly onPasteText: (text: string) => void;
  readonly onClose: () => void;
}

/**
 * Where the clinician pastes when the page may not read the clipboard itself.
 *
 * Sandboxed frames can refuse `navigator.clipboard` and `execCommand('paste')`,
 * but the browser's own paste event never fails: pressing Ctrl+V (or using the
 * context menu) in this box delivers the clipboard content to the editor.
 */
function PasteBox({ language, onPasteText, onClose }: PasteBoxProps): JSX.Element {
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    areaRef.current?.focus();
  }, []);

  return (
    <div
      className="notice-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t('formatPaste', language)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="notice-dialog paste-box">
        <p className="notice-message">{t('pasteFallback', language)}</p>
        <textarea
          ref={areaRef}
          className="paste-area"
          aria-label={t('formatPaste', language)}
          dir="auto"
          onPaste={(event) => {
            event.preventDefault();
            const text = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
            if (text !== '') onPasteText(text);
          }}
        />
        <div className="update-actions">
          <button type="button" className="button" onClick={onClose}>
            {t('noticeOk', language)}
          </button>
        </div>
      </section>
    </div>
  );
}

export interface FormatToolbarProps {
  readonly anchor: HTMLElement | null;
  readonly format: TextFormat;
  readonly language: Language;
  readonly onAction: (action: FormatAction) => void;
  readonly onEditAction?: (action: EditAction) => void;
  /** The section title the bar aligns with; `anchor`'s top edge is the fallback. */
  readonly titleAnchorRef?: RefObject<HTMLElement | null>;
  readonly suggestions?: readonly string[];
  /** `column` stacks the suggestion chips one below the other. */
  readonly suggestionLayout?: 'row' | 'column';
  readonly onSuggestion?: (word: string) => void;
  readonly onDismiss?: () => void;
}

/** Fallback metrics before the stack has been measured after its first paint. */
const TOOLBAR_ESTIMATE = { width: 340, height: 36 };

/** Keeps a dragged bar fully inside the viewport with a small margin. */
function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/**
 * Floating editing bar: clipboard tools (written as words, not icons), text
 * styling, font size — and, under it, the fixed conclusion suggestions.
 *
 * The whole stack is rendered in a portal with fixed coordinates so it keeps a
 * readable, clickable size while the page itself is CSS-scaled to fit the
 * window. By default its vertical position follows the *title* of the section
 * being edited (the printed "Report"/"Conclusion" heading), and every button
 * owns a fixed slot so no control can ever cover another — the dismiss ✕
 * included. The grip at the head of the bar lets the clinician drag the whole
 * stack anywhere on the screen; once dragged, the bar keeps that spot and the
 * automatic anchoring stops fighting the hand that moved it.
 */
export function FormatToolbar({
  anchor,
  titleAnchorRef,
  format,
  language,
  onAction,
  onEditAction,
  suggestions = [],
  suggestionLayout = 'row',
  onSuggestion,
  onDismiss,
}: FormatToolbarProps): JSX.Element | null {
  const stackRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const [manual, setManual] = useState(false);
  const dragOffset = useRef<{ dx: number; dy: number } | null>(null);

  useLayoutEffect(() => {
    if (!anchor || typeof window === 'undefined') return;
    const update = (): void => {
      // A manually dragged bar owns its position; scrolling must not yank it back.
      if (dragOffset.current !== null || manual) return;
      const stack = stackRef.current;
      const width = stack?.offsetWidth || TOOLBAR_ESTIMATE.width;
      const height = stack?.offsetHeight || TOOLBAR_ESTIMATE.height;
      // "Above the titles": the stack's bottom edge rests just above the
      // heading of the section being typed in ("Report" / "Conclusion").
      const level = (titleAnchorRef?.current ?? anchor).getBoundingClientRect();
      const top = Math.max(8, Math.min(level.top - height - 8, window.innerHeight - height - 8));
      // Aligned to the editing box's end edge, clamped inside the viewport.
      const edge = anchor.getBoundingClientRect();
      const left = Math.max(8, Math.min(edge.right - width, window.innerWidth - width - 8));
      setPosition((previous) =>
        previous && previous.left === left && previous.top === top ? previous : { left, top },
      );
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  });

  /** Starts a pointer drag from the grip: the bar follows the finger/pointer. */
  const beginDrag = (event: React.PointerEvent<HTMLButtonElement>): void => {
    event.preventDefault();
    const stack = stackRef.current;
    if (!stack) return;
    const rect = stack.getBoundingClientRect();
    dragOffset.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    setManual(true);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const moveDrag = (event: React.PointerEvent<HTMLButtonElement>): void => {
    const offset = dragOffset.current;
    if (!offset || typeof window === 'undefined') return;
    const width = stackRef.current?.offsetWidth || TOOLBAR_ESTIMATE.width;
    const height = stackRef.current?.offsetHeight || TOOLBAR_ESTIMATE.height;
    const left = clamp(event.clientX - offset.dx, 8, window.innerWidth - width - 8);
    const top = clamp(event.clientY - offset.dy, 8, window.innerHeight - height - 8);
    setPosition((previous) =>
      previous && previous.left === left && previous.top === top ? previous : { left, top },
    );
  };

  const endDrag = (event: React.PointerEvent<HTMLButtonElement>): void => {
    if (dragOffset.current === null) return;
    dragOffset.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  if (!anchor || typeof document === 'undefined') return null;

  const formatButtons: {
    action: FormatAction;
    label: string;
    content: JSX.Element;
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
      action: 'grow',
      label: t('formatEnlarge', language),
      content: (
        <span>
          A<sup>+</sup>
        </span>
      ),
      active: format.scale > 1,
      modifier: 'is-size is-grow',
    },
    {
      action: 'shrink',
      label: t('formatShrink', language),
      content: (
        <span className="shrink-glyph">
          A<sup>−</sup>
        </span>
      ),
      modifier: 'is-size is-shrink',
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

  // Clipboard tools are written as words, not icons: the clinician reads
  // "قص / نسخ / لصق" at a glance instead of decoding a glyph.
  const clipButtons: {
    action: EditAction;
    label: string;
    text: string;
  }[] = [
    { action: 'cut', label: t('formatCut', language), text: t('cut', language) },
    { action: 'copy', label: t('formatCopy', language), text: t('copy', language) },
    { action: 'paste', label: t('formatPaste', language), text: t('paste', language) },
  ];

  return createPortal(
    <div
      ref={stackRef}
      className="editor-float-stack"
      style={{
        left: position?.left ?? 0,
        top: position?.top ?? 0,
        visibility: position ? 'visible' : 'hidden',
      }}
    >
      <div
        className="format-toolbar"
        role="toolbar"
        aria-label={t('formatting', language)}
        // The editor must keep its selection while a button is pressed.
        onMouseDown={(event) => event.preventDefault()}
      >
        {/* Drag grip: pick the bar up and park it anywhere on the screen. */}
        <button
          type="button"
          className="format-button is-drag"
          aria-label={t('formatDrag', language)}
          title={t('formatDrag', language)}
          onPointerDown={beginDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="9" cy="6" r="1.6" />
            <circle cx="15" cy="6" r="1.6" />
            <circle cx="9" cy="12" r="1.6" />
            <circle cx="15" cy="12" r="1.6" />
            <circle cx="9" cy="18" r="1.6" />
            <circle cx="15" cy="18" r="1.6" />
          </svg>
        </button>
        <span className="format-divider" aria-hidden="true" />
        {clipButtons.map((button) => (
          <button
            key={button.action}
            type="button"
            className={`format-button is-clip is-${button.action}`}
            aria-label={button.label}
            title={button.label}
            onClick={() => onEditAction?.(button.action)}
          >
            <span className="clip-label">{button.text}</span>
          </button>
        ))}
        <span className="format-divider" aria-hidden="true" />
        {formatButtons.map((button) => (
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
        {/* The dismiss ✕ owns the final slot: nothing can ever cover it. */}
        {onDismiss ? (
          <>
            <span className="format-divider" aria-hidden="true" />
            <button
              type="button"
              className="format-button is-dismiss"
              aria-label={t('formatDismiss', language)}
              title={t('formatDismiss', language)}
              onClick={onDismiss}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                <path strokeLinecap="round" d="m7 7 10 10M17 7 7 17" />
              </svg>
            </button>
          </>
        ) : null}
      </div>
      {suggestions.length > 0 && onSuggestion ? (
        <div
          className={`suggestion-bar${suggestionLayout === 'column' ? ' is-vertical' : ''}`}
          role="listbox"
          aria-label={t('suggestions', language)}
          onMouseDown={(event) => event.preventDefault()}
        >
          {suggestions.map((word) => (
            <button
              key={word}
              type="button"
              role="option"
              aria-selected="false"
              className="suggestion-chip"
              onClick={() => onSuggestion(word)}
            >
              {word}
            </button>
          ))}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
