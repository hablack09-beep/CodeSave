import type { ProjectFile } from '../types/snippet';
import { getExtensionForLanguage } from './formatters';

const MULTIFILE_PREFIX = '/*__CODESAVE_MULTIFILE_V1__*/\n';

export function sanitizeProjectFilename(rawName: string): string {
  const base = String(rawName || '').split(/[\\/]/).pop() || '';
  return base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\.\./g, '')
    .trim();
}

export function getDefaultMainFilename(language: string): string {
  const norm = (language || '').trim().toLowerCase();
  if (norm === 'python' || norm === 'py') return 'main.py';
  if (norm === 'html') return 'index.html';
  if (norm === 'css' || norm === 'scss') return 'style.css';
  if (norm === 'javascript' || norm === 'js' || norm === 'node') return 'script.js';
  if (norm === 'typescript' || norm === 'ts') return 'index.ts';
  if (norm === 'c++' || norm === 'cpp') return 'main.cpp';
  if (norm === 'c') return 'main.c';
  if (norm === 'openjscad' || norm === 'jscad') return 'model.jscad';
  if (norm === 'sql') return 'query.sql';
  if (norm === 'bash' || norm === 'sh') return 'script.sh';
  if (norm === 'json') return 'data.json';
  if (norm === 'rust') return 'main.rs';
  if (norm === 'java') return 'Main.java';
  const ext = getExtensionForLanguage(language);
  return `codi${ext}`;
}

export function inferLanguageFromFilename(
  filename: string,
  fallbackLanguage = 'Altres'
): string {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.svg') || lower.endsWith('.xml')) {
    return 'HTML';
  }
  if (lower.endsWith('.css') || lower.endsWith('.scss')) return 'CSS';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'JavaScript';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'TypeScript';
  if (lower.endsWith('.py')) return 'Python';
  if (
    lower.endsWith('.cpp') ||
    lower.endsWith('.cc') ||
    lower.endsWith('.cxx') ||
    lower.endsWith('.c') ||
    lower.endsWith('.h') ||
    lower.endsWith('.hpp')
  ) {
    return 'C++';
  }
  if (lower.endsWith('.jscad')) return 'OpenJSCAD';
  if (lower.endsWith('.sql')) return 'SQL';
  if (lower.endsWith('.sh') || lower.endsWith('.bash')) return 'Bash';
  if (lower.endsWith('.json')) return 'JSON';
  if (lower.endsWith('.rs')) return 'Rust';
  if (lower.endsWith('.java')) return 'Java';
  if (
    lower.endsWith('.csv') ||
    lower.endsWith('.tsv') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.dat')
  ) {
    return 'Altres';
  }
  return fallbackLanguage;
}

export interface ParsedProjectCode {
  mainFilename: string;
  mainCode: string;
  extraFiles: ProjectFile[];
}

export function parseStoredProjectCode(
  rawCode: string,
  language: string
): ParsedProjectCode {
  const defaultMain = getDefaultMainFilename(language);
  if (typeof rawCode !== 'string' || !rawCode.startsWith(MULTIFILE_PREFIX)) {
    return {
      mainFilename: defaultMain,
      mainCode: typeof rawCode === 'string' ? rawCode : '',
      extraFiles: [],
    };
  }

  try {
    const jsonText = rawCode.slice(MULTIFILE_PREFIX.length);
    const parsed = JSON.parse(jsonText) as {
      mainName?: unknown;
      mainCode?: unknown;
      files?: unknown;
    };

    const mainFilename =
      typeof parsed.mainName === 'string' && sanitizeProjectFilename(parsed.mainName)
        ? sanitizeProjectFilename(parsed.mainName)
        : defaultMain;
    const mainCode = typeof parsed.mainCode === 'string' ? parsed.mainCode : '';

    const seen = new Set<string>([mainFilename.toLowerCase()]);
    const extraFiles: ProjectFile[] = [];

    if (Array.isArray(parsed.files)) {
      for (const item of parsed.files) {
        if (!item || typeof item !== 'object') continue;
        const entry = item as { name?: unknown; content?: unknown };
        if (typeof entry.name !== 'string' || typeof entry.content !== 'string') continue;
        const cleanName = sanitizeProjectFilename(entry.name);
        if (!cleanName) continue;
        const key = cleanName.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        extraFiles.push({
          name: cleanName,
          content: entry.content,
        });
      }
    }

    return {
      mainFilename,
      mainCode,
      extraFiles,
    };
  } catch {
    return {
      mainFilename: defaultMain,
      mainCode: rawCode,
      extraFiles: [],
    };
  }
}

export function serializeProjectCode(
  mainFilename: string,
  mainCode: string,
  extraFiles: ProjectFile[],
  language: string
): string {
  const defaultMain = getDefaultMainFilename(language);
  const cleanMain = sanitizeProjectFilename(mainFilename) || defaultMain;

  const seen = new Set<string>([cleanMain.toLowerCase()]);
  const cleanExtras: ProjectFile[] = [];
  for (const file of extraFiles) {
    const cleanName = sanitizeProjectFilename(file.name);
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleanExtras.push({
      name: cleanName,
      content: typeof file.content === 'string' ? file.content : '',
    });
  }

  if (cleanExtras.length === 0 && cleanMain === defaultMain) {
    return mainCode;
  }

  return `${MULTIFILE_PREFIX}${JSON.stringify({
    mainName: cleanMain,
    mainCode,
    files: cleanExtras,
  })}`;
}

export function downloadNamedFile(filename: string, content: string): string {
  const clean = sanitizeProjectFilename(filename) || 'fitxer.txt';
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = clean;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return clean;
}
