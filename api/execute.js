const WANDBOX_LIST_URL = 'https://wandbox.org/api/list.json';
const WANDBOX_COMPILE_URL = 'https://wandbox.org/api/compile.json';

const MAX_BODY_BYTES = 256 * 1024;
const MAX_CODE_CHARS = 150000;
const MAX_STDIN_CHARS = 65536;
const MAX_LANG_CHARS = 64;
const MAX_COMPILER_CHARS = 80;
const MAX_OPTIONS_CHARS = 160;
const CACHE_TTL_MS = 30 * 60 * 1000;

const COMPILER_NAME_RE = /^[a-zA-Z0-9._+-]+$/;
const OPTIONS_RE = /^[a-zA-Z0-9._+,=-]+$/;

const LANGUAGE_ALIAS_MAP = {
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

const STATIC_WANDBOX_COMPILERS = {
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

let cachedCompilers = null;
let cacheTimestamp = 0;
let inFlightCompilersPromise = null;

function normalizeLanguage(language) {
  const cleaned = String(language || '').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(LANGUAGE_ALIAS_MAP, cleaned)) {
    return LANGUAGE_ALIAS_MAP[cleaned];
  }
  return cleaned;
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function getQueryParam(req, name) {
  try {
    const rawUrl = req.url || '/';
    const parsed = new URL(rawUrl, 'http://localhost');
    return parsed.searchParams.get(name);
  } catch {
    return null;
  }
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
      const err = new Error('La petició supera la mida màxima permesa (256 KB).');
      err.statusCode = 413;
      throw err;
    }
    return JSON.parse(req.body);
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const fail = (message, statusCode) => {
      if (settled) return;
      settled = true;
      const err = new Error(message);
      err.statusCode = statusCode;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > MAX_BODY_BYTES) {
        fail('La petició supera la mida màxima permesa (256 KB).', 413);
        req.destroy();
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('El cos JSON de la petició no és vàlid.');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', () => {
      fail('Error en llegir la petició del client.', 400);
    });
  });
}

async function fetchWandboxCompilers() {
  const now = Date.now();
  if (cachedCompilers && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedCompilers;
  }
  if (inFlightCompilersPromise) {
    return inFlightCompilersPromise;
  }

  inFlightCompilersPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(WANDBOX_LIST_URL, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      if (Array.isArray(data)) {
        cachedCompilers = data;
        cacheTimestamp = Date.now();
        return data;
      }
      return cachedCompilers || [];
    } catch {
      return cachedCompilers || [];
    } finally {
      clearTimeout(timer);
      inFlightCompilersPromise = null;
    }
  })();

  return inFlightCompilersPromise;
}

function selectPreferredCppOption(switches) {
  if (!Array.isArray(switches)) return undefined;
  const names = new Set(switches.map((s) => (s && typeof s.name === 'string' ? s.name : '')));
  const preferred = ['gnu++20', 'c++20', 'gnu++17', 'c++17'];
  return preferred.find((opt) => names.has(opt));
}

function matchesLanguage(entry, languageKey) {
  const entryLang = String(entry?.language || '').trim().toLowerCase();
  const entryName = String(entry?.name || '').trim().toLowerCase();

  if (languageKey === 'c++') {
    return entryLang === 'c++' || (entryName.startsWith('gcc-') && !entryName.includes('-c'));
  }
  if (languageKey === 'c') {
    return entryLang === 'c';
  }
  if (languageKey === 'python') {
    return entryLang === 'python' || entryName.startsWith('cpython-');
  }
  if (languageKey === 'java') {
    return entryLang === 'java' || entryName.startsWith('openjdk-');
  }
  if (languageKey === 'c#') {
    return entryLang === 'c#' || entryName.startsWith('mono-') || entryName.startsWith('dotnet');
  }
  if (languageKey === 'go') {
    return entryLang === 'go' || entryName.startsWith('go');
  }
  if (languageKey === 'rust') {
    return entryLang === 'rust' || entryName.startsWith('rust');
  }
  if (languageKey === 'bash') {
    return entryLang === 'bash script' || entryLang === 'bash' || entryName === 'bash';
  }
  return (
    entryLang === languageKey ||
    entryLang.includes(languageKey) ||
    entryName.startsWith(languageKey)
  );
}

async function resolveCompilerConfig(languageKey, requestedCompiler, requestedOptions) {
  const compilers = await fetchWandboxCompilers();

  if (requestedCompiler) {
    const matched = compilers.find((entry) => entry?.name === requestedCompiler);
    let options = requestedOptions;
    if (!options && languageKey === 'c++' && matched) {
      options = selectPreferredCppOption(matched.switches);
    }
    return {
      compiler: requestedCompiler,
      options,
    };
  }

  const matching = compilers.filter((entry) => matchesLanguage(entry, languageKey));
  if (matching.length > 0) {
    const preferredOrder =
      languageKey === 'python'
        ? [
            (c) => c.name === 'cpython-3.12.16',
            (c) => typeof c.name === 'string' && c.name.startsWith('cpython-3.12.') && !c.name.includes('head'),
            (c) => typeof c.name === 'string' && c.name.startsWith('cpython-3.11.') && !c.name.includes('head'),
            (c) => typeof c.name === 'string' && c.name.startsWith('cpython-3.') && !c.name.includes('head'),
            (c) => typeof c.name === 'string' && !c.name.includes('head') && !c.name.includes('2.7'),
            () => true,
          ]
        : [
            (c) => c.name === 'gcc-head',
            (c) => c.name === 'gcc-head-c',
            (c) => c.name === 'openjdk-head',
            (c) => c.name === 'rustc-head',
            (c) => c.name === 'golang-head',
            (c) => c.name === 'mono-head',
            (c) => c.name === 'bash',
            (c) => typeof c.name === 'string' && !c.name.includes('head'),
            () => true,
          ];

    let chosen = matching[0];
    for (const matcher of preferredOrder) {
      const found = matching.find(matcher);
      if (found) {
        chosen = found;
        break;
      }
    }

    const options =
      requestedOptions || (languageKey === 'c++' ? selectPreferredCppOption(chosen.switches) : undefined);

    return {
      compiler: chosen.name,
      options,
    };
  }

  const fallback = STATIC_WANDBOX_COMPILERS[languageKey] || languageKey;
  return {
    compiler: fallback,
    options: requestedOptions,
  };
}

export default async function handler(req, res) {
  const method = String(req.method || '').toUpperCase();

  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    res.end();
    return;
  }

  if (method === 'GET') {
    const action = getQueryParam(req, 'action');
    if (action === 'list') {
      const compilers = await fetchWandboxCompilers();
      const summary = compilers.map((item) => ({
        name: item?.name || '',
        language: item?.language || '',
        version: item?.version || '',
      }));
      sendJson(res, 200, { compilers: summary });
      return;
    }
    sendJson(res, 200, { ok: true, service: 'codesave-execute' });
    return;
  }

  if (method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    sendJson(res, 405, { error: 'Mètode HTTP no permès. Utilitza POST.' });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, err?.statusCode || 400, {
      error: err?.message || 'Petició no vàlida.',
    });
    return;
  }

  const rawCode = body?.code;
  if (typeof rawCode !== 'string') {
    sendJson(res, 400, { error: 'El camp «code» ha de ser una cadena de text.' });
    return;
  }
  if (rawCode.length > MAX_CODE_CHARS) {
    sendJson(res, 413, { error: 'El codi supera la longitud màxima permesa.' });
    return;
  }

  const rawLanguage = body?.language !== undefined ? String(body.language).trim() : '';
  if (rawLanguage.length > MAX_LANG_CHARS) {
    sendJson(res, 400, { error: 'El nom del llenguatge no és vàlid.' });
    return;
  }

  const rawCompiler =
    body?.compiler !== undefined && body?.compiler !== null
      ? String(body.compiler).trim()
      : '';
  if (rawCompiler) {
    if (rawCompiler.length > MAX_COMPILER_CHARS || !COMPILER_NAME_RE.test(rawCompiler)) {
      sendJson(res, 400, { error: 'El nom del compilador no és vàlid.' });
      return;
    }
  }

  const rawOptions =
    body?.options !== undefined && body?.options !== null ? String(body.options).trim() : '';
  if (rawOptions) {
    if (rawOptions.length > MAX_OPTIONS_CHARS || !OPTIONS_RE.test(rawOptions)) {
      sendJson(res, 400, { error: 'Les opcions del compilador no són vàlides.' });
      return;
    }
  }

  const rawStdin = body?.stdin !== undefined && body?.stdin !== null ? body.stdin : '';
  if (typeof rawStdin !== 'string') {
    sendJson(res, 400, { error: 'El camp «stdin» ha de ser una cadena de text.' });
    return;
  }
  if (rawStdin.length > MAX_STDIN_CHARS) {
    sendJson(res, 413, { error: 'L’entrada stdin supera la longitud màxima permesa.' });
    return;
  }

  const languageKey = normalizeLanguage(rawLanguage || rawCompiler);
  if (!languageKey && !rawCompiler) {
    sendJson(res, 400, { error: 'Cal indicar un llenguatge o compilador.' });
    return;
  }

  const startedAt = Date.now();
  const resolved = await resolveCompilerConfig(languageKey, rawCompiler || null, rawOptions || undefined);

  const wandboxPayload = {
    compiler: resolved.compiler,
    code: rawCode,
    stdin: rawStdin,
  };
  if (resolved.options) {
    wandboxPayload.options = resolved.options;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

  let upstream;
  try {
    upstream = await fetch(WANDBOX_COMPILE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(wandboxPayload),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err && err.name === 'AbortError') {
      sendJson(res, 504, {
        error: 'Temps d’espera esgotat connectant amb Wandbox des del servidor (màxim 25 s).',
      });
      return;
    }
    sendJson(res, 502, {
      error: 'No s’ha pogut connectar amb Wandbox des del servidor. Torna-ho a provar en uns segons.',
    });
    return;
  } finally {
    clearTimeout(timer);
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => '');
    sendJson(res, 502, {
      error: `Wandbox ha retornat HTTP ${upstream.status} amb el compilador «${resolved.compiler}».${
        detail ? ` ${detail.slice(0, 200)}` : ''
      }`,
      compiler: resolved.compiler,
    });
    return;
  }

  let data;
  try {
    data = await upstream.json();
  } catch {
    sendJson(res, 502, {
      error: 'La resposta de Wandbox no tenia un format JSON vàlid.',
      compiler: resolved.compiler,
    });
    return;
  }

  const compilerOutput = typeof data?.compiler_output === 'string' ? data.compiler_output : '';
  const compilerError = typeof data?.compiler_error === 'string' ? data.compiler_error : '';
  const compilerMessage =
    typeof data?.compiler_message === 'string'
      ? data.compiler_message
      : `${compilerOutput}${compilerError}`;
  const programOutput = typeof data?.program_output === 'string' ? data.program_output : '';
  const programError = typeof data?.program_error === 'string' ? data.program_error : '';
  const programMessage =
    typeof data?.program_message === 'string'
      ? data.program_message
      : `${programOutput}${programError}`;

  sendJson(res, 200, {
    compiler: resolved.compiler,
    options: resolved.options || null,
    status: data?.status !== undefined && data?.status !== null ? String(data.status) : '0',
    signal: data?.signal ? String(data.signal) : null,
    compiler_output: compilerOutput,
    compiler_error: compilerError,
    compiler_message: compilerMessage,
    program_output: programOutput,
    program_error: programError,
    program_message: programMessage,
    elapsed_ms: Date.now() - startedAt,
  });
}
