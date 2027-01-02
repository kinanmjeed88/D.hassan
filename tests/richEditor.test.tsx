import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { FormatToolbar, RichTextEditor } from '@/ui/components/RichTextEditor';
import {
  escapeHtml,
  readRichText,
  richTextToHtml,
  selectionOffsets,
  setSelectionOffsets,
} from '@/ui/richTextDom';
import { PLAIN_FORMAT, richTextOf, type RichText } from '@/core/richText';
import { FIXED_CONCLUSION_SUGGESTIONS } from '@/data/conclusions';
import { patchTextInPlace } from '@/ui/richTextDom';

/** Selects `[start, end)` of the editor's text, the way a mouse drag would. */
function select(root: HTMLElement, start: number, end: number): void {
  act(() => {
    setSelectionOffsets(root, start, end);
    document.dispatchEvent(new Event('selectionchange'));
  });
}

function renderEditor(value: RichText) {
  const onChange = vi.fn();
  const view = render(
    <RichTextEditor
      value={value}
      language="en"
      placeholder="Report findings"
      ariaLabel="Report"
      onChange={onChange}
    />,
  );
  const editor = screen.getByLabelText('Report');
  return { ...view, editor, onChange };
}

function lastRich(onChange: ReturnType<typeof vi.fn>): RichText {
  const calls = onChange.mock.calls;
  return calls[calls.length - 1]![0] as RichText;
}

describe('rich text editor', () => {
  it('renders the model as styled text and reads it back unchanged', () => {
    const value = richTextOf('Severe mitral regurgitation', [
      { start: 0, end: 6, format: { bold: true, underline: true, scale: 1.3 } },
    ]);
    const { editor } = renderEditor(value);
    expect(editor.textContent).toBe('Severe mitral regurgitation');
    expect(editor.querySelector('span')?.style.fontWeight).toBe('700');

    expect(readRichText(editor)).toEqual(value);
  });

  it('formats only the selected characters when a toolbar button is pressed', () => {
    const { editor, onChange } = renderEditor(richTextOf('Severe mitral regurgitation'));
    fireEvent.focus(editor);
    select(editor, 7, 13);

    fireEvent.click(screen.getByRole('button', { name: 'Bold (Ctrl+B)' }));

    const next = lastRich(onChange);
    expect(next.text).toBe('Severe mitral regurgitation');
    expect(next.spans).toEqual([{ start: 7, end: 13, format: { bold: true, underline: false, scale: 1 } }]);
    // The box itself shows the emphasis, and nothing before the selection does.
    expect(editor.querySelectorAll('span')).toHaveLength(1);
    expect(editor.querySelector('span')?.textContent).toBe('mitral');
  });

  it('enlarges and underlines the same selection independently', () => {
    const { editor, onChange } = renderEditor(richTextOf('Severe mitral regurgitation'));
    fireEvent.focus(editor);
    select(editor, 7, 13);

    fireEvent.click(screen.getByRole('button', { name: 'Enlarge selected text' }));
    expect(lastRich(onChange).spans[0]!.format.scale).toBe(1.3);

    fireEvent.click(screen.getByRole('button', { name: 'Underline (Ctrl+U)' }));
    const spans = lastRich(onChange).spans;
    expect(spans).toHaveLength(1);
    expect(spans[0]!.format).toEqual({ bold: false, underline: true, scale: 1.3 });
  });

  it('unformats the selection again with the clear button', () => {
    const value = richTextOf('Severe mitral regurgitation', [
      { start: 0, end: 6, format: { bold: true, underline: true, scale: 1.6 } },
    ]);
    const { editor, onChange } = renderEditor(value);
    fireEvent.focus(editor);
    select(editor, 0, 6);

    fireEvent.click(screen.getByRole('button', { name: 'Clear formatting' }));
    expect(lastRich(onChange).spans).toEqual([]);
  });

  it('supports the usual keyboard shortcuts', () => {
    const { editor, onChange } = renderEditor(richTextOf('Severe mitral regurgitation'));
    fireEvent.focus(editor);
    select(editor, 0, 6);

    fireEvent.keyDown(editor, { key: 'b', ctrlKey: true });
    expect(lastRich(onChange).spans[0]!.format.bold).toBe(true);

    fireEvent.keyDown(editor, { key: 'u', ctrlKey: true });
    expect(lastRich(onChange).spans[0]!.format.underline).toBe(true);
  });

  it('formats the word under the caret when nothing is selected', () => {
    const { editor, onChange } = renderEditor(richTextOf('Severe mitral regurgitation'));
    fireEvent.focus(editor);
    select(editor, 9, 9);

    fireEvent.keyDown(editor, { key: 'b', metaKey: true });
    expect(lastRich(onChange).spans).toEqual([
      { start: 7, end: 13, format: { bold: true, underline: false, scale: 1 } },
    ]);
  });

  it('reads typed text back without losing the emphasis already in the box', () => {
    const value = richTextOf('Severe', [
      { start: 0, end: 6, format: { bold: true, underline: false, scale: 1 } },
    ]);
    const { editor, onChange } = renderEditor(value);

    // Simulates the browser appending characters at the caret: the styled span
    // stays, the new text is plain.
    editor.append(document.createTextNode(' mitral'));
    fireEvent.input(editor);
    const next = lastRich(onChange);
    expect(next.text).toBe('Severe mitral');
    expect(next.spans).toEqual([{ start: 0, end: 6, format: { bold: true, underline: false, scale: 1 } }]);
  });

  it('accepts external updates without losing them on re-render', () => {
    const { editor, rerender } = renderEditor(richTextOf('First report'));
    const restored = richTextOf('Restored report', [
      { start: 0, end: 8, format: { bold: true, underline: false, scale: 1 } },
    ]);
    rerender(
      <RichTextEditor
        value={restored}
        language="en"
        placeholder="Report findings"
        ariaLabel="Report"
        onChange={vi.fn()}
      />,
    );
    expect(editor.textContent).toBe('Restored report');
    expect(readRichText(editor)).toEqual(restored);
  });

  it('pastes plain text only, never foreign markup', () => {
    const { editor, onChange } = renderEditor(richTextOf('Report'));
    select(editor, 6, 6);
    const clipboardData = {
      getData: vi.fn(() => '<b style="color:red">bold</b>'),
    };
    fireEvent.paste(editor, { clipboardData });
    expect(clipboardData.getData).toHaveBeenCalledWith('text/plain');
    expect(lastRich(onChange).text).toBe('Report<b style="color:red">bold</b>');
    expect(editor.querySelector('b')).toBeNull();
  });

  it('falls back to the paste box when the clipboard cannot be read', async () => {
    const { editor, onChange } = renderEditor(richTextOf('Normal lv size'));
    fireEvent.focus(editor);
    select(editor, 14, 14);

    fireEvent.click(screen.getByRole('button', { name: 'Paste (Ctrl+V)' }));

    // The paste box takes over: the browser's own paste event still works.
    const box = await screen.findByRole('dialog', { name: 'Paste (Ctrl+V)' });
    const area = within(box).getByRole('textbox');
    fireEvent.paste(area, { clipboardData: { getData: () => ' mild mr' } });

    // The text lands at the remembered caret, not wherever focus wandered.
    expect(lastRich(onChange).text).toBe('Normal lv size mild mr');
  });

  it('opens every new line with a capital letter while typing', () => {
    const { editor, onChange } = renderEditor(richTextOf(''));
    fireEvent.focus(editor);
    editor.append(document.createTextNode('normal lv size'));
    fireEvent.input(editor);
    expect(lastRich(onChange).text).toBe('Normal lv size');

    editor.append(document.createTextNode('\nand mild mr'));
    fireEvent.input(editor);
    expect(lastRich(onChange).text).toBe('Normal lv size\nAnd mild mr');
    // The in-place capitalisation keeps the literal break inside the text node
    // (the surface is pre-wrap, so it renders the same line) instead of
    // rebuilding the DOM around a <br> — the keyboard's IME state survives.
    expect(editor.querySelectorAll('br')).toHaveLength(0);
    expect((editor.lastChild as Text).data.includes('\nAnd')).toBe(true);
    expect(readRichText(editor).text).toBe('Normal lv size\nAnd mild mr');
  });

  it('capitalises the line start in place, without rebuilding the editor DOM', () => {
    const { editor, onChange } = renderEditor(richTextOf(''));
    fireEvent.focus(editor);
    // The text node is captured before the edit: an innerHTML rewrite (the old
    // behaviour) replaces it and desyncs the Android keyboard until refocus —
    // Backspace then deletes nothing. The in-place patch must keep the node.
    const node = document.createTextNode('normal');
    editor.append(node);
    fireEvent.input(editor);

    expect(editor.textContent).toBe('Normal');
    expect(lastRich(onChange).text).toBe('Normal');
    // The very same text node survived — the DOM was never reset.
    expect(editor.firstChild).toBe(node);
  });

  it('keeps the caret after the first letter of a line it capitalises', () => {
    const { editor } = renderEditor(richTextOf(''));
    fireEvent.focus(editor);
    editor.append(document.createTextNode('n'));
    // The caret stands right after the freshly typed letter — exactly at the
    // end boundary of the region the capitalisation patches. The DOM
    // "replace data" rule snaps such a boundary back to the region START, so
    // without the explicit restore the caret lands before the letter: the
    // beginning of the sentence (reported on device on both platforms).
    select(editor, 1, 1);
    fireEvent.input(editor);

    expect(editor.textContent).toBe('N');
    expect(selectionOffsets(editor)).toEqual({ start: 1, end: 1 });
  });

  it('moves to a new line with a single Enter', () => {
    const { editor, onChange } = renderEditor(richTextOf('Normal lv size'));
    fireEvent.focus(editor);
    select(editor, 14, 14);

    fireEvent.keyDown(editor, { key: 'Enter' });
    // One press, one line: the break is a real line the caret can sit on.
    expect(lastRich(onChange).text).toBe('Normal lv size\n');
    expect(editor.querySelectorAll('br')).toHaveLength(1);
    expect(readRichText(editor).text).toBe('Normal lv size\n');

    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(lastRich(onChange).text).toBe('Normal lv size\n\n');
    expect(readRichText(editor).text).toBe('Normal lv size\n\n');
  });

  it('still breaks the line when the browser has just rebuilt the selection', () => {
    const { editor, onChange } = renderEditor(richTextOf('Normal lv size'));
    fireEvent.focus(editor);
    select(editor, 14, 14);
    // A collapsed selection outside the editor (the browser rebuilt it while
    // the surface was repainted) must not swallow the press.
    const outside = document.createElement('p');
    document.body.append(outside);
    act(() => {
      const selection = window.getSelection()!;
      const range = document.createRange();
      range.selectNodeContents(outside);
      selection.removeAllRanges();
      selection.addRange(range);
    });

    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(lastRich(onChange).text).toBe('Normal lv size\n');
    outside.remove();
  });

  it('lets the keyboard own Enter while an IME composition is live', () => {
    const { editor, onChange } = renderEditor(richTextOf(''));
    fireEvent.focus(editor);
    editor.append(document.createTextNode('ضغ'));
    fireEvent.input(editor);
    onChange.mockClear();

    fireEvent.compositionStart(editor);
    fireEvent.keyDown(editor, { key: 'Enter' });
    // The IME finishes the line itself; no second break is forced in.
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.compositionEnd(editor);
    // After the composition the break model is back in charge.
    select(editor, lastRich(onChange).text.length, lastRich(onChange).text.length);
    fireEvent.keyDown(editor, { key: 'Enter' });
    expect(lastRich(onChange).text.endsWith('\n')).toBe(true);
  });

  it('reads a native block break as a new line', () => {
    const { editor, onChange } = renderEditor(richTextOf(''));
    // What Chromium/IME insert for their own Enter key.
    editor.innerHTML = '<div>first line</div><div>second line</div>';
    fireEvent.input(editor);
    // Line starts are capitalized by the same pipeline that runs while typing.
    expect(lastRich(onChange).text).toBe('First line\nSecond line');
  });

  it('reads an empty native block as one break, not two', () => {
    const { editor, onChange } = renderEditor(richTextOf(''));
    // Chromium's own Enter at the end of a line: the empty second block's
    // break is its leading <br> — the boundary must not double it.
    editor.innerHTML = '<div>first line</div><div><br></div>';
    fireEvent.input(editor);
    expect(lastRich(onChange).text).toBe('First line\n');
  });

  it('capitalises the folded letter while Shift or CapsLock is held', () => {
    const onChange = vi.fn();
    const view = render(
      <RichTextEditor
        value={richTextOf('Normal ')}
        language="en"
        placeholder="Report findings"
        ariaLabel="Report"
        entryLanguage="en"
        onChange={onChange}
      />,
    );
    const editor = screen.getByLabelText('Report');
    fireEvent.focus(editor);
    // The keystroke carries the modifier (Shift held; CapsLock is the same
    // signal from getModifierState) while the Arabic layout types a base letter.
    fireEvent.keyDown(editor, { key: 'l', shiftKey: true });
    editor.append(document.createTextNode('ى'));
    fireEvent.input(editor);
    // ى is the letter "n" on the Arabic (101) layout — now capitalised.
    expect(editor.textContent).toBe('Normal N');
    view.unmount();
  });

  it('offers the fixed conclusion phrases from the first typed letter, in list order', () => {
    const view = render(
      <RichTextEditor
        value={richTextOf('')}
        language="en"
        placeholder="Conclusion"
        ariaLabel="Conclusion"
        fixedSuggestions={FIXED_CONCLUSION_SUGGESTIONS}
        suggestionLayout="column"
        onChange={vi.fn()}
      />,
    );
    const editor = screen.getByLabelText('Conclusion');
    fireEvent.focus(editor);
    editor.append(document.createTextNode('m'));
    fireEvent.input(editor);
    select(editor, 1, 1);

    // One typed letter is enough. The chips keep the data file's order — no
    // alphabetical re-sort — and stack vertically so long phrases stay readable.
    const bar = screen.getByRole('listbox', { name: 'Word suggestions' });
    expect(bar.classList.contains('is-vertical')).toBe(true);
    const words = within(bar).getAllByRole('option');
    expect(words.map((option) => option.textContent)).toEqual([
      'Moderate LV systolic dysfunction',
      'Mild LV systolic dysfunction',
      'Mild LVH',
    ]);

    fireEvent.click(words[1]!);
    // The chosen phrase replaces the fragment under the caret.
    expect(editor.textContent).toBe('Mild LV systolic dysfunction');
    view.unmount();
  });

  it('offers nothing once the typed fragment can no longer start a fixed phrase', () => {
    const view = render(
      <RichTextEditor
        value={richTextOf('')}
        language="en"
        placeholder="Conclusion"
        ariaLabel="Conclusion"
        fixedSuggestions={FIXED_CONCLUSION_SUGGESTIONS}
        onChange={vi.fn()}
      />,
    );
    const editor = screen.getByLabelText('Conclusion');
    fireEvent.focus(editor);
    editor.append(document.createTextNode('Mild LVH'));
    fireEvent.input(editor);
    select(editor, 8, 8);

    // The completed phrase is never offered again, and 'LVH' starts no other one.
    expect(screen.queryByRole('listbox')).toBeNull();
    view.unmount();
  });

  it('keeps the report box free of suggestions entirely', () => {
    const { editor } = renderEditor(richTextOf(''));
    fireEvent.focus(editor);
    editor.append(document.createTextNode('m'));
    fireEvent.input(editor);
    select(editor, 1, 1);

    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('folds Arabic keyboard output to English when the entry language is fixed', () => {
    const view = render(
      <RichTextEditor
        value={richTextOf('')}
        language="en"
        placeholder="Report findings"
        ariaLabel="Report"
        entryLanguage="en"
        onChange={vi.fn()}
      />,
    );
    const editor = screen.getByLabelText('Report');
    fireEvent.focus(editor);
    // What an Arabic keyboard types for the keys N-o-r: ى خ ق.
    editor.append(document.createTextNode('ىخق'));
    fireEvent.input(editor);
    // The box writes English whatever the keyboard is.
    expect(editor.textContent).toBe('Nor');
    view.unmount();
  });

  it('keeps the caret after every folded character, so the word builds in order', () => {
    // The Windows fold patches EVERY typed character in place; each patch is a
    // DOM "replace data" whose replaced region ends exactly at the caret. The
    // spec (and Chromium) snaps such a caret back to the region start, so
    // without the explicit restore every letter lands BEFORE the previous one
    // — the caret permanently parked at the beginning of the word.
    const view = render(
      <RichTextEditor
        value={richTextOf('')}
        language="en"
        placeholder="Report findings"
        ariaLabel="Report"
        entryLanguage="en"
        onChange={vi.fn()}
      />,
    );
    const editor = screen.getByLabelText('Report');
    fireEvent.focus(editor);

    const typeKey = (char: string): void => {
      editor.append(document.createTextNode(char));
      select(editor, editor.textContent!.length, editor.textContent!.length);
      fireEvent.input(editor);
    };
    // What an Arabic keyboard types for the keys N-o-r.
    typeKey('ى');
    typeKey('خ');
    typeKey('ق');

    expect(editor.textContent).toBe('Nor');
    expect(selectionOffsets(editor)).toEqual({ start: 3, end: 3 });
    view.unmount();
  });

  it('never rewrites content that was already in the box', () => {
    const onChange = vi.fn();
    const view = render(
      <RichTextEditor
        value={richTextOf('الضغط طبيعي')}
        language="en"
        placeholder="Report findings"
        ariaLabel="Report"
        entryLanguage="en"
        onChange={onChange}
      />,
    );
    const editor = screen.getByLabelText('Report');
    fireEvent.focus(editor);
    editor.append(document.createTextNode('م'));
    fireEvent.input(editor);

    // Only the newly typed character is folded; the Arabic sentence stays.
    const next = lastRich(onChange);
    expect(next.text.startsWith('الضغط طبيعي')).toBe(true);
    expect(next.text.endsWith('l')).toBe(true);
    expect(editor.textContent).toBe(`الضغط طبيعي${'l'}`);
    view.unmount();
  });

  it('keeps cut, copy, paste and both size steps in the editing bar', () => {
    const { editor } = renderEditor(richTextOf('Severe mitral regurgitation'));
    fireEvent.focus(editor);
    expect(screen.getByRole('button', { name: 'Cut (Ctrl+X)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy (Ctrl+C)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Paste (Ctrl+V)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Shrink selected text' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enlarge selected text' })).toBeInTheDocument();
    // The dismiss ✕ always keeps its own slot at the end of the bar.
    expect(screen.getByRole('button', { name: 'Hide the editing bar' })).toBeInTheDocument();
    // The clipboard tools are written as words, not icons.
    expect(screen.getByRole('button', { name: 'Cut (Ctrl+X)' })).toHaveTextContent('Cut');
    expect(screen.getByRole('button', { name: 'Copy (Ctrl+C)' })).toHaveTextContent('Copy');
    expect(screen.getByRole('button', { name: 'Paste (Ctrl+V)' })).toHaveTextContent('Paste');
  });

  it('shows the formatting toolbar only while the box is focused', () => {
    const { editor } = renderEditor(richTextOf('Severe'));
    expect(screen.queryByRole('toolbar')).toBeNull();
    fireEvent.focus(editor);
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    fireEvent.blur(editor);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('marks the buttons that match the current selection', () => {
    const value = richTextOf('Severe', [
      { start: 0, end: 6, format: { bold: true, underline: false, scale: 1.6 } },
    ]);
    const onAction = vi.fn();
    render(
      <FormatToolbar
        anchor={document.createElement('div')}
        format={value.spans[0]!.format}
        language="en"
        onAction={onAction}
      />,
    );
    expect(screen.getByRole('button', { name: 'Bold (Ctrl+B)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Enlarge selected text' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Underline (Ctrl+U)' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});

describe('rich text dom bridge', () => {
  it('escapes markup so a clinical note can never inject html', () => {
    expect(escapeHtml('<script>&"')).toBe('&lt;script&gt;&amp;"');
    const html = richTextToHtml(richTextOf('<b>stenosis</b> & regurgitation'));
    expect(html).toBe('&lt;b&gt;stenosis&lt;/b&gt; &amp; regurgitation');
  });

  it('round-trips every supported style through the editor markup', () => {
    const value = richTextOf('A large underlined word\nand a second line', [
      { start: 2, end: 7, format: { bold: true, underline: false, scale: 1.3 } },
      { start: 8, end: 18, format: { bold: false, underline: true, scale: 1.6 } },
    ]);
    const root = document.createElement('div');
    root.innerHTML = richTextToHtml(value);
    const read = readRichText(root);
    expect(read.text).toBe(value.text);
    expect(read.spans).toEqual(value.spans);
  });

  it('reports no selection for a caret outside the editor', () => {
    const root = document.createElement('div');
    root.innerHTML = 'Report';
    const outside = document.createElement('p');
    outside.textContent = 'elsewhere';
    document.body.append(root, outside);
    const range = document.createRange();
    range.setStart(outside.firstChild!, 2);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    expect(selectionOffsets(root)).toBeNull();
    root.remove();
    outside.remove();
  });

  it('maps offsets onto the flattened text of nested spans', () => {
    const root = document.createElement('div');
    root.innerHTML = 'Severe <span style="font-weight:700">mitral</span> regurgitation';
    document.body.append(root);
    setSelectionOffsets(root, 7, 13);
    expect(selectionOffsets(root)).toEqual({ start: 7, end: 13 });
    expect(readRichText(root).spans).toEqual([
      { start: 7, end: 13, format: { bold: true, underline: false, scale: 1 } },
    ]);
    root.remove();
  });

  it('treats an empty editor as plain text', () => {
    const root = document.createElement('div');
    expect(readRichText(root)).toEqual(richTextOf(''));
    expect(readRichText(root).spans).toEqual([]);
    expect(PLAIN_FORMAT).toEqual({ bold: false, underline: false, scale: 1 });
  });

  it('patches characters in place across text nodes and breaks', () => {
    const root = document.createElement('div');
    root.innerHTML = 'ab<br>cd';
    const first = root.firstChild;
    const second = root.lastChild;

    expect(patchTextInPlace(root, 'ab\ncd', 'ab\nCd')).toBe(true);
    // The break node and both text nodes survived untouched in identity.
    expect(root.firstChild).toBe(first);
    expect(root.lastChild).toBe(second);
    expect((second as Text).data).toBe('Cd');
    expect(root.textContent).toBe('abCd');
  });

  it('restores the caret that sits at the end of the patched character', () => {
    // The DOM "replace data" algorithm snaps a boundary at offset+count back
    // to offset; patchTextInPlace must put the selection back afterwards.
    const root = document.createElement('div');
    root.innerHTML = 'h';
    document.body.append(root);
    setSelectionOffsets(root, 1, 1);

    expect(patchTextInPlace(root, 'h', 'H')).toBe(true);
    expect(selectionOffsets(root)).toEqual({ start: 1, end: 1 });
    root.remove();
  });

  it('restores a non-collapsed selection across an in-place patch', () => {
    const root = document.createElement('div');
    root.innerHTML = 'ab';
    document.body.append(root);
    setSelectionOffsets(root, 1, 2);

    expect(patchTextInPlace(root, 'ab', 'Ab')).toBe(true);
    expect(selectionOffsets(root)).toEqual({ start: 1, end: 2 });
    root.remove();
  });

  it('reports failure for a non-length-preserving change and nothing for a no-op', () => {
    const root = document.createElement('div');
    root.innerHTML = 'abc';
    expect(patchTextInPlace(root, 'abc', 'ab')).toBe(false);
    expect(patchTextInPlace(root, 'abc', 'abc')).toBe(true);
  });
});
