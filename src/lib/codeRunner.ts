import type { ProjectFile } from '../types/snippet';

export type ExecutionMode = 'html' | 'javascript' | 'openjscad' | 'pyodide' | 'wandbox';

export interface ConsoleEntry {
  id: number;
  level: 'stdout' | 'stderr' | 'info' | 'warn';
  text: string;
}

export interface RunnerVirtualFile {
  name: string;
  base64: string;
  size: number;
}

export function sanitizeVirtualFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() || '';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\.\./g, '')
    .trim();
  return cleaned || 'fitxer.txt';
}

const KNOWN_DATA_EXT_RE = /\.[a-zA-Z0-9]{1,8}$/;
const URL_SCHEME_RE = /^(?:https?|ftp|data|file):\/\//i;
const WRITE_MODE_RE = /[wax]/i;

function isCandidateFilename(raw: string, requireExtension: boolean): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return false;
  if (URL_SCHEME_RE.test(trimmed)) return false;
  if (/[\r\n\t]/.test(trimmed)) return false;
  if (trimmed.includes('{') || trimmed.includes('}') || trimmed.includes('$')) return false;
  const base = sanitizeVirtualFilename(trimmed);
  if (!base || base === '.' || base === '..') return false;
  if (requireExtension && !KNOWN_DATA_EXT_RE.test(base)) return false;
  return true;
}

export function detectPythonInputFiles(code: string): string[] {
  if (!code || !code.trim()) return [];

  // Ignora comentaris de línia completa perquè no generin falsos avisos
  const cleanedLines = code
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

  const written = new Set<string>();
  const candidates: string[] = [];

  const recordCandidate = (raw: string, requireExtension: boolean) => {
    if (!isCandidateFilename(raw, requireExtension)) return;
    const base = sanitizeVirtualFilename(raw);
    if (!candidates.includes(base)) {
      candidates.push(base);
    }
  };

  // 1. Identifica fitxers que el programa escriu/crea ell mateix
  const openWithModeRe =
    /\bopen\s*\(\s*(['"])([^'"]+)\1\s*,\s*(?:mode\s*=\s*)?(['"])([^'"]+)\3/g;
  let match: RegExpExecArray | null;
  while ((match = openWithModeRe.exec(cleanedLines)) !== null) {
    const rawPath = match[2];
    const mode = match[4];
    if (WRITE_MODE_RE.test(mode)) {
      if (isCandidateFilename(rawPath, false)) {
        written.add(sanitizeVirtualFilename(rawPath));
      }
    } else {
      recordCandidate(rawPath, false);
    }
  }

  const pathWriteRe =
    /\b(?:pathlib\.)?Path\s*\(\s*(['"])([^'"]+)\1\s*\)\s*\.\s*(?:write_text|write_bytes|mkdir|unlink|touch)\b/g;
  while ((match = pathWriteRe.exec(cleanedLines)) !== null) {
    if (isCandidateFilename(match[2], false)) {
      written.add(sanitizeVirtualFilename(match[2]));
    }
  }

  const writerCallRe =
    /\.\s*(?:to_csv|to_json|to_excel|savefig)\s*\(\s*(['"])([^'"]+)\1/g;
  while ((match = writerCallRe.exec(cleanedLines)) !== null) {
    if (isCandidateFilename(match[2], false)) {
      written.add(sanitizeVirtualFilename(match[2]));
    }
  }

  // 2. Identifica open("fitxer") sense mode explícit (per defecte és lectura 'r')
  const openSimpleRe = /\bopen\s*\(\s*(['"])([^'"]+)\1\s*(?:\)|,\s*(?!['"]|mode\s*=))/g;
  while ((match = openSimpleRe.exec(cleanedLines)) !== null) {
    recordCandidate(match[2], false);
  }

  // 3. Identifica open("fitxer", ..., mode="r...")
  const openNamedReadRe =
    /\bopen\s*\(\s*(['"])([^'"]+)\1[^)\n]*\bmode\s*=\s*(['"])([^'"]+)\3/g;
  while ((match = openNamedReadRe.exec(cleanedLines)) !== null) {
    if (WRITE_MODE_RE.test(match[4])) {
      if (isCandidateFilename(match[2], false)) {
        written.add(sanitizeVirtualFilename(match[2]));
      }
    } else {
      recordCandidate(match[2], false);
    }
  }

  // 4. Identifica Path("fitxer.ext") que no sigui escriptura directa
  const pathReadRe = /\b(?:pathlib\.)?Path\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  while ((match = pathReadRe.exec(cleanedLines)) !== null) {
    const after = cleanedLines.slice(match.index + match[0].length, match.index + match[0].length + 24);
    if (/^\s*\.\s*(?:write_text|write_bytes|mkdir|unlink|touch)\b/.test(after)) {
      continue;
    }
    recordCandidate(match[2], true);
  }

  // 5. Identifica funcions habituals de lectura de dades (pandas / numpy)
  const readerFnRe =
    /\b(?:read_csv|read_json|read_excel|read_table|loadtxt|genfromtxt)\s*\(\s*(['"])([^'"]+)\1/g;
  while ((match = readerFnRe.exec(cleanedLines)) !== null) {
    recordCandidate(match[2], false);
  }

  // 6. Qualsevol cadena entre cometes acabada en una extensió de fitxer habitual
  //    (cobreix noms passats com a paràmetre de funció o guardats en variables)
  const quotedFileExtRe =
    /(['"])([^'"\r\n]+?\.(?:csv|txt|json|tsv|dat|xml))\1/gi;
  while ((match = quotedFileExtRe.exec(cleanedLines)) !== null) {
    recordCandidate(match[2], false);
  }

  return candidates.filter((name) => !written.has(name));
}

export function extractMissingFileFromError(errorText: string): string | null {
  if (!errorText || !errorText.includes('FileNotFoundError')) return null;

  // Format habitual de Python: FileNotFoundError: [Errno 2] No such file or directory: 'dades.csv'
  const errnoMatch = errorText.match(
    /FileNotFoundError:\s*(?:\[Errno\s+\d+\]\s*)?[^:\r\n]*:\s*(['"])([^'"\r\n]+)\1/
  );
  if (errnoMatch && isCandidateFilename(errnoMatch[2], false)) {
    return sanitizeVirtualFilename(errnoMatch[2]);
  }

  // Format curt: FileNotFoundError: 'dades.csv'
  const simpleMatch = errorText.match(/FileNotFoundError:\s*(['"])([^'"\r\n]+)\1/);
  if (simpleMatch && isCandidateFilename(simpleMatch[2], false)) {
    return sanitizeVirtualFilename(simpleMatch[2]);
  }

  return null;
}

export interface WandboxRunResult {
  compiler: string;
  options: string | null;
  status: string;
  signal: string | null;
  compilerOutput: string;
  compilerError: string;
  programOutput: string;
  programError: string;
  elapsedMs: number;
}

export class WandboxNetworkError extends Error {
  readonly serverUnavailable: boolean;

  constructor(message: string, serverUnavailable = true) {
    super(message);
    this.name = 'WandboxNetworkError';
    this.serverUnavailable = serverUnavailable;
  }
}

const EXECUTE_API_URL = '/api/execute';

// Mapa d'àlies normalitzats -> nom de llenguatge a Wandbox
const LANGUAGE_ALIAS_MAP: Record<string, string> = {
  python: 'python',
  python3: 'python',
  py: 'python',
  'c++': 'c++',
  cpp: 'c++',
  cxx: 'c++',
  cc: 'c++',
  arduino: 'c++',
  esp32: 'c++',
  c: 'c',
  java: 'java',
  'c#': 'c#',
  csharp: 'c#',
  cs: 'c#',
  dotnet: 'c#',
  go: 'go',
  golang: 'go',
  rust: 'rust',
  rs: 'rust',
  php: 'php',
  ruby: 'ruby',
  rb: 'ruby',
  bash: 'bash',
  shell: 'bash',
  sh: 'bash',
  zsh: 'bash',
  typescript: 'typescript',
  ts: 'typescript',
  javascript: 'javascript',
  js: 'javascript',
  node: 'javascript',
  lua: 'lua',
  swift: 'swift',
  kotlin: 'kotlin',
  kt: 'kotlin',
  sql: 'sql',
  sqlite: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  perl: 'perl',
  pl: 'perl',
  r: 'r',
  haskell: 'haskell',
  hs: 'haskell',
  scala: 'scala',
  groovy: 'groovy',
  elixir: 'elixir',
  ex: 'elixir',
  erlang: 'erlang',
  erl: 'erlang',
  pascal: 'pascal',
  delphi: 'pascal',
  fortran: 'fortran',
  julia: 'julia',
  jl: 'julia',
  nim: 'nim',
  zig: 'zig',
  d: 'd',
  crystal: 'crystal',
  ocaml: 'ocaml',
  lisp: 'lisp',
  clojure: 'clojure',
  coffeescript: 'coffeescript',
  vim: 'vim script',
  awk: 'awk',
};

// Hints inicials per mostrar a la capçalera mentre respon /api/execute
const DEFAULT_COMPILER_HINTS: Record<string, string> = {
  'c++': 'gcc-head',
  c: 'gcc-head-c',
  python: 'cpython-3.12.16',
  java: 'openjdk-head',
  'c#': 'mono-head',
  go: 'golang-head',
  rust: 'rustc-head',
  php: 'php-head',
  ruby: 'ruby-head',
  bash: 'bash',
  typescript: 'typescript-5.4.5',
  lua: 'lua-5.4.6',
  swift: 'swift-head',
  kotlin: 'kotlin-head',
  sql: 'sqlite-head',
  perl: 'perl-head',
  r: 'r-head',
  haskell: 'ghc-head',
  scala: 'scala-head',
  groovy: 'groovy-head',
  elixir: 'elixir-head',
  erlang: 'erlang-head',
  pascal: 'fpc-head',
  julia: 'julia-head',
  nim: 'nim-head',
  zig: 'zig-head',
  d: 'dmd-head',
  crystal: 'crystal-head',
  ocaml: 'ocaml-head',
};

export function normalizeRunnerLanguage(language: string): string {
  const cleaned = language.trim().toLowerCase();
  if (cleaned in LANGUAGE_ALIAS_MAP) {
    return LANGUAGE_ALIAS_MAP[cleaned];
  }
  return cleaned;
}

export function isPythonLanguage(language: string): boolean {
  return normalizeRunnerLanguage(language) === 'python';
}

export function detectExecutionMode(language: string, code: string): ExecutionMode {
  const normalized = language.trim().toLowerCase();
  if (
    normalized === 'html' ||
    normalized === 'css' ||
    normalized === 'scss' ||
    normalized === 'svg' ||
    normalized === 'xml' ||
    normalized.includes('html') ||
    normalized.includes('css')
  ) {
    return 'html';
  }
  if (normalized.includes('jscad') || normalized.includes('openjscad')) {
    return 'openjscad';
  }
  if (
    normalized === 'javascript' ||
    normalized === 'js' ||
    normalized === 'node' ||
    normalized === 'node.js' ||
    normalized === 'ecmascript'
  ) {
    return 'javascript';
  }
  if (
    normalized === 'python' ||
    normalized === 'python3' ||
    normalized === 'py'
  ) {
    return 'pyodide';
  }
  // Si el llenguatge és genèric però el codi té estructura OpenJSCAD clara
  if (normalized === 'altres' && code.includes('@jscad/modeling')) {
    return 'openjscad';
  }
  return 'wandbox';
}

export async function executeWithWandbox(
  rawLanguage: string,
  code: string,
  stdin: string
): Promise<WandboxRunResult> {
  const languageKey = normalizeRunnerLanguage(rawLanguage);
  const compilerHint = DEFAULT_COMPILER_HINTS[languageKey];
  const startedAt = performance.now();

  const payload: Record<string, unknown> = {
    language: languageKey || rawLanguage,
    code,
    stdin: stdin || '',
  };

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 30000);

  let response: Response;
  try {
    response = await fetch(EXECUTE_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new WandboxNetworkError(
        'Temps d’espera esgotat esperant resposta de /api/execute (màxim 30 s).',
        true
      );
    }
    throw new WandboxNetworkError(
      'No s’ha pogut connectar amb la ruta del servidor /api/execute. Comprova la connexió o torna-ho a provar.',
      true
    );
  } finally {
    window.clearTimeout(timer);
  }

  interface ExecuteApiPayload {
    error?: string;
    compiler?: string;
    options?: string | null;
    status?: string;
    signal?: string | null;
    compiler_output?: string;
    compiler_error?: string;
    compiler_message?: string;
    program_output?: string;
    program_error?: string;
    program_message?: string;
    elapsed_ms?: number;
  }

  const data = (await response.json().catch(() => null)) as ExecuteApiPayload | null;

  if (!response.ok) {
    const serverMessage =
      data && typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : `El servidor /api/execute ha retornat HTTP ${response.status}.`;
    const isUnavailable =
      response.status === 404 ||
      response.status === 405 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504;
    if (isUnavailable) {
      throw new WandboxNetworkError(serverMessage, true);
    }
    throw new Error(serverMessage);
  }

  if (!data) {
    throw new WandboxNetworkError(
      'La resposta de /api/execute no tenia un format JSON vàlid.',
      true
    );
  }

  const compilerOutput = data.compiler_output || '';
  const compilerError = data.compiler_error || '';
  const resolvedCompilerError =
    compilerError || (!compilerOutput && data.compiler_message ? data.compiler_message : '');

  const programOutput = data.program_output || '';
  const programError = data.program_error || '';
  const resolvedProgramOutput =
    programOutput || (!programError && data.program_message ? data.program_message : '');

  return {
    compiler: data.compiler || compilerHint || languageKey || rawLanguage,
    options: data.options || null,
    status: data.status ?? '0',
    signal: data.signal || null,
    compilerOutput,
    compilerError: resolvedCompilerError,
    programOutput: resolvedProgramOutput,
    programError,
    elapsedMs:
      typeof data.elapsed_ms === 'number'
        ? data.elapsed_ms
        : Math.round(performance.now() - startedAt),
  };
}

// ============================================================================
// ESCAPAT SEGUR PER INSERIR CODI DINS PLANTILLES <script> D'IFRAME SANDBOX
// ============================================================================
function safeJsonForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function normalizeLocalAssetRef(rawRef: string): string {
  const withoutHash = rawRef.split('#')[0] || '';
  const withoutQuery = withoutHash.split('?')[0] || '';
  return withoutQuery.replace(/^\.?\//, '').trim().toLowerCase();
}

function isExternalAssetRef(rawRef: string): boolean {
  const trimmed = rawRef.trim();
  return /^(?:https?:|\/\/|data:|blob:|mailto:|tel:|#)/i.test(trimmed);
}

function findMatchingProjectFile(
  rawRef: string,
  candidates: ProjectFile[]
): ProjectFile | undefined {
  if (!rawRef || isExternalAssetRef(rawRef)) return undefined;
  const normalizedRef = normalizeLocalAssetRef(rawRef);
  if (!normalizedRef) return undefined;
  const refBasename = normalizedRef.split('/').pop() || normalizedRef;

  return candidates.find((file) => {
    const normalizedFile = file.name.trim().toLowerCase();
    const fileBasename = normalizedFile.split('/').pop() || normalizedFile;
    return normalizedFile === normalizedRef || fileBasename === refBasename;
  });
}

function escapeAttrValue(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeInlineStyle(css: string): string {
  return css.replace(/<\/style/gi, '<\\/style');
}

function escapeInlineScript(js: string): string {
  return js.replace(/<\/script/gi, '<\\/script');
}

function buildInlineStyleTag(filename: string, content: string): string {
  return `<style data-codesave-file="${escapeAttrValue(filename)}">\n${escapeInlineStyle(content)}\n</style>`;
}

function buildInlineScriptTag(
  filename: string,
  content: string,
  isModule = false
): string {
  const typeAttr = isModule ? ' type="module"' : '';
  return `<script${typeAttr} data-codesave-file="${escapeAttrValue(filename)}">\n${escapeInlineScript(content)}\n<\/script>`;
}

function extractAttr(attrs: string, attrName: string): string | null {
  const quoted = new RegExp(`\\b${attrName}\\s*=\\s*(['"])([^'"]*)\\1`, 'i');
  const quotedMatch = attrs.match(quoted);
  if (quotedMatch) return quotedMatch[2];
  const unquoted = new RegExp(`\\b${attrName}\\s*=\\s*([^\\s"'>]+)`, 'i');
  const unquotedMatch = attrs.match(unquoted);
  return unquotedMatch ? unquotedMatch[1] : null;
}

// ============================================================================
// 1. PLANTILLA HTML / CSS SEGURA (FONS BLANC + MULTI-FITXER WEB)
// ============================================================================
export function buildHtmlPreviewSrcDoc(
  code: string,
  language: string,
  runId: string,
  extraFiles: ProjectFile[] = []
): string {
  const lowerLang = language.trim().toLowerCase();
  const isPureCss =
    (lowerLang === 'css' || lowerLang === 'scss') &&
    !/<\s*(html|body|div|section|main|style|h1|p|button|table)\b/i.test(code);

  const cssFiles = extraFiles.filter((file) => /\.css$/i.test(file.name.trim()));
  const jsFiles = extraFiles.filter((file) => /\.(?:m?js)$/i.test(file.name.trim()));
  const htmlExtraFile = isPureCss
    ? extraFiles.find((file) => /\.html?$/i.test(file.name.trim()))
    : undefined;

  const errorBridgeScript = `<script>
(function() {
  var runId = ${safeJsonForInlineScript(runId)};
  function send(level, text) {
    try {
      parent.postMessage({ source: 'codesave-runner', runId: runId, type: 'log', level: level, text: String(text) }, '*');
    } catch (_) {}
  }
  ['log', 'info', 'warn', 'error'].forEach(function(fn) {
    var orig = console[fn];
    console[fn] = function() {
      var parts = Array.prototype.slice.call(arguments).map(function(a) {
        try { return typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a); }
        catch (_) { return String(a); }
      });
      send(fn === 'error' ? 'stderr' : fn === 'warn' ? 'warn' : 'stdout', parts.join(' '));
      if (orig) orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function(e) {
    send('stderr', (e.message || 'Error en el script') + (e.lineno ? ' (línia ' + e.lineno + ')' : ''));
  });
})();
<\/script>`;

  if (isPureCss && !htmlExtraFile) {
    const extraCssTags = cssFiles.map((f) => buildInlineStyleTag(f.name, f.content)).join('\n');
    const extraJsTags = jsFiles.map((f) => buildInlineScriptTag(f.name, f.content)).join('\n');

    return `<!doctype html>
<html lang="ca">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 16px; background: #ffffff; color: #1f2328; font-family: system-ui, -apple-system, sans-serif; }
  </style>
  <style>${escapeInlineStyle(code)}</style>
  ${extraCssTags}
  ${errorBridgeScript}
</head>
<body>
  <div class="container preview-box card targeta graella">
    <h2>Previsualització CSS</h2>
    <p>Aquest bloc de demostració aplica els estils definits al teu fragment.</p>
    <button type="button">Botó d'exemple</button>
  </div>
  ${extraJsTags}
</body>
</html>`;
  }

  const effectiveCssFiles = isPureCss
    ? [{ name: 'style.css', content: code }, ...cssFiles]
    : cssFiles;
  let processedHtml = htmlExtraFile ? htmlExtraFile.content : code;

  const usedCssNames = new Set<string>();
  const usedJsNames = new Set<string>();

  if (effectiveCssFiles.length > 0) {
    processedHtml = processedHtml.replace(/<link\b([^>]*)>/gi, (fullTag, attrs: string) => {
      const href = extractAttr(attrs, 'href');
      if (!href) return fullTag;
      const rel = extractAttr(attrs, 'rel');
      const looksLikeStylesheet =
        (rel && rel.toLowerCase().split(/\s+/).includes('stylesheet')) ||
        /\.css(?:[?#].*)?$/i.test(href);
      if (!looksLikeStylesheet) return fullTag;

      const matched = findMatchingProjectFile(href, effectiveCssFiles);
      if (!matched) return fullTag;
      usedCssNames.add(matched.name);
      return buildInlineStyleTag(matched.name, matched.content);
    });
  }

  if (jsFiles.length > 0) {
    processedHtml = processedHtml.replace(
      /<script\b([^>]*)>\s*<\/script>/gi,
      (fullTag, attrs: string) => {
        const src = extractAttr(attrs, 'src');
        if (!src) return fullTag;
        const matched = findMatchingProjectFile(src, jsFiles);
        if (!matched) return fullTag;
        usedJsNames.add(matched.name);
        const typeVal = extractAttr(attrs, 'type');
        const isModule = Boolean(typeVal && typeVal.trim().toLowerCase() === 'module');
        return buildInlineScriptTag(matched.name, matched.content, isModule);
      }
    );
  }

  const unreferencedCssTags = effectiveCssFiles
    .filter((f) => !usedCssNames.has(f.name))
    .map((f) => buildInlineStyleTag(f.name, f.content))
    .join('\n');

  const unreferencedJsTags = jsFiles
    .filter((f) => !usedJsNames.has(f.name))
    .map((f) => buildInlineScriptTag(f.name, f.content))
    .join('\n');

  const hasFullDoc =
    /<\s*html\b/i.test(processedHtml) || /<!doctype\s+html/i.test(processedHtml);

  if (hasFullDoc) {
    const headInjection = [errorBridgeScript, unreferencedCssTags].filter(Boolean).join('\n');
    let result = /<\/head>/i.test(processedHtml)
      ? processedHtml.replace(/<\/head>/i, `${headInjection}\n</head>`)
      : `${headInjection}\n${processedHtml}`;

    if (unreferencedJsTags) {
      result = /<\/body>/i.test(result)
        ? result.replace(/<\/body>/i, `${unreferencedJsTags}\n</body>`)
        : `${result}\n${unreferencedJsTags}`;
    }
    return result;
  }

  return `<!doctype html>
<html lang="ca">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    body { margin: 16px; background: #ffffff; color: #1f2328; font-family: system-ui, -apple-system, sans-serif; }
  </style>
  ${unreferencedCssTags}
  ${errorBridgeScript}
</head>
<body>
${processedHtml}
${unreferencedJsTags}
</body>
</html>`;
}

// ============================================================================
// 2. PLANTILLA JAVASCRIPT AÏLLADA (CAPTURA CONSOLE + STDIN)
// ============================================================================
export function buildJsRunnerSrcDoc(
  code: string,
  stdin: string,
  runId: string
): string {
  return `<!doctype html>
<html lang="ca">
<head><meta charset="UTF-8" /></head>
<body>
<script>
(function() {
  var runId = ${safeJsonForInlineScript(runId)};
  var stdinText = ${safeJsonForInlineScript(stdin)};
  var stdinLines = stdinText.length ? stdinText.replace(/\\r\\n/g, '\\n').split('\\n') : [];
  var stdinIndex = 0;

  function post(type, level, text) {
    try {
      parent.postMessage({ source: 'codesave-runner', runId: runId, type: type, level: level, text: text }, '*');
    } catch (_) {}
  }

  function formatArg(arg) {
    if (typeof arg === 'string') return arg;
    if (arg instanceof Error) return arg.stack || arg.message || String(arg);
    try {
      return JSON.stringify(arg, null, 2);
    } catch (_) {
      return String(arg);
    }
  }

  ['log', 'info', 'warn', 'error'].forEach(function(method) {
    console[method] = function() {
      var args = Array.prototype.slice.call(arguments).map(formatArg).join(' ');
      var level = method === 'error' ? 'stderr' : method === 'warn' ? 'warn' : 'stdout';
      post('log', level, args);
    };
  });

  // Simula prompt() / input() utilitzant les línies escrites a stdin
  window.prompt = function(msg, def) {
    if (stdinIndex < stdinLines.length) {
      return stdinLines[stdinIndex++];
    }
    return def !== undefined ? def : '';
  };
  window.input = window.prompt;

  window.addEventListener('error', function(e) {
    post('log', 'stderr', (e.message || 'Error') + (e.lineno ? ' (línia ' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function(e) {
    post('log', 'stderr', 'Promise rebutjada: ' + formatArg(e.reason));
  });

  var userCode = ${safeJsonForInlineScript(code)};
  var start = performance.now();
  try {
    var fn = new Function(userCode);
    var result = fn();
    if (result && typeof result.then === 'function') {
      result.then(function(val) {
        if (val !== undefined) post('log', 'stdout', formatArg(val));
        post('done', 'info', 'Finalitzat en ' + Math.round(performance.now() - start) + ' ms');
      }).catch(function(err) {
        post('log', 'stderr', formatArg(err));
        post('done', 'stderr', 'Finalitzat amb errors');
      });
    } else {
      if (result !== undefined) post('log', 'stdout', formatArg(result));
      post('done', 'info', 'Finalitzat en ' + Math.round(performance.now() - start) + ' ms');
    }
  } catch (err) {
    post('log', 'stderr', formatArg(err));
    post('done', 'stderr', 'Finalitzat amb errors');
  }
})();
<\/script>
</body>
</html>`;
}

// ============================================================================
// 3. PLANTILLA OPENJSCAD 3D INTERACTIVA VIA CDN (ESM.SH)
// ============================================================================
export function buildOpenJscadSrcDoc(code: string, runId: string): string {
  return `<!doctype html>
<html lang="ca">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #0d1117;
      color: #e6edf3;
      font-family: system-ui, -apple-system, sans-serif;
    }
    #viewer {
      width: 100%;
      height: 100%;
      cursor: grab;
      touch-action: none;
    }
    #viewer:active { cursor: grabbing; }
    #hud {
      position: fixed;
      top: 10px;
      left: 12px;
      right: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      pointer-events: none;
      font-size: 11px;
      color: #8b949e;
      font-family: ui-monospace, SFMono-Regular, monospace;
    }
    #hud span {
      background: rgba(22, 27, 34, 0.85);
      border: 1px solid #30363d;
      padding: 4px 8px;
      border-radius: 6px;
    }
    #loading {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      color: #8b949e;
      background: #0d1117;
    }
  </style>
  <script type="importmap">
    {
      "imports": {
        "@jscad/modeling": "https://esm.sh/@jscad/modeling@2.12.0",
        "@jscad/regl-renderer": "https://esm.sh/@jscad/regl-renderer@2.6.8"
      }
    }
  </script>
</head>
<body>
  <div id="viewer"></div>
  <div id="loading">Carregant visor 3D d'OpenJSCAD...</div>
  <div id="hud" style="display:none;">
    <span id="status-text">Arrossega per rotar · Roda per fer zoom</span>
    <span id="solid-count"></span>
  </div>

  <script type="module">
    const runId = ${safeJsonForInlineScript(runId)};
    const userCode = ${safeJsonForInlineScript(code)};
    const loadingEl = document.getElementById('loading');
    const hudEl = document.getElementById('hud');
    const solidCountEl = document.getElementById('solid-count');

    function post(type, level, text) {
      try {
        parent.postMessage({ source: 'codesave-runner', runId, type, level, text: String(text) }, '*');
      } catch (_) {}
    }

    ['log', 'info', 'warn', 'error'].forEach((fn) => {
      const orig = console[fn];
      console[fn] = (...args) => {
        const msg = args.map((a) => {
          try { return typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a); }
          catch (_) { return String(a); }
        }).join(' ');
        post('log', fn === 'error' ? 'stderr' : fn === 'warn' ? 'warn' : 'stdout', msg);
        if (orig) orig.apply(console, args);
      };
    });

    try {
      const modeling = await import('@jscad/modeling');
      const reglPkg = await import('@jscad/regl-renderer');
      const renderer = reglPkg.default || reglPkg;

      const moduleObj = { exports: {} };
      const requireShim = (pkg) => {
        if (pkg === '@jscad/modeling' || pkg.startsWith('@jscad/modeling')) {
          return modeling;
        }
        throw new Error('Mòdul no disponible al visor web: ' + pkg);
      };

      const evaluator = new Function('require', 'module', 'exports', userCode);
      evaluator(requireShim, moduleObj, moduleObj.exports);

      const exportedMain =
        (moduleObj.exports && typeof moduleObj.exports.main === 'function' && moduleObj.exports.main) ||
        (typeof moduleObj.exports === 'function' ? moduleObj.exports : null);

      if (!exportedMain) {
        throw new Error('No s’ha trobat la funció main() exportada (module.exports = { main }).');
      }

      const params = {};
      if (moduleObj.exports && typeof moduleObj.exports.getParameterDefinitions === 'function') {
        const defs = moduleObj.exports.getParameterDefinitions();
        if (Array.isArray(defs)) {
          for (const d of defs) {
            if (d && d.name !== undefined && d.initial !== undefined) {
              params[d.name] = d.initial;
            }
          }
        }
      }

      const rawOutput = exportedMain(params);
      const solids = Array.isArray(rawOutput) ? rawOutput.flat(Infinity).filter(Boolean) : rawOutput ? [rawOutput] : [];

      if (solids.length === 0) {
        throw new Error('La funció main() no ha retornat cap geometria 3D.');
      }

      const container = document.getElementById('viewer');
      const { prepareRender, entitiesFromSolids, drawCommands, cameras } = renderer;
      const render = prepareRender({ glOptions: { container } });

      const meshEntities = entitiesFromSolids({ color: [0.34, 0.65, 1.0, 1.0] }, ...solids);
      const gridEntity = {
        visuals: { drawCmd: 'drawGrid', show: true, color: [0.22, 0.27, 0.33, 0.7], subColor: [0.14, 0.17, 0.21, 0.5], fadeOut: true, transparent: true },
        size: [200, 200],
        ticks: [10, 2],
      };
      const axesEntity = {
        visuals: { drawCmd: 'drawAxis', show: true },
        size: 60,
      };
      const entities = [gridEntity, axesEntity, ...meshEntities];

      let yaw = -0.75;
      let pitch = 0.55;
      let distance = 140;
      const camera = Object.assign({}, cameras.perspective.defaults, {
        target: [0, 0, 8],
        position: [0, -110, 75],
      });

      function updateCamera() {
        const cosP = Math.cos(pitch);
        const x = camera.target[0] + distance * cosP * Math.sin(yaw);
        const y = camera.target[1] - distance * cosP * Math.cos(yaw);
        const z = camera.target[2] + distance * Math.sin(pitch);
        camera.position = [x, y, z];
        camera.viewport = [0, 0, Math.max(container.clientWidth, 1), Math.max(container.clientHeight, 1)];
        cameras.perspective.setProjection(camera, camera, {
          width: Math.max(container.clientWidth, 1),
          height: Math.max(container.clientHeight, 1),
        });
        cameras.perspective.update(camera, camera);
      }

      function draw() {
        updateCamera();
        render({
          camera,
          drawCommands: {
            drawGrid: drawCommands.drawGrid,
            drawAxis: drawCommands.drawAxis,
            drawMesh: drawCommands.drawMesh,
            drawLines: drawCommands.drawLines,
          },
          entities,
          rendering: { background: [0.05, 0.067, 0.09, 1] },
        });
      }

      let dragging = false;
      let lastX = 0;
      let lastY = 0;

      container.addEventListener('pointerdown', (e) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        container.setPointerCapture(e.pointerId);
      });
      container.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        yaw -= dx * 0.01;
        pitch = Math.max(-1.4, Math.min(1.45, pitch + dy * 0.01));
        draw();
      });
      container.addEventListener('pointerup', () => { dragging = false; });
      container.addEventListener('pointercancel', () => { dragging = false; });
      container.addEventListener('wheel', (e) => {
        e.preventDefault();
        distance = Math.max(25, Math.min(500, distance * (e.deltaY > 0 ? 1.1 : 0.91)));
        draw();
      }, { passive: false });
      window.addEventListener('resize', draw);

      loadingEl.style.display = 'none';
      hudEl.style.display = 'flex';
      solidCountEl.textContent = solids.length + (solids.length === 1 ? ' sòlid 3D' : ' sòlids 3D');
      draw();
      post('done', 'info', 'Model 3D renderitzat correctament (' + solids.length + (solids.length === 1 ? ' sòlid).' : ' sòlids).'));
    } catch (err) {
      loadingEl.textContent = 'Error en renderitzar el model 3D: ' + (err?.message || String(err));
      loadingEl.style.color = '#f85149';
      post('log', 'stderr', err?.stack || err?.message || String(err));
      post('done', 'stderr', 'No s’ha pogut renderitzar la figura 3D.');
    }
  </script>
</body>
</html>`;
}

// ============================================================================
// 4. PLANTILLA PYTHON AL NAVEGADOR (PYODIDE CDN)
// ============================================================================
export function buildPyodideRunnerSrcDoc(
  code: string,
  stdin: string,
  runId: string,
  files: RunnerVirtualFile[] = []
): string {
  return `<!doctype html>
<html lang="ca">
<head><meta charset="UTF-8" /></head>
<body>
<script src="https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js"><\/script>
<script>
(async function() {
  var runId = ${safeJsonForInlineScript(runId)};
  var userCode = ${safeJsonForInlineScript(code)};
  var stdinText = ${safeJsonForInlineScript(stdin)};
  var attachedFiles = ${safeJsonForInlineScript(files)};
  var pyodideStarted = false;

  function post(type, level, text) {
    try {
      parent.postMessage({ source: 'codesave-runner', runId: runId, type: type, level: level, text: String(text) }, '*');
    } catch (_) {}
  }

  function decodeBase64ToBytes(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function safeName(raw) {
    var parts = String(raw || '').split(/[\\\\/]/);
    var base = parts[parts.length - 1] || '';
    var cleaned = base.replace(/[\\u0000-\\u001f\\u007f]/g, '').replace(/\\.\\./g, '').trim();
    return cleaned || 'fitxer.txt';
  }

  function encodeBytesToBase64(bytes) {
    var chunkSize = 0x8000;
    var binary = '';
    for (var i = 0; i < bytes.length; i += chunkSize) {
      var slice = bytes.subarray(i, i + chunkSize);
      for (var j = 0; j < slice.length; j++) {
        binary += String.fromCharCode(slice[j]);
      }
    }
    return btoa(binary);
  }

  function joinFsPath(dir, name) {
    return dir === '/' ? '/' + name : dir + '/' + name;
  }

  function listRegularFiles(fs, dir) {
    var result = new Set();
    try {
      var entries = fs.readdir(dir);
      for (var i = 0; i < entries.length; i++) {
        var name = entries[i];
        if (name === '.' || name === '..') continue;
        try {
          var st = fs.stat(joinFsPath(dir, name));
          if (fs.isFile(st.mode)) {
            result.add(name);
          }
        } catch (_) {}
      }
    } catch (_) {}
    return result;
  }

  function postFiles(files) {
    try {
      parent.postMessage({ source: 'codesave-runner', runId: runId, type: 'files', files: files }, '*');
    } catch (_) {}
  }

  try {
    post('log', 'info', 'Executant Python localment al navegador amb Pyodide (WebAssembly)...');
    var start = performance.now();
    var pyodide = await loadPyodide({
      indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/'
    });
    pyodideStarted = true;

    if (Array.isArray(attachedFiles) && attachedFiles.length > 0) {
      var mountedNames = [];
      for (var f = 0; f < attachedFiles.length; f++) {
        var item = attachedFiles[f];
        if (!item || typeof item.name !== 'string' || typeof item.base64 !== 'string') continue;
        var targetName = safeName(item.name);
        var fileBytes = decodeBase64ToBytes(item.base64);
        pyodide.FS.writeFile(targetName, fileBytes);
        mountedNames.push(targetName);
      }
      if (mountedNames.length > 0) {
        post('log', 'info', 'Fitxers carregats al sistema virtual: ' + mountedNames.join(', '));
      }
    }

    var workDir = pyodide.FS.cwd();
    var initialFiles = listRegularFiles(pyodide.FS, workDir);

    pyodide.globals.set('__codesave_stdin__', stdinText);
    pyodide.globals.set('__codesave_code__', userCode);

    await pyodide.runPythonAsync(\`
import sys, io, builtins, traceback, os, importlib

_cwd = os.getcwd()
if _cwd and _cwd not in sys.path:
    sys.path.insert(0, _cwd)
importlib.invalidate_caches()

_stdout_buf = io.StringIO()
_stderr_buf = io.StringIO()
_old_stdout, _old_stderr = sys.stdout, sys.stderr
_stdin_lines = __codesave_stdin__.splitlines() if __codesave_stdin__ else []
_stdin_idx = [0]

def _fake_input(prompt=''):
    if prompt:
        _stdout_buf.write(str(prompt))
    if _stdin_idx[0] < len(_stdin_lines):
        val = _stdin_lines[_stdin_idx[0]]
        _stdin_idx[0] += 1
        return val
    return ''

sys.stdout = _stdout_buf
sys.stderr = _stderr_buf
builtins.input = _fake_input

_had_error = False
try:
    _ns = {'__name__': '__main__'}
    exec(compile(__codesave_code__, '<codesave>', 'exec'), _ns)
except SystemExit as _exc:
    if _exc.code not in (None, 0):
        _had_error = True
        traceback.print_exc(file=_stderr_buf)
except BaseException:
    _had_error = True
    traceback.print_exc(file=_stderr_buf)
finally:
    sys.stdout = _old_stdout
    sys.stderr = _old_stderr

__codesave_out__ = _stdout_buf.getvalue()
__codesave_err__ = _stderr_buf.getvalue()
__codesave_had_err__ = _had_error
\`);

    var out = pyodide.globals.get('__codesave_out__') || '';
    var err = pyodide.globals.get('__codesave_err__') || '';
    var hadErr = Boolean(pyodide.globals.get('__codesave_had_err__'));

    if (out) post('log', 'stdout', out);
    if (err) post('log', 'stderr', err);

    try {
      var afterFiles = listRegularFiles(pyodide.FS, workDir);
      var generated = [];
      var maxFileBytes = 5 * 1024 * 1024;
      var maxTotalBytes = 10 * 1024 * 1024;
      var totalBytes = 0;

      afterFiles.forEach(function(name) {
        if (initialFiles.has(name)) return;
        try {
          var bytes = pyodide.FS.readFile(joinFsPath(workDir, name));
          if (bytes.length > maxFileBytes) {
            post('log', 'warn', 'Fitxer generat «' + name + '» omès (supera 5 MB).');
            return;
          }
          if (totalBytes + bytes.length > maxTotalBytes) {
            post('log', 'warn', 'Fitxer generat «' + name + '» omès (supera 10 MB totals).');
            return;
          }
          totalBytes += bytes.length;
          generated.push({
            name: safeName(name),
            base64: encodeBytesToBase64(bytes),
            size: bytes.length
          });
        } catch (_) {}
      });

      if (generated.length > 0) {
        postFiles(generated);
      }
    } catch (_) {}

    post('done', hadErr ? 'stderr' : 'info', (hadErr ? 'Finalitzat amb errors' : 'Finalitzat') + ' en ' + Math.round(performance.now() - start) + ' ms (Pyodide)');
  } catch (err) {
    var msg = err && err.message ? err.message : String(err);
    if (!pyodideStarted) {
      post('log', 'stderr', 'No s’ha pogut iniciar Pyodide: ' + msg);
    } else {
      post('log', 'stderr', msg);
    }
    post('done', 'stderr', pyodideStarted ? 'Finalitzat amb errors (Pyodide)' : 'Error d’execució');
  }
})();
<\/script>
</body>
</html>`;
}


