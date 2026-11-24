'use client';

import { useEffect, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import {
  HighlightStyle,
  StreamLanguage,
  syntaxHighlighting,
} from '@codemirror/language';
import { stex } from '@codemirror/legacy-modes/mode/stex';
import { tags } from '@lezer/highlight';

const cobaltLatexHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#0007CD', fontWeight: '600' },
  { tag: tags.atom, color: '#2E3BFF', fontWeight: '600' },
  { tag: tags.tagName, color: '#0007CD' },
  { tag: tags.bracket, color: '#3B4266' },
  { tag: tags.comment, color: '#4F5880', fontStyle: 'italic' },
  { tag: tags.string, color: '#0D7A56' },
  { tag: tags.number, color: '#B45309' },
  { tag: tags.operator, color: '#00059E' },
]);

const cobaltEditorTheme = EditorView.theme({
  '&': {
    height: '100%',
    minHeight: '580px',
    maxHeight: '680px',
    fontSize: '13px',
    fontFamily: 'var(--font-mono)',
    backgroundColor: '#FFFFFF',
    color: '#0B102B',
  },
  '.cm-scroller': {
    overflow: 'auto',
    fontFamily: 'var(--font-mono)',
    lineHeight: '1.7',
  },
  '.cm-line': {
    padding: '4px 8px',
  },
  '.cm-gutters': {
    backgroundColor: '#F5F6FB',
    color: '#4F5880',
    borderRight: '1px solid #DCE0EF',
    fontSize: '12px',
  },
  '.cm-activeLineGutter': {
    backgroundColor: '#EEF0FF',
    color: '#0007CD',
    fontWeight: '600',
  },
  '.cm-activeLine': {
    backgroundColor: 'rgba(238, 240, 255, 0.55)',
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'rgba(0, 7, 205, 0.14) !important',
  },
  '.cm-cursor': {
    borderLeftColor: '#0007CD',
    borderLeftWidth: '2px',
  },
});

export function CodeMirrorTexEditor({
  value,
  onChange,
  onSelectionChange,
  onCompileShortcut,
}: {
  value: string;
  onChange: (nextValue: string) => void;
  onSelectionChange?: (snippet: string, rangeLabel: string | null) => void;
  onCompileShortcut?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const initialValueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onSelectionRef = useRef(onSelectionChange);
  const onCompileRef = useRef(onCompileShortcut);

  onChangeRef.current = onChange;
  onSelectionRef.current = onSelectionChange;
  onCompileRef.current = onCompileShortcut;

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const state = EditorState.create({
      doc: initialValueRef.current,
      extensions: [
        basicSetup,
        StreamLanguage.define(stex),
        syntaxHighlighting(cobaltLatexHighlight),
        cobaltEditorTheme,
        EditorView.lineWrapping,
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => {
              onCompileRef.current?.();
              return true;
            },
          },
          {
            key: 'Mod-s',
            run: () => {
              onCompileRef.current?.();
              return true;
            },
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
          if (update.selectionSet && onSelectionRef.current) {
            const sel = update.state.selection.main;
            if (sel.empty) {
              onSelectionRef.current('', null);
            } else {
              const snippet = update.state.sliceDoc(sel.from, sel.to);
              const startLine = update.state.doc.lineAt(sel.from).number;
              const endLine = update.state.doc.lineAt(sel.to).number;
              const label =
                startLine === endLine
                  ? `Line ${startLine}`
                  : `Lines ${startLine}–${endLine}`;
              onSelectionRef.current(snippet, label);
            }
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return (
    <div
      ref={containerRef}
      className="h-full min-h-[580px] overflow-hidden bg-[var(--bg-surface)]"
      aria-label="LaTeX resume code editor"
    />
  );
}
