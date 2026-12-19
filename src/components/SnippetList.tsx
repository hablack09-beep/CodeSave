import React from 'react';
import { Plus, SearchX, FileCode2, Globe, Lock } from 'lucide-react';
import type { Folder, Snippet, ViewMode } from '../types/snippet';
import { formatShortDate } from '../lib/formatters';

interface SnippetListProps {
  snippets: Snippet[];
  foldersById: Record<string, Folder>;
  activeHeading: string;
  viewMode: ViewMode;
  searchQuery: string;
  selectedSnippetId: string | null;
  canCreateSnippet: boolean;
  loading: boolean;
  hasFolders: boolean;
  onSelectSnippet: (snippetId: string) => void;
  onCreateSnippet: () => void;
  onToggleVisibility: (snippet: Snippet) => void;
  onClearSearch: () => void;
}

export const SnippetList: React.FC<SnippetListProps> = ({
  snippets,
  foldersById,
  activeHeading,
  viewMode,
  searchQuery,
  selectedSnippetId,
  canCreateSnippet,
  loading,
  hasFolders,
  onSelectSnippet,
  onCreateSnippet,
  onToggleVisibility,
  onClearSearch,
}) => {
  const countLabel =
    snippets.length === 1 ? '1 fragment' : `${snippets.length} fragments`;

  return (
    <section
      aria-label="Llista de fragments de codi"
      className="flex flex-col h-full bg-[#0d1117] border-r border-[#30363d] w-full md:w-[300px] lg:w-[328px] shrink-0"
    >
      {/* Capçalera del panell central */}
      <div className="flex items-center justify-between gap-2 px-4 h-12 border-b border-[#21262d] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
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
            disabled={!hasFolders}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#238636] hover:bg-[#2ea043] disabled:opacity-45 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nou Codi</span>
          </button>
        )}
      </div>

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
            {searchQuery.trim() ? (
              <>
                <SearchX className="w-8 h-8 text-[#7d8590] mb-3" />
                <p className="text-sm font-medium text-[#e6edf3]">
                  Sense resultats
                </p>
                <p className="text-xs text-[#8b949e] mt-1 leading-relaxed">
                  Cap fragment coincideix amb «{searchQuery.trim()}».
                </p>
                <button
                  type="button"
                  onClick={onClearSearch}
                  className="mt-4 px-3 py-1.5 text-xs font-medium text-[#58a6ff] bg-[#161b22] hover:bg-[#21262d] border border-[#30363d] rounded-md transition-colors"
                >
                  Netejar cerca
                </button>
              </>
            ) : (
              <>
                <FileCode2 className="w-8 h-8 text-[#7d8590] mb-3" />
                <p className="text-sm font-medium text-[#e6edf3]">
                  {viewMode === 'my-projects'
                    ? 'Encara no tens projectes guardats'
                    : 'Aquesta carpeta és buida'}
                </p>
                <p className="text-xs text-[#8b949e] mt-1 leading-relaxed">
                  {viewMode === 'my-projects'
                    ? 'Tots els codis nous es guarden privats aquí. Quan vulguis, podràs publicar-los amb un clic.'
                    : canCreateSnippet
                      ? 'Afegeix el primer fragment públic per compartir-lo amb tothom.'
                      : 'Encara no s’ha publicat cap fragment en aquesta carpeta.'}
                </p>
                {canCreateSnippet && hasFolders && (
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
            const folderName = foldersById[snippet.folder_id]?.name || 'Sense carpeta';

            return (
              <div
                key={snippet.id}
                role="listitem"
                className={`px-4 py-3.5 transition-colors duration-150 ${
                  isSelected
                    ? 'bg-[#161b22]'
                    : 'bg-transparent hover:bg-[#161b22]/55'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSnippet(snippet.id)}
                  className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] rounded"
                >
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
                </button>

                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs text-[#7d8590] min-w-0">
                    {viewMode === 'my-projects' ? (
                      <span className={snippet.is_public ? 'text-[#3fb950]' : 'text-[#8b949e]'}>
                        {snippet.is_public ? 'Públic' : 'Privat'}
                      </span>
                    ) : (
                      <span className="truncate">Creat per: {snippet.author_username}</span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{folderName}</span>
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
                          : 'Publicar aquest codi a la carpeta general'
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
            );
          })
        )}
      </div>
    </section>
  );
};
