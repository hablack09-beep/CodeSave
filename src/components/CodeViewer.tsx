import React, { useEffect, useState } from 'react';
import {
  Copy,
  Check,
  Download,
  Pencil,
  Trash2,
  WrapText,
  ArrowLeft,
  Code2,
  Plus,
  Globe,
  Lock,
  User as UserIcon,
  Folder as FolderIcon,
} from 'lucide-react';
import type { Folder, Snippet } from '../types/snippet';
import { copyToClipboard } from '../lib/clipboard';
import {
  countLines,
  detectLanguage,
  downloadSnippetFile,
  formatShortDate,
  getExtensionForLanguage,
} from '../lib/formatters';
import { CodeHighlighter } from './CodeHighlighter';

interface CodeViewerProps {
  snippet: Snippet | null;
  folderPathLabel: string | null;
  canEdit: boolean;
  canDelete: boolean;
  canToggleVisibility: boolean;
  canCreateSnippet: boolean;
  onBackMobile: () => void;
  onEdit: (snippet: Snippet) => void;
  onDelete: (snippet: Snippet) => void;
  onToggleVisibility: (snippet: Snippet) => void;
  onOpenAuthorProfile: (username: string) => void;
  onCreateSnippet: () => void;
  onNotify: (text: string, tone?: 'success' | 'error') => void;
  folders?: Folder[];
}

export const CodeViewer: React.FC<CodeViewerProps> = ({
  snippet,
  folderPathLabel,
  canEdit,
  canDelete,
  canToggleVisibility,
  canCreateSnippet,
  onBackMobile,
  onEdit,
  onDelete,
  onToggleVisibility,
  onOpenAuthorProfile,
  onCreateSnippet,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);
  const [wrapLines, setWrapLines] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [snippet?.id]);

  if (!snippet) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center bg-[#0d1117] px-6 text-center h-full">
        <Code2 className="w-10 h-10 text-[#7d8590] mb-4" />
        <h2 className="text-base font-semibold text-[#e6edf3]">
          Selecciona un fragment de codi
        </h2>
        <p className="text-sm text-[#8b949e] mt-1.5 max-w-sm leading-relaxed">
          Explora les carpetes de l’esquerra o utilitza el cercador superior per trobar, copiar o descarregar qualsevol snippet.
        </p>
        {canCreateSnippet && (
          <button
            type="button"
            onClick={onCreateSnippet}
            className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#238636] hover:bg-[#2ea043] rounded-md transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Nou Codi</span>
          </button>
        )}
      </main>
    );
  }

  const languageName = snippet.language || 'Altres';
  const fileExtension = getExtensionForLanguage(languageName);
  const language = detectLanguage(languageName);
  const lineCount = countLines(snippet.code);

  const handleCopy = async () => {
    const ok = await copyToClipboard(snippet.code);
    if (ok) {
      setCopied(true);
      onNotify('Codi copiat al porta-retalls.');
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      onNotify('No s’ha pogut copiar automàticament. Selecciona el text i prem Ctrl+C.', 'error');
    }
  };

  const handleDownload = () => {
    const filename = downloadSnippetFile(snippet.title, snippet.code, fileExtension);
    onNotify(`Fitxer descarregat: ${filename}`);
  };

  return (
    <main className="flex-1 flex flex-col bg-[#0d1117] min-w-0 h-full overflow-hidden">
      {/* Capçalera del fragment */}
      <div className="px-4 sm:px-6 py-4 border-b border-[#30363d] bg-[#161b22]/70 shrink-0">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={onBackMobile}
              className="md:hidden inline-flex items-center gap-1.5 text-xs font-medium text-[#58a6ff] mb-2.5 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Tornar a la llista</span>
            </button>

            <h1 className="text-lg sm:text-xl font-semibold text-[#e6edf3] tracking-tight break-words">
              {snippet.title}
            </h1>

            {snippet.description && (
              <p className="mt-1 text-sm text-[#8b949e] max-w-2xl leading-relaxed">
                {snippet.description}
              </p>
            )}

            <div className="mt-2.5 flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-[#7d8590]">
              {snippet.is_public ? (
                <button
                  type="button"
                  onClick={() => onOpenAuthorProfile(snippet.author_username)}
                  title={`Veure perfil públic de ${snippet.author_username}`}
                  className="inline-flex items-center gap-1 font-medium text-[#e6edf3] hover:text-[#58a6ff] transition-colors"
                >
                  <UserIcon className="w-3.5 h-3.5 text-[#58a6ff]" />
                  <span>Creat per: {snippet.author_username}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-[#e6edf3]">
                  <Lock className="w-3 h-3 text-[#8b949e]" />
                  <span>Privat</span>
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span className="text-[#8b949e]">
                {languageName} ({fileExtension})
              </span>
              {folderPathLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-[#8b949e]">
                    <FolderIcon className="w-3 h-3" />
                    <span>{folderPathLabel}</span>
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {lineCount} {lineCount === 1 ? 'línia' : 'línies'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatShortDate(snippet.created_at)}
              </span>
            </div>
          </div>

          {/* Botons d'acció */}
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setWrapLines((prev) => !prev)}
              aria-pressed={wrapLines}
              title={wrapLines ? 'Desactivar ajust de línia' : 'Activar ajust de línia'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] ${
                wrapLines
                  ? 'bg-[#21262d] border-[#58a6ff]/60 text-[#58a6ff]'
                  : 'bg-[#161b22] border-[#30363d] text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#21262d]'
              }`}
            >
              <WrapText className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Ajustar línies</span>
            </button>

            {canToggleVisibility && (
              <button
                type="button"
                onClick={() => onToggleVisibility(snippet)}
                title={
                  snippet.is_public
                    ? 'Convertir aquest codi en privat'
                    : 'Publicar aquest codi'
                }
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] ${
                  snippet.is_public
                    ? 'text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border-[#30363d]'
                    : 'text-[#58a6ff] bg-[#21262d] hover:bg-[#1f6feb]/20 border-[#58a6ff]/40'
                }`}
              >
                {snippet.is_public ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Fer privat</span>
                  </>
                ) : (
                  <>
                    <Globe className="w-3.5 h-3.5" />
                    <span>Publicar</span>
                  </>
                )}
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => onEdit(snippet)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Editar</span>
              </button>
            )}

            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete(snippet)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#f85149] bg-[#21262d] hover:bg-[#f85149]/15 border border-[#30363d] hover:border-[#f85149]/40 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f85149]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
              title={`Descarregar amb extensió ${fileExtension}`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descarregar</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] ${
                copied
                  ? 'bg-[#238636] text-white'
                  : 'bg-[#1f6feb] hover:bg-[#388bfd] text-white'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copiat!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar codi</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Superfície de codi */}
      <div className="flex-1 overflow-auto bg-[#0d1117] py-4">
        <CodeHighlighter
          code={snippet.code}
          language={language}
          wrapLines={wrapLines}
        />
      </div>
    </main>
  );
};
