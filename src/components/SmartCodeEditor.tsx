import React, { useLayoutEffect, useMemo, useRef } from 'react';

const INDENT = '  '; // 2 espais

const OPEN_TO_CLOSE: Record<string, string> = {
  '(': ')',
  '{': '}',
  '[': ']',
  '"': '"',
  "'": "'",
};

const CLOSE_CHARS = new Set([')', '}', ']', '"', "'"]);

const DOUBLE_ENTER_PAIRS: Record<string, string> = {
  '{': '}',
  '[': ']',
  '(': ')',
};

const INDENT_TRIGGER_END = new Set(['{', '[', ':']);

interface SelectionTarget {
  start: number;
  end: number;
}

interface SmartCodeEditorProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  rows?: number;
}

export const SmartCodeEditor: React.FC<SmartCodeEditorProps> = ({
  id = 'snippet-code',
  value,
  onChange,
  placeholder = 'Enganxa o escriu aquí el teu codi...',
  rows = 12,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const pendingSelectionRef = useRef<SelectionTarget | null>(null);

  const lineCount = useMemo(() => {
    if (!value) return 1;
    return value.split(/\r\n|\r|\n/).length;
  }, [value]);

  const lineNumbers = useMemo(() => {
    return Array.from({ length: Math.max(lineCount, 1) }, (_, idx) => idx + 1);
  }, [lineCount]);

  useLayoutEffect(() => {
    const target = pendingSelectionRef.current;
    const textarea = textareaRef.current;
    if (target && textarea) {
      textarea.selectionStart = target.start;
      textarea.selectionEnd = target.end;
      pendingSelectionRef.current = null;
    }
  }, [value]);

  const applyEdit = (nextValue: string, selStart: number, selEnd = selStart) => {
    pendingSelectionRef.current = { start: selStart, end: selEnd };
    onChange(nextValue);
  };

  const handleScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const textarea = e.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const hasSelection = start !== end;
    const before = value.slice(0, start);
    const selected = value.slice(start, end);
    const after = value.slice(end);
    const charBefore = start > 0 ? value[start - 1] : '';
    const charAfter = end < value.length ? value[end] : '';

    // 1. Tab i Shift+Tab (indentació de 2 espais / desindentació)
    if (e.key === 'Tab') {
      e.preventDefault();

      if (e.shiftKey) {
        // Desindentar la línia actual o totes les línies seleccionades
        const blockStart = value.lastIndexOf('\n', start - 1) + 1;
        const blockEndRaw = value.indexOf('\n', end);
        const blockEnd = blockEndRaw === -1 ? value.length : blockEndRaw;
        const blockText = value.slice(blockStart, blockEnd);
        const lines = blockText.split('\n');

        let removedBeforeStart = 0;
        let totalRemoved = 0;

        const updatedLines = lines.map((line, index) => {
          let removed = 0;
          if (line.startsWith(INDENT)) {
            removed = INDENT.length;
          } else if (line.startsWith('\t')) {
            removed = 1;
          } else if (line.startsWith(' ')) {
            removed = 1;
          }
          if (index === 0) {
            removedBeforeStart = Math.min(removed, start - blockStart);
          }
          totalRemoved += removed;
          return line.slice(removed);
        });

        const nextValue = value.slice(0, blockStart) + updatedLines.join('\n') + value.slice(blockEnd);
        const nextStart = Math.max(blockStart, start - removedBeforeStart);
        const nextEnd = Math.max(nextStart, end - totalRemoved);
        applyEdit(nextValue, nextStart, nextEnd);
        return;
      }

      if (hasSelection && selected.includes('\n')) {
        // Indentar múltiples línies seleccionades
        const blockStart = value.lastIndexOf('\n', start - 1) + 1;
        const blockEndRaw = value.indexOf('\n', end);
        const blockEnd = blockEndRaw === -1 ? value.length : blockEndRaw;
        const blockText = value.slice(blockStart, blockEnd);
        const lines = blockText.split('\n');
        const indentedBlock = lines.map((line) => INDENT + line).join('\n');
        const nextValue = value.slice(0, blockStart) + indentedBlock + value.slice(blockEnd);
        applyEdit(nextValue, start + INDENT.length, end + INDENT.length * lines.length);
        return;
      }

      // Tab simple: inserir 2 espais
      applyEdit(before + INDENT + after, start + INDENT.length);
      return;
    }

    // 2. Enter amb auto-indentació i salt doble en {|}, [|], (|)
    if (e.key === 'Enter') {
      e.preventDefault();

      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const lineBeforeCursor = value.slice(lineStart, start);
      const indentMatch = lineBeforeCursor.match(/^[\t ]*/);
      const currentIndent = indentMatch ? indentMatch[0] : '';

      // Cas especial: Enter just entre parelles {|} [|] (|)
      if (!hasSelection && DOUBLE_ENTER_PAIRS[charBefore] === charAfter) {
        const insertion = `\n${currentIndent}${INDENT}\n${currentIndent}`;
        const cursorPos = start + 1 + currentIndent.length + INDENT.length;
        applyEdit(before + insertion + after, cursorPos);
        return;
      }

      // Cas bloc: línia anterior acaba amb {, [ o :
      const trimmedBefore = lineBeforeCursor.trimEnd();
      const lastNonSpace = trimmedBefore.length > 0 ? trimmedBefore[trimmedBefore.length - 1] : '';
      const extraIndent = INDENT_TRIGGER_END.has(lastNonSpace) ? INDENT : '';
      const insertion = `\n${currentIndent}${extraIndent}`;
      applyEdit(before + insertion + after, start + insertion.length);
      return;
    }

    // 3. Backspace intel·ligent per eliminar parelles buides () {} [] "" ''
    if (e.key === 'Backspace' && !hasSelection && start > 0 && end < value.length) {
      if (OPEN_TO_CLOSE[charBefore] === charAfter) {
        e.preventDefault();
        applyEdit(value.slice(0, start - 1) + value.slice(end + 1), start - 1);
        return;
      }
    }

    // 4. Si ja hi ha el caràcter de tancament a la dreta, saltar-lo sense duplicar
    if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !hasSelection &&
      CLOSE_CHARS.has(e.key) &&
      charAfter === e.key &&
      charBefore !== '\\'
    ) {
      e.preventDefault();
      textarea.selectionStart = start + 1;
      textarea.selectionEnd = start + 1;
      return;
    }

    // 5. Tancament automàtic per a ( { [ " '
    if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      OPEN_TO_CLOSE[e.key] &&
      charBefore !== '\\'
    ) {
      e.preventDefault();
      const closing = OPEN_TO_CLOSE[e.key];
      if (hasSelection) {
        applyEdit(before + e.key + selected + closing + after, start + 1, end + 1);
      } else {
        applyEdit(before + e.key + closing + after, start + 1);
      }
    }
  };

  return (
    <div className="flex border border-[#30363d] rounded-md overflow-hidden bg-[#0d1117] focus-within:ring-2 focus-within:ring-[#58a6ff] focus-within:border-[#58a6ff] transition-shadow">
      {/* Columna sincronitzada de números de línia */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="select-none overflow-hidden bg-[#0d1117] border-r border-[#21262d] py-3 px-2.5 text-right font-mono text-[13px] leading-[1.6] text-[#7d8590] tabular-nums shrink-0 min-w-[44px]"
        style={{ maxHeight: `${rows * 1.6 + 1.5}rem` }}
      >
        {lineNumbers.map((num) => (
          <div key={num}>{num}</div>
        ))}
      </div>

      {/* Àrea editable nativa */}
      <textarea
        ref={textareaRef}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        onScroll={handleScroll}
        rows={rows}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        placeholder={placeholder}
        className="flex-1 w-full min-w-0 py-3 px-3.5 text-[13px] leading-[1.6] font-mono bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] focus:outline-none resize-y overflow-auto whitespace-pre"
        style={{ maxHeight: '60vh' }}
      />
    </div>
  );
};
