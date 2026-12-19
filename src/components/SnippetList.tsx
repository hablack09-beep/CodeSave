import React, { useState } from 'react';
import {
  Plus,
  SearchX,
  FileCode2,
  Globe,
  Lock,
  GripVertical,
  ArrowLeft,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { Folder, Snippet, ViewMode } from '../types/snippet';
import { formatShortDate } from '../lib/formatters';

interface SnippetListProps {
  snippets: Snippet[];
  foldersById: Record<string, Folder>;
  activeHeading: string;
  viewMode: ViewMode;
  searchQuery: string;
  selectedLanguageFilter: string;
  availableLanguages: string[];
  profileUsername: string | null;
  selectedSnippetId: string | null;
  canCreateSnippet: boolean;
  loading: boolean;
  onSelectSnippet: (snippetId: string) => void;
  onCreateSnippet: () => void;
  onToggleVisibility: (snippet: Snippet) => void;
  onSelectLanguageFilter: (lang: string) => void;
  onOpenAuthorProfile: (username: string) => void;
  onBackFromProfile: () => void;
  onClearSearch: () => void;
}

export const SnippetList: React.FC<SnippetListProps> = ({
  snippets,
  foldersById,
  activeHeading,
  viewMode,
  searchQuery,
  selectedLanguageFilter,
  availableLanguages,
  profileUsername,
  selectedSnippetId,
  canCreateSnippet,
  loading,
  onSelectSnippet,
  onCreateSnippet,
  onToggleVisibility,
  onSelectLanguageFilter,
  onOpenAuthorProfile,
  onBackFromProfile,
  onClearSearch,
}) => {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const countLabel =
    snippets.length === 1 ? '1 fragment' : `${snippets.length} fragments`;

  const hasActiveFilter = Boolean(searchQuery.trim() || selectedLanguageFilter);

  const handleDragStart = (
    e: React.DragEvent<HTMLElement>,
    snippetId: string
  ) => {
    e.stopPropagation();
    setDraggingId(snippetId);
    e.dataTransfer.setData('text/x-codesave-snippet', snippetId);
    e.dataTransfer.setData('text/plain', snippetId);
    e.dataTransfer.effectAllowed = 'move';

    // Mostra una previsualització neta de la targeta sencera en arrossegar des de la nansa ⋮⋮
    const cardEl = e.currentTarget.closest('[data-snippet-card="true"]') as HTMLElement | null;
    if (cardEl && typeof e.dataTransfer.setDragImage === 'function') {
      try {
        e.dataTransfer.setDragImage(cardEl, 24, 24);
      } catch {
        // Ignora si el navegador no suporta setDragImage
      }
    }
  };

  const handleDragEnd = () => {
    setDraggingId(null);
  };

  return (
    <section
      aria-label="Llista de fragments de codi"
      className="flex flex-col h-full bg-[#0d1117] border-r border-[#30363d] w-full md:w-[310px] lg:w-[344px] shrink-0"
    >
      {/* Capçalera del panell central */}
      <div className="flex items-center justify-between gap-2 px-4 h-12 border-b border-[#21262d] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {viewMode === 'profile' && (
            <button
              type="button"
              onClick={onBackFromProfile}
              aria-label="Tornar a Projectes Públics"
              className="p-1 -ml-1 text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#21262d] rounded transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <h2 className="text-sm font-semibold text-[#e6edf3] truncate">
            {activeHeading}
          </h2>
          <span aria-hidden="true" className="text-[#7d8590] text-xs">
            ·
          </span>
          <span className="text-xs text-[#7d8590] font-mono tabular-nums whitespace-nowrap shrink-0">
            {countLabel}
          </span>
        </div>

        {canCreateSnippet && (
          <button
            type="button"
            onClick={onCreateSnippet}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#238636] hover:bg-[#2ea043] rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nou Codi</span>
          </button>
        )}
      </div>

      {/* Filtre compacte per llenguatge a Projectes Públics i Perfil */}
      {viewMode !== 'my-projects' && availableLanguages.length > 0 && (
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[#21262d] bg-[#161b22]/40 shrink-0">
          <select
            aria-label="Filtrar per llenguatge"
            value={selectedLanguageFilter}
            onChange={(e) => onSelectLanguageFilter(e.target.value)}
            className="flex-1 min-w-0 px-2.5 py-1 text-xs bg-[#0d1117] text-[#e6edf3] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff]"
          >
            <option value="">Tots els llenguatges</option>
            {availableLanguages.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
          {selectedLanguageFilter && (
            <button
              type="button"
              onClick={() => onSelectLanguageFilter('')}
              aria-label="Netejar filtre de llenguatge"
              className="p-1 text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#21262d] rounded transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Contingut */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#21262d]" role="list">
        {loading ? (
          <div className="p-4 space-y-3" aria-label="Carregant fragments">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="space-y-2 py-1 animate-pulse">
                <div className="h-4 w-3/4 rounded bg-[#161b22]" />
                <div className="h-3 w-full rounded bg-[#161b22]" />
                <div className="h-3 w-1/3 rounded bg-[#161b22]" />
              </div>
            ))}
          </div>
        ) : snippets.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center px-6 py-14 h-full">
            {hasActiveFilter ? (
              <>
                <SearchX className="w-8 h-8 text-[#7d8590] mb-3" />
                <p className="text-sm font-medium text-[#e6edf3]">
                  Sense resultats
                </p>
                <p className="text-xs text-[#8b949e] mt-1 leading-relaxed">
                  Cap fragment coincideix amb els filtres actuals.
                </p>
                <button
                  type="button"
                  onClick={onClearSearch}
                  className="mt-4 px-3 py-1.5 text-xs font-medium text-[#58a6ff] bg-[#161b22] hover:bg-[#21262d] border border-[#30363d] rounded-md transition-colors"
                >
                  Netejar filtres
                </button>
              </>
            ) : (
              <>
                <FileCode2 className="w-8 h-8 text-[#7d8590] mb-3" />
                <p className="text-sm font-medium text-[#e6edf3]">
                  {viewMode === 'my-projects'
                    ? 'Aquest espai encara és buit'
                    : viewMode === 'profile'
                      ? `${profileUsername || 'Aquest usuari'} no té codis públics aquí`
                      : 'Aquesta carpeta és buida'}
                </p>
                <p className="text-xs text-[#8b949e] mt-1 leading-relaxed">
                  {viewMode === 'my-projects'
                    ? 'Crea un codi nou privat o arrossega’n un d’una altra carpeta. Podràs publicar-lo quan vulguis.'
                    : canCreateSnippet && viewMode === 'explore'
                      ? 'Afegeix el primer fragment públic per compartir-lo amb tothom.'
                      : 'Prova de seleccionar una altra carpeta o tornar a Projectes Públics.'}
                </p>
                {canCreateSnippet && viewMode !== 'profile' && (
                  <button
                    type="button"
                    onClick={onCreateSnippet}
                    className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#238636] hover:bg-[#2ea043] rounded-md transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nou Codi</span>
                  </button>
                )}
              </>
            )}
          </div>
        ) : (
          snippets.map((snippet) => {
            const isSelected = snippet.id === selectedSnippetId;
            const folderName = snippet.folder_id
              ? foldersById[snippet.folder_id]?.name || 'Sense carpeta'
              : 'Sense carpeta';
            const isDraggable = viewMode === 'my-projects';
            const isDragging = draggingId === snippet.id;

            return (
              <div
                key={snippet.id}
                role="listitem"
                data-snippet-card="true"
                tabIndex={0}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => onSelectSnippet(snippet.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectSnippet(snippet.id);
                  }
                }}
                className={`px-4 py-3.5 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#58a6ff] ${
                  isDragging
                    ? 'opacity-45 bg-[#1f6feb]/10'
                    : isSelected
                      ? 'bg-[#161b22]'
                      : 'bg-transparent hover:bg-[#161b22]/55'
                }`}
              >
                <div className="flex items-start gap-2">
                  {isDraggable && (
                    <div
                      draggable
                      onDragStart={(e) => handleDragStart(e, snippet.id)}
                      onDragEnd={handleDragEnd}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                      title="Arrossega per moure aquest codi a una carpeta"
                      aria-label={`Arrossegar ${snippet.title} per moure’l de carpeta`}
                      className="p-1.5 -ml-1.5 -mt-0.5 rounded text-[#7d8590] hover:text-[#e6edf3] hover:bg-[#21262d] cursor-grab active:cursor-grabbing shrink-0 select-none transition-colors"
                    >
                      <GripVertical className="w-3.5 h-3.5 pointer-events-none" aria-hidden="true" />
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <h3
                      className={`text-sm font-medium leading-snug truncate ${
                        isSelected ? 'text-[#58a6ff]' : 'text-[#e6edf3]'
                      }`}
                    >
                      {snippet.title}
                    </h3>

                    {snippet.description && (
                      <p className="mt-1 text-xs text-[#8b949e] line-clamp-2 leading-relaxed">
                        {snippet.description}
                      </p>
                    )}

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs text-[#7d8590] min-w-0">
                        {viewMode === 'my-projects' ? (
                          <span className={snippet.is_public ? 'text-[#3fb950]' : 'text-[#8b949e]'}>
                            {snippet.is_public ? 'Públic' : 'Privat'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenAuthorProfile(snippet.author_username);
                            }}
                            className="inline-flex items-center gap-1 hover:text-[#58a6ff] transition-colors truncate"
                            title={`Veure perfil públic de ${snippet.author_username}`}
                          >
                            <UserIcon className="w-3 h-3 shrink-0" />
                            <span className="truncate">{snippet.author_username}</span>
                          </button>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="text-[#8b949e] shrink-0">{snippet.language}</span>
                        {snippet.extra_files && snippet.extra_files.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#58a6ff] font-mono whitespace-nowrap shrink-0">
                              {1 + snippet.extra_files.length} fitxers
                            </span>
                          </>
                        )}
                        {viewMode === 'my-projects' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{folderName}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                          {formatShortDate(snippet.created_at)}
                        </span>
                      </div>

                      {viewMode === 'my-projects' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleVisibility(snippet);
                          }}
                          title={
                            snippet.is_public
                              ? 'Fer aquest codi privat'
                              : 'Publicar aquest codi'
                          }
                          className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] ${
                            snippet.is_public
                              ? 'text-[#8b949e] hover:text-[#e6edf3] bg-[#0d1117] hover:bg-[#21262d] border-[#30363d]'
                              : 'text-[#58a6ff] hover:text-[#e6edf3] bg-[#0d1117] hover:bg-[#1f6feb]/25 border-[#30363d] hover:border-[#58a6ff]/50'
                          }`}
                        >
                          {snippet.is_public ? (
                            <>
                              <Lock className="w-3 h-3" />
                              <span>Fer privat</span>
                            </>
                          ) : (
                            <>
                              <Globe className="w-3 h-3" />
                              <span>Publicar</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
