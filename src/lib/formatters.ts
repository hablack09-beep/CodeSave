export type SupportedLanguage = 'python' | 'openjscad' | 'html' | 'cpp' | 'sql' | 'css' | 'generic';

export const LANGUAGE_OPTIONS = [
  'Python',
  'HTML',
  'C++',
  'OpenJSCAD',
  'JavaScript',
  'TypeScript',
  'CSS',
  'SQL',
  'Bash',
  'JSON',
  'Rust',
  'Java',
  'Altres',
] as const;

export type SnippetLanguageOption = (typeof LANGUAGE_OPTIONS)[number];

const LANGUAGE_EXTENSION_MAP: Record<string, string> = {
  python: '.py',
  html: '.html',
  'c++': '.cpp',
  cpp: '.cpp',
  openjscad: '.jscad',
  javascript: '.js',
  typescript: '.ts',
  css: '.css',
  sql: '.sql',
  bash: '.sh',
  json: '.json',
  rust: '.rs',
  java: '.java',
  altres: '.txt',
};

export function getExtensionForLanguage(language: string): string {
  const key = language.trim().toLowerCase();
  if (key in LANGUAGE_EXTENSION_MAP) {
    return LANGUAGE_EXTENSION_MAP[key];
  }
  return inferExtensionFromName(language);
}

export function normalizeLanguageLabel(
  rawLanguage?: string | null,
  fallbackFolderName?: string | null
): string {
  const candidate = (rawLanguage || '').trim();
  if (candidate) {
    const lower = candidate.toLowerCase();
    const matched = LANGUAGE_OPTIONS.find((opt) => opt.toLowerCase() === lower);
    if (matched) return matched;
    if (lower === 'py') return 'Python';
    if (lower === 'js' || lower === 'node') return 'JavaScript';
    if (lower === 'ts') return 'TypeScript';
    if (lower === 'cpp' || lower === 'c' || lower === 'arduino' || lower === 'esp32') return 'C++';
    if (lower === 'shell' || lower === 'sh') return 'Bash';
    return candidate;
  }

  const folder = (fallbackFolderName || '').trim().toLowerCase();
  if (folder) {
    if (folder.includes('python') || folder === 'py') return 'Python';
    if (folder.includes('openjscad') || folder.includes('jscad')) return 'OpenJSCAD';
    if (folder.includes('typescript') || folder === 'ts') return 'TypeScript';
    if (folder.includes('javascript') || folder === 'js' || folder.includes('node')) return 'JavaScript';
    if (folder.includes('html') || folder.includes('xml') || folder.includes('svg')) return 'HTML';
    if (
      folder.includes('c++') ||
      folder.includes('cpp') ||
      folder.includes('arduino') ||
      folder.includes('esp32') ||
      folder === 'c'
    ) {
      return 'C++';
    }
    if (folder.includes('css') || folder.includes('scss')) return 'CSS';
    if (folder.includes('sql') || folder.includes('postgres')) return 'SQL';
    if (folder.includes('bash') || folder.includes('shell')) return 'Bash';
    if (folder.includes('json')) return 'JSON';
    if (folder.includes('rust')) return 'Rust';
    if (folder.includes('java')) return 'Java';
  }

  return 'Altres';
}

export function detectLanguage(languageOrFolderName: string): SupportedLanguage {
  const normalized = languageOrFolderName.trim().toLowerCase();
  if (normalized.includes('python') || normalized === 'py') return 'python';
  if (
    normalized.includes('jscad') ||
    normalized.includes('javascript') ||
    normalized === 'js' ||
    normalized.includes('typescript') ||
    normalized === 'ts' ||
    normalized.includes('node')
  ) {
    return 'openjscad';
  }
  if (normalized.includes('html') || normalized.includes('xml') || normalized.includes('svg')) {
    return 'html';
  }
  if (
    normalized.includes('c++') ||
    normalized.includes('cpp') ||
    normalized.includes('arduino') ||
    normalized.includes('esp32') ||
    normalized === 'c'
  ) {
    return 'cpp';
  }
  if (normalized.includes('sql') || normalized.includes('postgres')) return 'sql';
  if (normalized.includes('css') || normalized.includes('scss')) return 'css';
  return 'generic';
}

export function inferExtensionFromName(folderName: string): string {
  const lang = detectLanguage(folderName);
  switch (lang) {
    case 'python':
      return '.py';
    case 'openjscad': {
      const lower = folderName.trim().toLowerCase();
      if (lower.includes('typescript') || lower === 'ts') return '.ts';
      if (lower.includes('javascript') || lower === 'js' || lower.includes('node')) return '.js';
      return '.jscad';
    }
    case 'html':
      return '.html';
    case 'cpp':
      return '.cpp';
    case 'sql':
      return '.sql';
    case 'css':
      return '.css';
    default: {
      const lower = folderName.trim().toLowerCase();
      if (lower.includes('rust')) return '.rs';
      if (lower.includes('bash') || lower.includes('shell')) return '.sh';
      if (lower.includes('json')) return '.json';
      if (lower.includes('java')) return '.java';
      if (lower.includes('go')) return '.go';
      if (lower.includes('php')) return '.php';
      return '.txt';
    }
  }
}

export function normalizeExtension(rawExt: string): string {
  const cleaned = rawExt
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[^a-z0-9.]/g, '');
  if (!cleaned) return '.txt';
  const withoutLeadingDots = cleaned.replace(/^\.+/, '');
  return withoutLeadingDots ? `.${withoutLeadingDots}` : '.txt';
}

export function buildDownloadFilename(title: string, extension: string): string {
  const normalizedExt = normalizeExtension(extension);
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  return `${slug || 'fragment-codi'}${normalizedExt}`;
}

export function downloadSnippetFile(title: string, code: string, extension: string): string {
  const filename = buildDownloadFilename(title, extension);
  const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

export function formatShortDate(isoDate: string): string {
  try {
    const date = new Date(isoDate);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ca-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

export function countLines(code: string): number {
  if (!code) return 0;
  return code.split(/\r\n|\r|\n/).length;
}
