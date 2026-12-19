import React from 'react';
import {
  Folder as FolderIcon,
  FolderOpen,
  FolderLock,
  Layers,
  Plus,
  Pencil,
  Trash2,
  Database,
  Users,
  DownloadCloud,
  X,
} from 'lucide-react';
import type { AppUser, Folder, StorageMode, ViewMode } from '../types/snippet';

interface SidebarProps {
  folders: Folder[];
  folderCounts: Record<string, number>;
  totalPublicCount: number;
  myProjectsCount: number;
  selectedFolderId: string | null;
  viewMode: ViewMode;
  currentUser: AppUser | null;
  isAdmin: boolean;
  storageMode: StorageMode;
  showSeedButton: boolean;
  seedingDefaults: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectPublicFolder: (folderId: string | null) => void;
  onSelectMyProjects: () => void;
  onCreateFolder: () => void;
  onEditFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onSeedDefaults: () => void;
  onOpenUsersPanel: () => void;
  onOpenSqlPanel: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  folders,
  folderCounts,
  totalPublicCount,
  myProjectsCount,
  selectedFolderId,
  viewMode,
  currentUser,
  isAdmin,
  showSeedButton,
  seedingDefaults,
  mobileOpen,
  onCloseMobile,
  onSelectPublicFolder,
  onSelectMyProjects,
  onCreateFolder,
  onEditFolder,
  onDeleteFolder,
  onSeedDefaults,
  onOpenUsersPanel,
  onOpenSqlPanel,
}) => {
  const handleSelectFolder = (id: string | null) => {
    onSelectPublicFolder(id);
    onCloseMobile();
  };

  const handleMyProjects = () => {
    onSelectMyProjects();
    onCloseMobile();
  };

  const content = (
    <div className="flex flex-col h-full bg-[#161b22] border-r border-[#30363d]">
      {/* Capçalera de carpetes */}
      <div className="flex items-center justify-between px-4 h-12 border-b border-[#21262d] shrink-0">
        <span className="text-xs font-semibold tracking-wide text-[#8b949e]">Biblioteca</span>
        <div className="flex items-center gap-1">
          {isAdmin && (
            <button
              type="button"
              onClick={onCreateFolder}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#58a6ff] hover:text-[#e6edf3] hover:bg-[#21262d] rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
              title="Nova carpeta"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Carpeta</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tancar menú de carpetes"
            className="lg:hidden p-1 text-[#8b949e] hover:text-[#e6edf3] rounded-md hover:bg-[#21262d] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Navegació */}
      <nav aria-label="Carpetes de llenguatges" className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
        {/* Secció privada de l'usuari autenticat */}
        {currentUser && (
          <>
            <button
              type="button"
              onClick={handleMyProjects}
              className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] ${
                viewMode === 'my-projects'
                  ? 'bg-[#21262d] text-[#e6edf3] font-medium'
                  : 'text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <FolderLock
                  className={`w-4 h-4 shrink-0 ${
                    viewMode === 'my-projects' ? 'text-[#58a6ff]' : 'text-[#7d8590]'
                  }`}
                />
                <span className="truncate">Els meus projectes</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-[#7d8590] pl-2 shrink-0">
                {myProjectsCount}
              </span>
            </button>
            <div className="my-2 border-t border-[#21262d]" />
          </>
        )}

        <p className="px-2.5 pt-1 pb-1 text-[11px] font-medium text-[#7d8590]">
          Carpetes públiques
        </p>

        <button
          type="button"
          onClick={() => handleSelectFolder(null)}
          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] ${
            viewMode === 'explore' && selectedFolderId === null
              ? 'bg-[#21262d] text-[#e6edf3] font-medium'
              : 'text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3]'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Layers
              className={`w-4 h-4 shrink-0 ${
                viewMode === 'explore' && selectedFolderId === null
                  ? 'text-[#58a6ff]'
                  : 'text-[#7d8590]'
              }`}
            />
            <span className="truncate">Tots els codis</span>
          </span>
          <span className="font-mono text-xs tabular-nums text-[#7d8590] pl-2 shrink-0">
            {totalPublicCount}
          </span>
        </button>

        {folders.length === 0 ? (
          <div className="px-3 py-6 text-center">
            <p className="text-xs text-[#7d8590]">Encara no hi ha carpetes.</p>
            {isAdmin && (
              <button
                type="button"
                onClick={onCreateFolder}
                className="mt-2.5 text-xs font-medium text-[#58a6ff] hover:underline"
              >
                + Nova Carpeta
              </button>
            )}
          </div>
        ) : (
          folders.map((folder) => {
            const isSelected = viewMode === 'explore' && selectedFolderId === folder.id;
            const count = folderCounts[folder.id] || 0;

            return (
              <div
                key={folder.id}
                className={`group flex items-center rounded-md transition-colors duration-150 ${
                  isSelected
                    ? 'bg-[#21262d] text-[#e6edf3]'
                    : 'text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectFolder(folder.id)}
                  title={`${folder.name} (${folder.extension})`}
                  className="flex-1 flex items-center justify-between gap-2 px-2.5 py-2 text-sm text-left min-w-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {isSelected ? (
                      <FolderOpen className="w-4 h-4 shrink-0 text-[#58a6ff]" />
                    ) : (
                      <FolderIcon className="w-4 h-4 shrink-0 text-[#7d8590] group-hover:text-[#8b949e]" />
                    )}
                    <span className={`truncate ${isSelected ? 'font-medium' : ''}`}>
                      {folder.name}
                    </span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums text-[#7d8590] shrink-0 ${
                      isAdmin ? 'group-hover:hidden' : ''
                    }`}
                  >
                    {count}
                  </span>
                </button>

                {isAdmin && (
                  <div className="hidden group-hover:flex group-focus-within:flex items-center pr-1.5 gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditFolder(folder);
                      }}
                      title={`Editar ${folder.name}`}
                      aria-label={`Editar carpeta ${folder.name}`}
                      className="p-1 text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#30363d] rounded transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteFolder(folder);
                      }}
                      title={`Eliminar ${folder.name}`}
                      aria-label={`Eliminar carpeta ${folder.name}`}
                      className="p-1 text-[#8b949e] hover:text-[#f85149] hover:bg-[#30363d] rounded transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>

      {/* Peu discret de la barra lateral amb eines Admin */}
      <div className="px-3 py-3 border-t border-[#21262d] space-y-2 shrink-0">
        {isAdmin && (
          <>
            {showSeedButton && (
              <button
                type="button"
                disabled={seedingDefaults}
                onClick={onSeedDefaults}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-white bg-[#238636] hover:bg-[#2ea043] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
              >
                <DownloadCloud className="w-3.5 h-3.5" />
                <span>{seedingDefaults ? 'Carregant...' : 'Carregar exemples'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenUsersPanel}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
            >
              <Users className="w-3.5 h-3.5 text-[#58a6ff]" />
              <span>Gestionar usuaris</span>
            </button>
            <button
              type="button"
              onClick={onOpenSqlPanel}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#8b949e] hover:text-[#e6edf3] bg-[#161b22] hover:bg-[#21262d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
            >
              <Database className="w-3.5 h-3.5 text-[#58a6ff]" />
              <span>SQL Supabase</span>
            </button>
          </>
        )}
        <div className="flex items-center justify-between px-1 text-xs text-[#7d8590]">
          <span>Base de dades</span>
          <span className="font-medium text-[#3fb950]">Supabase</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[256px] shrink-0 h-full">{content}</aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-[#010409]/70 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[272px] max-w-[85vw] h-full shadow-2xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
};
