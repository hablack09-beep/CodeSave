import React, { useMemo } from 'react';
import type { SupportedLanguage } from '../lib/formatters';

type TokenType =
  | 'plain'
  | 'comment'
  | 'string'
  | 'keyword'
  | 'number'
  | 'function'
  | 'type'
  | 'tag'
  | 'attr'
  | 'directive'
  | 'operator';

interface Token {
  type: TokenType;
  value: string;
}

// Paleta exacta de ressaltat de sintaxi GitHub Dark
const TOKEN_CLASS: Record<TokenType, string> = {
  plain: 'text-[#e6edf3]',
  comment: 'text-[#8b949e] italic',
  string: 'text-[#a5d6ff]',
  keyword: 'text-[#ff7b72]',
  number: 'text-[#79c0ff]',
  function: 'text-[#d2a8ff]',
  type: 'text-[#ffa657]',
  tag: 'text-[#7ee787]',
  attr: 'text-[#79c0ff]',
  directive: 'text-[#d2a8ff]',
  operator: 'text-[#ff7b72]',
};

const PYTHON_KEYWORDS = new Set([
  'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def',
  'del', 'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global',
  'if', 'import', 'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass',
  'raise', 'return', 'True', 'try', 'while', 'with', 'yield',
]);

const PYTHON_BUILTINS = new Set([
  'print', 'len', 'range', 'sum', 'int', 'str', 'float', 'bool', 'list', 'dict',
  'set', 'tuple', 'open', 'enumerate', 'zip', 'map', 'filter', 'Path', 'csv',
  'json', 'wraps', 'perf_counter',
]);

const JS_KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'default', 'delete', 'do', 'else', 'export', 'extends', 'false', 'finally',
  'for', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null',
  'of', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try',
  'typeof', 'undefined', 'var', 'void', 'while', 'require', 'module', 'exports',
]);

const JS_TYPES_CAD = new Set([
  'cuboid', 'roundedCuboid', 'cylinder', 'sphere', 'torus', 'circle', 'rectangle',
  'polygon', 'union', 'subtract', 'intersect', 'translate', 'rotate', 'scale',
  'mirror', 'colorize', 'extrudeLinear', 'extrudeRotate', 'jscad', 'Math', 'Array',
  'Object', 'Promise', 'String', 'Number', 'Boolean', 'console',
]);

const CPP_KEYWORDS = new Set([
  'alignas', 'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const',
  'constexpr', 'continue', 'default', 'delete', 'do', 'double', 'else', 'enum',
  'explicit', 'extern', 'false', 'float', 'for', 'friend', 'if', 'inline', 'int',
  'long', 'namespace', 'new', 'noexcept', 'nullptr', 'operator', 'private',
  'protected', 'public', 'return', 'short', 'signed', 'sizeof', 'static',
  'static_cast', 'struct', 'switch', 'template', 'this', 'throw', 'true', 'try',
  'typename', 'unsigned', 'using', 'virtual', 'void', 'volatile', 'while',
]);

const CPP_TYPES = new Set([
  'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'size_t',
  'std', 'array', 'vector', 'string', 'cout', 'cin', 'Serial', 'OUTPUT', 'INPUT',
  'HIGH', 'LOW', 'String', 'millis', 'pinMode', 'digitalWrite', 'digitalRead',
]);

const SQL_KEYWORDS = new Set([
  'create', 'table', 'if', 'not', 'exists', 'primary', 'key', 'default', 'null',
  'unique', 'references', 'on', 'delete', 'cascade', 'index', 'alter', 'enable',
  'row', 'level', 'security', 'drop', 'policy', 'for', 'select', 'insert', 'update',
  'all', 'using', 'with', 'check', 'into', 'values', 'conflict', 'do', 'nothing',
  'extension', 'desc', 'asc', 'and', 'or', 'true', 'false',
]);

const SQL_TYPES = new Set([
  'uuid', 'text', 'timestamptz', 'integer', 'bigint', 'boolean', 'jsonb', 'now',
  'gen_random_uuid', 'public',
]);

const GENERIC_KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'return', 'function', 'def', 'class', 'const',
  'let', 'var', 'import', 'from', 'export', 'true', 'false', 'null', 'None',
]);

function readString(code: string, start: number, quote: string): number {
  let i = start + 1;
  while (i < code.length) {
    if (code[i] === '\\' && i + 1 < code.length) {
      i += 2;
      continue;
    }
    if (code[i] === quote) {
      return i + 1;
    }
    if (code[i] === '\n' && quote !== '`') {
      return i;
    }
    i++;
  }
  return code.length;
}

function tokenizeCLike(
  code: string,
  keywords: Set<string>,
  types: Set<string>,
  options?: { allowPreprocessor?: boolean; allowTemplate?: boolean; caseInsensitive?: boolean; sqlComments?: boolean }
): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];

    // Comentaris de línia
    if ((ch === '/' && next === '/') || (options?.sqlComments && ch === '-' && next === '-')) {
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? code.length : end;
      tokens.push({ type: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Comentaris de bloc
    if (ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      const stop = end === -1 ? code.length : end + 2;
      tokens.push({ type: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Directives del preprocessador (#include, #define...)
    if (options?.allowPreprocessor && ch === '#' && (i === 0 || code[i - 1] === '\n' || /^\s*$/.test(code.slice(code.lastIndexOf('\n', i) + 1, i)))) {
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? code.length : end;
      tokens.push({ type: 'directive', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Cadenes de text
    if (ch === '"' || ch === "'" || (options?.allowTemplate && ch === '`')) {
      const stop = readString(code, i, ch);
      tokens.push({ type: 'string', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Nombres
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[0-9a-fA-FxX._]/.test(code[j])) j++;
      tokens.push({ type: 'number', value: code.slice(i, j) });
      i = j;
      continue;
    }

    // Identificadors / paraules clau / funcions
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_$]/.test(code[j])) j++;
      const word = code.slice(i, j);
      const checkWord = options?.caseInsensitive ? word.toLowerCase() : word;

      if (keywords.has(checkWord)) {
        tokens.push({ type: 'keyword', value: word });
      } else if (types.has(checkWord)) {
        tokens.push({ type: 'type', value: word });
      } else {
        // Comprovar si és crida o definició de funció
        let k = j;
        while (k < code.length && (code[k] === ' ' || code[k] === '\t')) k++;
        if (code[k] === '(') {
          tokens.push({ type: 'function', value: word });
        } else {
          tokens.push({ type: 'plain', value: word });
        }
      }
      i = j;
      continue;
    }

    // Text pla / puntuació
    tokens.push({ type: 'plain', value: ch });
    i++;
  }

  return tokens;
}

function tokenizePython(code: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < code.length) {
    const ch = code[i];

    // Comentaris #
    if (ch === '#') {
      const end = code.indexOf('\n', i);
      const stop = end === -1 ? code.length : end;
      tokens.push({ type: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Decoradors @
    if (ch === '@' && (i === 0 || code[i - 1] === '\n' || /^\s*$/.test(code.slice(code.lastIndexOf('\n', i) + 1, i)))) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_.]/.test(code[j])) j++;
      tokens.push({ type: 'directive', value: code.slice(i, j) });
      i = j;
      continue;
    }

    // Triple cometes (docstrings)
    if (code.startsWith('"""', i) || code.startsWith("'''", i)) {
      const delim = code.slice(i, i + 3);
      const end = code.indexOf(delim, i + 3);
      const stop = end === -1 ? code.length : end + 3;
      tokens.push({ type: 'string', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Cadenes f-string / r-string / normals
    if (
      (ch === 'f' || ch === 'r' || ch === 'b') &&
      (code[i + 1] === '"' || code[i + 1] === "'")
    ) {
      const stop = readString(code, i + 1, code[i + 1]);
      tokens.push({ type: 'string', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const stop = readString(code, i, ch);
      tokens.push({ type: 'string', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Nombres
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[0-9a-fA-FxX._]/.test(code[j])) j++;
      tokens.push({ type: 'number', value: code.slice(i, j) });
      i = j;
      continue;
    }

    // Identificadors
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_]/.test(code[j])) j++;
      const word = code.slice(i, j);
      if (PYTHON_KEYWORDS.has(word)) {
        tokens.push({ type: 'keyword', value: word });
      } else if (PYTHON_BUILTINS.has(word)) {
        tokens.push({ type: 'type', value: word });
      } else {
        let k = j;
        while (k < code.length && (code[k] === ' ' || code[k] === '\t')) k++;
        tokens.push({ type: code[k] === '(' ? 'function' : 'plain', value: word });
      }
      i = j;
      continue;
    }

    tokens.push({ type: 'plain', value: ch });
    i++;
  }

  return tokens;
}

function tokenizeCSS(code: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];

    if (ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2);
      const stop = end === -1 ? code.length : end + 2;
      tokens.push({ type: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const stop = readString(code, i, ch);
      tokens.push({ type: 'string', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    // Color hex
    if (ch === '#' && /[0-9a-fA-F]/.test(next || '')) {
      let j = i + 1;
      while (j < code.length && /[0-9a-fA-F]/.test(code[j])) j++;
      tokens.push({ type: 'number', value: code.slice(i, j) });
      i = j;
      continue;
    }

    // Selectors .classe o #id
    if ((ch === '.' || ch === '@') && /[A-Za-z_-]/.test(next || '')) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_-]/.test(code[j])) j++;
      tokens.push({ type: ch === '@' ? 'keyword' : 'tag', value: code.slice(i, j) });
      i = j;
      continue;
    }

    // Nombres amb unitats
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[0-9.%a-zA-Z]/.test(code[j])) j++;
      tokens.push({ type: 'number', value: code.slice(i, j) });
      i = j;
      continue;
    }

    // Propietats CSS seguides de ':'
    if (/[A-Za-z-]/.test(ch)) {
      let j = i + 1;
      while (j < code.length && /[A-Za-z0-9_-]/.test(code[j])) j++;
      const word = code.slice(i, j);
      let k = j;
      while (k < code.length && code[k] === ' ') k++;
      if (code[k] === ':') {
        tokens.push({ type: 'attr', value: word });
      } else if (code[k] === '(') {
        tokens.push({ type: 'function', value: word });
      } else {
        tokens.push({ type: 'plain', value: word });
      }
      i = j;
      continue;
    }

    tokens.push({ type: 'plain', value: ch });
    i++;
  }

  return tokens;
}

function tokenizeTagContent(tagText: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < tagText.length) {
    const ch = tagText[i];

    if (ch === '<' || ch === '>' || ch === '/') {
      tokens.push({ type: 'plain', value: ch });
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const stop = readString(tagText, i, ch);
      tokens.push({ type: 'string', value: tagText.slice(i, stop) });
      i = stop;
      continue;
    }

    if (/[A-Za-z!:-]/.test(ch)) {
      let j = i + 1;
      while (j < tagText.length && /[A-Za-z0-9_:-]/.test(tagText[j])) j++;
      const word = tagText.slice(i, j);
      const isTagName =
        tokens.length > 0 &&
        (tokens[tokens.length - 1].value === '<' || tokens[tokens.length - 1].value === '/');
      tokens.push({ type: isTagName ? 'tag' : 'attr', value: word });
      i = j;
      continue;
    }

    tokens.push({ type: 'plain', value: ch });
    i++;
  }

  return tokens;
}

function tokenizeHTML(code: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < code.length) {
    // Comentaris HTML
    if (code.startsWith('<!--', i)) {
      const end = code.indexOf('-->', i + 4);
      const stop = end === -1 ? code.length : end + 3;
      tokens.push({ type: 'comment', value: code.slice(i, stop) });
      i = stop;
      continue;
    }

    if (code[i] === '<') {
      const closeBracket = code.indexOf('>', i + 1);
      if (closeBracket === -1) {
        tokens.push({ type: 'plain', value: code.slice(i) });
        break;
      }

      const tagSlice = code.slice(i, closeBracket + 1);
      tokens.push(...tokenizeTagContent(tagSlice));
      i = closeBracket + 1;

      const lowerTag = tagSlice.toLowerCase();
      // Ressaltar CSS dins <style>...</style>
      if (lowerTag.startsWith('<style') && !lowerTag.endsWith('/>')) {
        const endStyle = code.toLowerCase().indexOf('</style', i);
        if (endStyle !== -1) {
          tokens.push(...tokenizeCSS(code.slice(i, endStyle)));
          i = endStyle;
        }
      }
      // Ressaltar JS dins <script>...</script>
      if (lowerTag.startsWith('<script') && !lowerTag.endsWith('/>')) {
        const endScript = code.toLowerCase().indexOf('</script', i);
        if (endScript !== -1) {
          tokens.push(
            ...tokenizeCLike(code.slice(i, endScript), JS_KEYWORDS, JS_TYPES_CAD, {
              allowTemplate: true,
            })
          );
          i = endScript;
        }
      }
      continue;
    }

    const nextTag = code.indexOf('<', i);
    const stop = nextTag === -1 ? code.length : nextTag;
    tokens.push({ type: 'plain', value: code.slice(i, stop) });
    i = stop;
  }

  return tokens;
}

function tokenizeCode(code: string, language: SupportedLanguage): Token[] {
  switch (language) {
    case 'python':
      return tokenizePython(code);
    case 'openjscad':
      return tokenizeCLike(code, JS_KEYWORDS, JS_TYPES_CAD, { allowTemplate: true });
    case 'html':
      return tokenizeHTML(code);
    case 'cpp':
      return tokenizeCLike(code, CPP_KEYWORDS, CPP_TYPES, { allowPreprocessor: true });
    case 'sql':
      return tokenizeCLike(code, SQL_KEYWORDS, SQL_TYPES, {
        caseInsensitive: true,
        sqlComments: true,
      });
    case 'css':
      return tokenizeCSS(code);
    default:
      return tokenizeCLike(code, GENERIC_KEYWORDS, new Set(), { allowTemplate: true });
  }
}

function splitTokensIntoLines(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const token of tokens) {
    const parts = token.value.split(/\r\n|\r|\n/);
    for (let p = 0; p < parts.length; p++) {
      if (p > 0) {
        lines.push([]);
      }
      if (parts[p].length > 0) {
        lines[lines.length - 1].push({ type: token.type, value: parts[p] });
      }
    }
  }
  return lines;
}

interface CodeHighlighterProps {
  code: string;
  language: SupportedLanguage;
  wrapLines?: boolean;
  showLineNumbers?: boolean;
  compact?: boolean;
}

export const CodeHighlighter: React.FC<CodeHighlighterProps> = ({
  code,
  language,
  wrapLines = false,
  showLineNumbers = true,
  compact = false,
}) => {
  const lines = useMemo(() => {
    const tokens = tokenizeCode(code, language);
    return splitTokensIntoLines(tokens);
  }, [code, language]);

  return (
    <div
      className={`font-mono ${compact ? 'text-[12.5px] leading-6' : 'text-[13.5px] leading-[1.68]'}`}
      role="region"
      aria-label="Codi font ressaltat"
    >
      <table className={`border-collapse ${wrapLines ? 'w-full table-fixed' : 'min-w-full'}`}>
        <tbody>
          {lines.map((lineTokens, lineIndex) => (
            <tr key={lineIndex} className="hover:bg-[#161b22]/70 transition-colors duration-100">
              {showLineNumbers && (
                <td
                  aria-hidden="true"
                  className="select-none align-top text-right text-[#7d8590] tabular-nums pr-4 pl-4 w-12 shrink-0 border-r border-[#21262d]"
                >
                  {lineIndex + 1}
                </td>
              )}
              <td
                className={`align-top pl-4 pr-6 ${
                  wrapLines ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                }`}
              >
                {lineTokens.length === 0 ? (
                  '\u00A0'
                ) : (
                  lineTokens.map((tok, tokIdx) => (
                    <span key={tokIdx} className={TOKEN_CLASS[tok.type]}>
                      {tok.value}
                    </span>
                  ))
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
