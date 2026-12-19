import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  RotateCcw,
  X,
  Terminal,
  Loader2,
  Box,
  Globe,
  AlertCircle,
  Paperclip,
  FileText,
  Plus,
  Eye,
  Download,
} from 'lucide-react';
import {
  WandboxNetworkError,
  buildHtmlPreviewSrcDoc,
  buildJsRunnerSrcDoc,
  buildOpenJscadSrcDoc,
  buildPyodideRunnerSrcDoc,
  detectExecutionMode,
  detectPythonInputFiles,
  executeWithWandbox,
  extractMissingFileFromError,
  isPythonLanguage,
  sanitizeVirtualFilename,
  type ConsoleEntry,
  type ExecutionMode,
  type RunnerVirtualFile,
} from '../lib/codeRunner';
import type { ProjectFile } from '../types/snippet';

const MAX_TEMP_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_TEMP_BYTES = 10 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function readFileAsBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

const MAX_PREVIEW_CHARS = 50000;

interface GeneratedPreviewState {
  name: string;
  text: string;
  isBinary: boolean;
  truncated: boolean;
}

interface CodeRunnerPanelProps {
  snippetId: string;
  code: string;
  language: string;
  mainFilename?: string;
  extraFiles?: ProjectFile[];
  runNonce: number;
  onClose: () => void;
}

export const CodeRunnerPanel: React.FC<CodeRunnerPanelProps> = ({
  snippetId,
  code,
  language,
  mainFilename,
  extraFiles = [],
  runNonce,
  onClose,
}) => {
  const [stdin, setStdin] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<RunnerVirtualFile[]>([]);
  const [attachWarning, setAttachWarning] = useState('');
  const [showVirtualCreator, setShowVirtualCreator] = useState(false);
  const [virtualFileName, setVirtualFileName] = useState('');
  const [virtualFileContent, setVirtualFileContent] = useState('');
  const [virtualError, setVirtualError] = useState('');
  const [generatedFiles, setGeneratedFiles] = useState<RunnerVirtualFile[]>([]);
  const [previewFile, setPreviewFile] = useState<GeneratedPreviewState | null>(null);
  const [missingFileErrorName, setMissingFileErrorName] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [mode, setMode] = useState<ExecutionMode>(() => detectExecutionMode(language, code));
  const [engineLabel, setEngineLabel] = useState('');
  const [entries, setEntries] = useState<ConsoleEntry[]>([]);
  const [statusNote, setStatusNote] = useState('');
  const [statusIsError, setStatusIsError] = useState(false);
  const [iframeSrcDoc, setIframeSrcDoc] = useState<string>('');
  const [runId, setRunId] = useState<string>('');

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextEntryId = useRef(1);
  const activeRunIdRef = useRef('');

  const isPython = isPythonLanguage(language);

  const projectVirtualFiles = useMemo<RunnerVirtualFile[]>(() => {
    if (!extraFiles || extraFiles.length === 0) return [];
    const encoder = new TextEncoder();
    return extraFiles.map((file) => {
      const bytes = encoder.encode(file.content || '');
      return {
        name: sanitizeVirtualFilename(file.name),
        base64: bytesToBase64(bytes),
        size: bytes.length,
      };
    });
  }, [extraFiles]);

  const mergedPyodideFiles = useMemo<RunnerVirtualFile[]>(() => {
    if (projectVirtualFiles.length === 0) return attachedFiles;
    const byName = new Map<string, RunnerVirtualFile>();
    for (const pf of projectVirtualFiles) {
      byName.set(pf.name, pf);
    }
    for (const af of attachedFiles) {
      byName.set(af.name, af);
    }
    return Array.from(byName.values());
  }, [attachedFiles, projectVirtualFiles]);

  const missingInputFiles = useMemo(() => {
    if (!isPython) return [];
    const needed = detectPythonInputFiles(code);
    if (needed.length === 0) return [];
    const present = new Set(mergedPyodideFiles.map((file) => file.name.toLowerCase()));
    return needed.filter((name) => !present.has(name.toLowerCase()));
  }, [code, isPython, mergedPyodideFiles]);

  const handleAttachFiles = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const selected = Array.from(e.target.files || []);
      e.target.value = '';
      if (selected.length === 0) return;

      setAttachWarning('');
      const warnings: string[] = [];
      const incoming = new Map<string, RunnerVirtualFile>();

      for (const existing of attachedFiles) {
        incoming.set(existing.name, existing);
      }

      for (const file of selected) {
        if (file.size > MAX_TEMP_FILE_BYTES) {
          warnings.push(`«${file.name}» supera el límit de 5 MB.`);
          continue;
        }
        const safeName = sanitizeVirtualFilename(file.name);
        try {
          const base64 = await readFileAsBase64(file);
          incoming.set(safeName, {
            name: safeName,
            base64,
            size: file.size,
          });
        } catch {
          warnings.push(`No s’ha pogut llegir «${file.name}».`);
        }
      }

      let totalBytes = 0;
      const accepted: RunnerVirtualFile[] = [];
      for (const item of incoming.values()) {
        if (totalBytes + item.size > MAX_TOTAL_TEMP_BYTES) {
          warnings.push(`«${item.name}» supera el límit total de 10 MB.`);
          continue;
        }
        totalBytes += item.size;
        accepted.push(item);
      }

      setAttachedFiles(accepted);
      if (warnings.length > 0) {
        setAttachWarning(warnings[0]);
      }
      setMissingFileErrorName((prev) =>
        prev && accepted.some((f) => f.name.toLowerCase() === prev.toLowerCase()) ? null : prev
      );
    },
    [attachedFiles]
  );

  const handleRemoveFile = useCallback((name: string) => {
    setAttachedFiles((prev) => prev.filter((item) => item.name !== name));
    setAttachWarning('');
  }, []);

  const handleSaveVirtualFile = useCallback(() => {
    const trimmed = virtualFileName.trim();
    if (!trimmed) {
      setVirtualError('Escriu un nom per al fitxer (ex: dades.csv).');
      return;
    }

    const safeName = sanitizeVirtualFilename(trimmed);
    const bytes = new TextEncoder().encode(virtualFileContent);
    if (bytes.length > MAX_TEMP_FILE_BYTES) {
      setVirtualError('El fitxer supera el límit màxim de 5 MB.');
      return;
    }

    const otherBytes = attachedFiles
      .filter((item) => item.name !== safeName)
      .reduce((acc, item) => acc + item.size, 0);
    if (otherBytes + bytes.length > MAX_TOTAL_TEMP_BYTES) {
      setVirtualError('Se supera el límit total de 10 MB de fitxers temporals.');
      return;
    }

    const newFile: RunnerVirtualFile = {
      name: safeName,
      base64: bytesToBase64(bytes),
      size: bytes.length,
    };

    setAttachedFiles((prev) => [
      ...prev.filter((item) => item.name !== safeName),
      newFile,
    ]);
    setAttachWarning('');
    setVirtualError('');
    setVirtualFileName('');
    setVirtualFileContent('');
    setShowVirtualCreator(false);
    setMissingFileErrorName((prev) =>
      prev && prev.toLowerCase() === safeName.toLowerCase() ? null : prev
    );
  }, [attachedFiles, virtualFileContent, virtualFileName]);

  const handleTogglePreviewGenerated = useCallback(
    (file: RunnerVirtualFile) => {
      if (previewFile && previewFile.name === file.name) {
        setPreviewFile(null);
        return;
      }
      try {
        const bytes = base64ToBytes(file.base64);
        const probeLength = Math.min(bytes.length, 8192);
        let isBinary = false;
        for (let i = 0; i < probeLength; i++) {
          if (bytes[i] === 0) {
            isBinary = true;
            break;
          }
        }
        if (isBinary) {
          setPreviewFile({
            name: file.name,
            text: '',
            isBinary: true,
            truncated: false,
          });
          return;
        }
        const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
        const truncated = decoded.length > MAX_PREVIEW_CHARS;
        setPreviewFile({
          name: file.name,
          text: truncated ? decoded.slice(0, MAX_PREVIEW_CHARS) : decoded,
          isBinary: false,
          truncated,
        });
      } catch {
        setPreviewFile({
          name: file.name,
          text: '',
          isBinary: true,
          truncated: false,
        });
      }
    },
    [previewFile]
  );

  const handleDownloadGenerated = useCallback((file: RunnerVirtualFile) => {
    try {
      const safeBytes = new Uint8Array(base64ToBytes(file.base64));
      const blob = new Blob([safeBytes]);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = sanitizeVirtualFilename(file.name);
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Ignora errors de descàrrega silenciosament
    }
  }, []);

  const appendEntry = useCallback(
    (level: ConsoleEntry['level'], text: string) => {
      if (!text) return;
      const id = nextEntryId.current++;
      setEntries((prev) => [...prev.slice(-199), { id, level, text }]);
    },
    []
  );

  const runViaWandbox = useCallback(
    async (id: string, stdinValue: string) => {
      setMode('wandbox');
      setEngineLabel(`Wandbox (/api/execute) · ${language}`);
      setRunning(true);
      try {
        const result = await executeWithWandbox(language, code, stdinValue);
        if (activeRunIdRef.current !== id) return;

        const stdSuffix = result.options ? ` (${result.options})` : '';
        setEngineLabel(`Wandbox · ${result.compiler}${stdSuffix}`);
        const hasCompilerErr = Boolean(result.compilerError.trim());
        const hasProgramErr = Boolean(result.programError.trim());
        const hasOutput = Boolean(result.programOutput.trim());
        const hasCompilerOut = Boolean(result.compilerOutput.trim());

        if (hasCompilerOut) appendEntry('info', result.compilerOutput);
        if (hasCompilerErr) appendEntry('stderr', result.compilerError);
        if (hasOutput) appendEntry('stdout', result.programOutput);
        if (hasProgramErr) appendEntry('stderr', result.programError);

        if (!hasCompilerOut && !hasCompilerErr && !hasOutput && !hasProgramErr) {
          appendEntry('info', '(El programa ha finalitzat sense imprimir cap sortida.)');
        }

        const exitCode = result.status;
        const failed = exitCode !== '0' || Boolean(result.signal);
        setStatusIsError(failed);
        setStatusNote(
          result.signal
            ? `Senyal ${result.signal} · ${result.elapsedMs} ms`
            : `Sortida ${exitCode} · ${result.elapsedMs} ms`
        );
        setRunning(false);
      } catch (err) {
        if (activeRunIdRef.current !== id) return;

        // Pla B per a Python: si /api/execute no respon en entorn local, utilitza Pyodide (CDN)
        if (
          err instanceof WandboxNetworkError &&
          err.serverUnavailable &&
          isPythonLanguage(language)
        ) {
          appendEntry('warn', err.message);
          appendEntry(
            'info',
            'Activant Pyodide (pla B al navegador via CDN) per executar Python...'
          );
          setMode('pyodide');
          setEngineLabel('Python (Pyodide · pla B)');
          setRunning(true);
          setIframeSrcDoc(buildPyodideRunnerSrcDoc(code, stdinValue, id, mergedPyodideFiles));
          return;
        }

        const msg =
          err instanceof WandboxNetworkError || err instanceof Error
            ? err.message
            : 'No s’ha pogut executar el codi. Torna-ho a provar.';
        appendEntry('stderr', msg);
        setStatusIsError(true);
        setStatusNote('Error d’execució');
        setRunning(false);
      }
    },
    [appendEntry, code, language, mergedPyodideFiles]
  );

  // Escolta segura dels missatges postMessage provinents de l'iframe sandbox
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) {
        return;
      }
      const data = event.data as {
        source?: string;
        runId?: string;
        type?: 'log' | 'done' | 'error' | 'files';
        level?: ConsoleEntry['level'];
        text?: string;
        files?: unknown;
      } | null;

      if (!data || data.source !== 'codesave-runner') return;
      if (data.runId !== activeRunIdRef.current) return;

      if (data.type === 'log' && typeof data.text === 'string') {
        const sliced = data.text.slice(0, 20000);
        appendEntry(data.level || 'stdout', sliced);
        if (data.level === 'stderr') {
          const detectedMissing = extractMissingFileFromError(sliced);
          if (detectedMissing) {
            setMissingFileErrorName(detectedMissing);
          }
        }
      } else if (data.type === 'files' && Array.isArray(data.files)) {
        const validated: RunnerVirtualFile[] = [];
        let total = 0;
        for (const entry of data.files) {
          if (!entry || typeof entry !== 'object') continue;
          const raw = entry as { name?: unknown; base64?: unknown; size?: unknown };
          if (
            typeof raw.name !== 'string' ||
            typeof raw.base64 !== 'string' ||
            typeof raw.size !== 'number' ||
            !Number.isFinite(raw.size) ||
            raw.size < 0 ||
            raw.size > MAX_TEMP_FILE_BYTES
          ) {
            continue;
          }
          if (total + raw.size > MAX_TOTAL_TEMP_BYTES) continue;
          total += raw.size;
          validated.push({
            name: sanitizeVirtualFilename(raw.name),
            base64: raw.base64,
            size: raw.size,
          });
        }
        setGeneratedFiles(validated);
      } else if (data.type === 'done') {
        setRunning(false);
        if (typeof data.text === 'string') {
          setStatusNote(data.text);
          setStatusIsError(data.level === 'stderr');
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [appendEntry]);

  const execute = useCallback(
    async (stdinValue: string) => {
      const id = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      activeRunIdRef.current = id;
      setRunId(id);
      setEntries([]);
      setGeneratedFiles([]);
      setPreviewFile(null);
      setMissingFileErrorName(null);
      setStatusNote('');
      setStatusIsError(false);
      setIframeSrcDoc('');

      const detected = detectExecutionMode(language, code);
      setMode(detected);

      if (detected === 'html') {
        const hasProjectBundle = extraFiles.length > 0;
        setEngineLabel(
          language.trim().toLowerCase() === 'css' && !hasProjectBundle
            ? 'Vista prèvia CSS'
            : hasProjectBundle
              ? `Vista prèvia Web (${mainFilename || 'index.html'} + ${extraFiles.length})`
              : 'Vista prèvia HTML'
        );
        setRunning(false);
        setIframeSrcDoc(buildHtmlPreviewSrcDoc(code, language, id, extraFiles));
        setStatusNote('Renderitzat al navegador');
        return;
      }

      if (detected === 'openjscad') {
        setEngineLabel('OpenJSCAD 3D (CDN)');
        setRunning(true);
        setIframeSrcDoc(buildOpenJscadSrcDoc(code, id));
        return;
      }

      if (detected === 'javascript') {
        setEngineLabel('JavaScript (navegador)');
        setRunning(true);
        setIframeSrcDoc(buildJsRunnerSrcDoc(code, stdinValue, id));
        return;
      }

      if (detected === 'pyodide') {
        setEngineLabel('Python (Pyodide CDN)');
        setRunning(true);
        setIframeSrcDoc(buildPyodideRunnerSrcDoc(code, stdinValue, id, mergedPyodideFiles));
        return;
      }

      // C++, C, Java i resta de llenguatges via la ruta pròpia /api/execute
      await runViaWandbox(id, stdinValue);
    },
    [code, extraFiles, language, mainFilename, mergedPyodideFiles, runViaWandbox]
  );

  // Executa automàticament en prémer "▶ Executar"
  const lastRunNonceRef = useRef<number>(-1);
  useEffect(() => {
    if (lastRunNonceRef.current === runNonce) return;
    lastRunNonceRef.current = runNonce;
    void execute(stdin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runNonce, snippetId]);

  const showVisualFrame = mode === 'html' || mode === 'openjscad';
  const showHiddenRunnerFrame = mode === 'javascript' || mode === 'pyodide';

  return (
    <section
      aria-label="Panell d'execució de codi"
      className="flex flex-col border-t-2 border-[#30363d] bg-[#161b22] shrink-0 h-[44vh] min-h-[260px] max-h-[520px]"
    >
      {/* Capçalera del panell */}
      <div className="flex items-center justify-between gap-3 px-4 py-2 border-b border-[#30363d] bg-[#161b22] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {mode === 'openjscad' ? (
            <Box className="w-4 h-4 text-[#58a6ff] shrink-0" />
          ) : mode === 'html' ? (
            <Globe className="w-4 h-4 text-[#3fb950] shrink-0" />
          ) : (
            <Terminal className="w-4 h-4 text-[#3fb950] shrink-0" />
          )}
          <span className="text-xs font-semibold text-[#e6edf3] truncate">
            {engineLabel || language}
          </span>
          {running && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[#58a6ff] whitespace-nowrap shrink-0">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Executant...</span>
            </span>
          )}
          {!running && statusNote && (
            <span
              className={`text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
                statusIsError ? 'text-[#f85149]' : 'text-[#8b949e]'
              }`}
            >
              · {statusNote}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void execute(stdin)}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-[#238636] hover:bg-[#2ea043] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
          >
            {running ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RotateCcw className="w-3 h-3" />
            )}
            <span>Tornar a executar</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tancar panell d’execució"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>Tancar</span>
          </button>
        </div>
      </div>

      {/* Entrada de dades (stdin / input) */}
      <div className="px-4 py-2 border-b border-[#21262d] bg-[#161b22]/80 shrink-0 max-h-[240px] overflow-y-auto">
        {isPython && missingInputFiles.length > 0 && (
          <div
            role="status"
            className="mb-2 px-2.5 py-1.5 text-[11px] leading-snug text-[#e3b341] bg-[#e3b341]/10 border border-[#e3b341]/30 rounded-md"
          >
            {missingInputFiles.length === 1 ? (
              <>
                💡 Aquest codi utilitza el fitxer{' '}
                <span className="font-mono font-semibold text-[#f2cc60]">
                  {missingInputFiles[0]}
                </span>
                . Crea&apos;l amb &apos;+ Crear fitxer virtual&apos; o adjunta&apos;l abans d&apos;executar
              </>
            ) : (
              <>
                💡 Aquest codi utilitza els fitxers{' '}
                <span className="font-mono font-semibold text-[#f2cc60]">
                  {missingInputFiles.join(', ')}
                </span>
                . Crea&apos;ls amb &apos;+ Crear fitxer virtual&apos; o adjunta&apos;ls abans d&apos;executar
              </>
            )}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
          <label
            htmlFor="codesave-runner-stdin"
            className="text-[11px] font-medium text-[#8b949e]"
          >
            Entrada de dades (stdin / input)
          </label>
          <div className="flex items-center gap-2 flex-wrap">
            {isPython && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setVirtualError('');
                    setShowVirtualCreator((prev) => !prev);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border rounded-md transition-colors whitespace-nowrap ${
                    showVirtualCreator
                      ? 'text-[#e6edf3] bg-[#30363d] border-[#58a6ff]'
                      : 'text-[#8b949e] hover:text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border-[#30363d]'
                  }`}
                  title="Crea un fitxer de text temporal directament dins Pyodide"
                >
                  <Plus className="w-3 h-3" />
                  <span>Crear fitxer virtual</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".csv,.txt,.json,.tsv,.xml,.md,.yaml,.yml,.log,.dat,.in,.py,text/*,application/json"
                  onChange={(e) => void handleAttachFiles(e)}
                  className="hidden"
                  aria-label="Seleccionar fitxers temporals per a Python"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#8b949e] hover:text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap"
                  title="Carrega fitxers locals (.csv, .txt, .json...) a la memòria temporal de Pyodide"
                >
                  <Paperclip className="w-3 h-3" />
                  <span>Adjuntar fitxers temporals</span>
                </button>
              </>
            )}
            <span className="text-[10px] text-[#7d8590] font-mono hidden sm:inline">
              Ctrl+Enter per tornar a executar
            </span>
          </div>
        </div>
        <textarea
          id="codesave-runner-stdin"
          rows={2}
          value={stdin}
          onChange={(e) => setStdin(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              void execute(stdin);
            }
          }}
          placeholder="Escriu aquí els valors d’entrada si el programa utilitza cin, input(), Scanner, prompt()..."
          className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] resize-none"
        />
        {isPython && showVirtualCreator && (
          <div className="mt-2 p-2.5 bg-[#0d1117] border border-[#30363d] rounded-md space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#e6edf3]">
                Nou fitxer virtual per a Pyodide
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowVirtualCreator(false);
                  setVirtualError('');
                }}
                aria-label="Tancar creador de fitxer virtual"
                className="text-[#8b949e] hover:text-[#e6edf3]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={virtualFileName}
              onChange={(e) => {
                setVirtualFileName(e.target.value);
                if (virtualError) setVirtualError('');
              }}
              placeholder="Nom del fitxer (ex: dades.csv, notes.txt, config.json)"
              className="w-full px-2.5 py-1 text-xs font-mono bg-[#161b22] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff]"
            />
            <textarea
              rows={3}
              value={virtualFileContent}
              onChange={(e) => setVirtualFileContent(e.target.value)}
              placeholder="Escriu o enganxa aquí el contingut del fitxer..."
              className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#161b22] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] resize-y"
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-[#f85149]">{virtualError}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowVirtualCreator(false);
                    setVirtualError('');
                  }}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors"
                >
                  Cancel·lar
                </button>
                <button
                  type="button"
                  onClick={handleSaveVirtualFile}
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#238636] hover:bg-[#2ea043] rounded-md transition-colors"
                >
                  Guardar fitxer
                </button>
              </div>
            </div>
          </div>
        )}
        {isPython && (attachedFiles.length > 0 || attachWarning) && (
          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
            {attachedFiles.map((file) => (
              <span
                key={file.name}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-mono bg-[#0d1117] text-[#e6edf3] border border-[#30363d] rounded-md"
              >
                <FileText className="w-3 h-3 text-[#58a6ff] shrink-0" />
                <span className="max-w-[160px] truncate" title={file.name}>
                  {file.name}
                </span>
                <span className="text-[10px] text-[#7d8590] tabular-nums">
                  {formatBytes(file.size)}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveFile(file.name)}
                  aria-label={`Treure ${file.name}`}
                  className="text-[#8b949e] hover:text-[#f85149] transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {attachWarning && (
              <span className="text-[11px] text-[#e3b341]">{attachWarning}</span>
            )}
          </div>
        )}
      </div>

      {/* Sortida / Vista prèvia */}
      <div className="flex-1 min-h-0 flex flex-col bg-[#0d1117] overflow-hidden">
        {showVisualFrame ? (
          <div className="flex-1 flex flex-col min-h-0">
            <iframe
              key={runId}
              ref={iframeRef}
              title={mode === 'openjscad' ? 'Visor 3D OpenJSCAD' : 'Vista prèvia HTML/CSS'}
              sandbox="allow-scripts"
              srcDoc={iframeSrcDoc}
              className={`w-full flex-1 min-h-0 border-0 ${
                mode === 'html' ? 'bg-white' : 'bg-[#0d1117]'
              }`}
            />
            {entries.length > 0 && (
              <div className="max-h-24 overflow-y-auto border-t border-[#30363d] bg-[#0d1117] px-3 py-2 font-mono text-xs space-y-1">
                {entries.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex items-start gap-1.5 whitespace-pre-wrap break-words ${
                      entry.level === 'stderr'
                        ? 'text-[#f85149]'
                        : entry.level === 'warn'
                          ? 'text-[#e3b341]'
                          : 'text-[#e6edf3]'
                    }`}
                  >
                    {entry.level === 'stderr' && (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{entry.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed">
            {running && entries.length === 0 ? (
              <div className="flex items-center gap-2 text-[#8b949e]">
                <Play className="w-3.5 h-3.5 text-[#3fb950]" />
                <span>Executant el codi i esperant sortida...</span>
              </div>
            ) : (
              <div className="space-y-1">
                {entries.map((entry) => (
                  <pre
                    key={entry.id}
                    className={`whitespace-pre-wrap break-words font-mono m-0 ${
                      entry.level === 'stderr'
                        ? 'text-[#f85149]'
                        : entry.level === 'warn'
                          ? 'text-[#e3b341]'
                          : entry.level === 'info'
                            ? 'text-[#8b949e]'
                            : 'text-[#e6edf3]'
                    }`}
                  >
                    {entry.text}
                  </pre>
                ))}
                {isPython && missingFileErrorName && (
                  <div
                    role="alert"
                    className="mt-2.5 px-3 py-2 text-xs font-sans text-[#e3b341] bg-[#e3b341]/10 border border-[#e3b341]/30 rounded-md flex items-center justify-between gap-2 flex-wrap"
                  >
                    <span>
                      ⚠️ Falta el fitxer{' '}
                      <span className="font-mono font-semibold text-[#f2cc60]">
                        {missingFileErrorName}
                      </span>
                      . Fes clic a &apos;+ Crear fitxer virtual&apos; per crear-lo en un segon.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setVirtualFileName(missingFileErrorName);
                        setVirtualError('');
                        setShowVirtualCreator(true);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-white bg-[#238636] hover:bg-[#2ea043] rounded-md transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Crear {missingFileErrorName}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {!showVisualFrame && previewFile && (
          <div className="border-t border-[#30363d] bg-[#161b22] px-3 py-2 shrink-0 max-h-40 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <FileText className="w-3.5 h-3.5 text-[#3fb950] shrink-0" />
                <span className="text-[11px] font-mono font-semibold text-[#e6edf3] truncate">
                  {previewFile.name}
                </span>
                {previewFile.truncated && (
                  <span className="text-[10px] text-[#8b949e] whitespace-nowrap">
                    (mostrant els primers 50.000 caràcters)
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewFile(null)}
                aria-label="Tancar vista prèvia del fitxer"
                className="text-[#8b949e] hover:text-[#e6edf3]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {previewFile.isBinary ? (
              <p className="text-[11px] text-[#8b949e] m-0">
                Aquest fitxer és binari i no es pot mostrar com a text. Utilitza «Descarregar» per obrir-lo.
              </p>
            ) : (
              <pre className="flex-1 overflow-auto p-2 m-0 text-xs font-mono bg-[#0d1117] text-[#e6edf3] border border-[#30363d] rounded-md whitespace-pre-wrap break-words">
                {previewFile.text || '(Fitxer buit)'}
              </pre>
            )}
          </div>
        )}

        {!showVisualFrame && generatedFiles.length > 0 && (
          <div className="border-t border-[#30363d] bg-[#161b22] px-3 py-2 shrink-0 space-y-1.5">
            <div className="text-[11px] font-semibold text-[#e6edf3]">
              {generatedFiles.length === 1
                ? '📄 Fitxer generat pel programa:'
                : '📄 Fitxers generats pel programa:'}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {generatedFiles.map((file) => {
                const isViewing = previewFile?.name === file.name;
                return (
                  <span
                    key={file.name}
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-mono bg-[#0d1117] text-[#e6edf3] border rounded-md ${
                      isViewing ? 'border-[#3fb950]' : 'border-[#30363d]'
                    }`}
                  >
                    <FileText className="w-3 h-3 text-[#3fb950] shrink-0" />
                    <span className="max-w-[160px] truncate" title={file.name}>
                      {file.name}
                    </span>
                    <span className="text-[10px] text-[#7d8590] tabular-nums">
                      {formatBytes(file.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleTogglePreviewGenerated(file)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-sans font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] rounded transition-colors"
                      title={`Veure ${file.name}`}
                    >
                      <Eye className="w-3 h-3" />
                      <span>{isViewing ? 'Amagar' : 'Veure'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadGenerated(file)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-sans font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] rounded transition-colors"
                      title={`Descarregar ${file.name}`}
                    >
                      <Download className="w-3 h-3" />
                      <span>Descarregar</span>
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Iframe ocult per executar JS i Pyodide de forma aïllada */}
        {showHiddenRunnerFrame && iframeSrcDoc && (
          <iframe
            key={runId}
            ref={iframeRef}
            title="Executor aïllat de codi"
            sandbox="allow-scripts"
            srcDoc={iframeSrcDoc}
            className="hidden"
          />
        )}
      </div>
    </section>
  );
};
