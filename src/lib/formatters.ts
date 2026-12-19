export type SupportedLanguage = 'python' | 'openjscad' | 'html' | 'cpp' | 'sql' | 'css' | 'generic';

export function detectLanguage(folderName: string): SupportedLanguage {
  const normalized = folderName.trim().toLowerCase();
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
    case 'openjscad':
      return '.jscad';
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
