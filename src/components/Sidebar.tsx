import React, { useMemo, useState } from 'react';
import {
  Folder as FolderIcon,
  FolderOpen,
  FolderLock,
  FolderPlus,
  Layers,
  Globe,
  Plus,
  Pencil,
  Trash2,
  Users,
  DownloadCloud,
  X,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Inbox,
  User as UserIcon,
} from 'lucide-react';
import type { AppUser, Folder, ViewMode } from '../types/snippet';
import { buildFolderTree, type FolderNode } from '../lib/folderTree';

export interface PublicAuthorSummary {
  username: string;
  count: number;
}

interface SidebarProps {
  // Arbre global (Projectes Públics)
  globalFolders: Folder[];
  globalFolderCounts: Record<string, number>;
  totalPublicCount: number;
  publicAuthors: PublicAuthorSummary[];
  // Arbre personal (Els meus projectes)
  myFolders: Folder[];
  myFolderCounts: Record<string, number>;
  myRootCount: number;
  myProjectsCount: number;
  // Arbre del perfil públic
  profileUsername: string | null;
  profileFolders: Folder[];
  profileFolderCounts: Record<string, number>;
  profilePublicCount: number;
  // Estat compartit
  selectedFolderId: string | null;
  viewMode: ViewMode;
  currentUser: AppUser | null;
  isAdmin: boolean;
  showSeedButton: boolean;
  seedingDefaults: boolean;
  mobileOpen: boolean;
  // Callbacks
  onCloseMobile: () => void;
  onSelectPublicFolder: (folderId: string | null) => void;
  onSelectMyProjects: (folderId?: string | null) => void;
  onSelectProfile: (username: string) => void;
  onSelectProfileFolder: (folderId: string | null) => void;
  onCreateFolder: (parentId: string | null, scope: 'personal' | 'global') => void;
  onEditFolder: (folder: Folder) => void;
  onDeleteFolder: (folder: Folder) => void;
  onMoveSnippetToFolder: (snippetId: string, targetFolderId: string | null) => void;
  onSeedDefaults: () => void;
  onOpenUsersPanel: () => void;
}

export const ROOT_FOLDER_FILTER = '__root__';

export const Sidebar: React.FC<SidebarProps> = ({
  globalFolders,
  globalFolderCounts,
  totalPublicCount,
  publicAuthors,
  myFolders,
  myFolderCounts,
  myRootCount,
  myProjectsCount,
  profileUsername,
  profileFolders,
  profileFolderCounts,
  profilePublicCount,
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
  onSelectProfile,
  onSelectProfileFolder,
  onCreateFolder,
  onEditFolder,
  onDeleteFolder,
  onMoveSnippetToFolder,
  onSeedDefaults,
  onOpenUsersPanel,
}) => {
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  const globalTree = useMemo(() => buildFolderTree(globalFolders), [globalFolders]);
  const myTree = useMemo(() => buildFolderTree(myFolders), [myFolders]);
  const profileTree = useMemo(() => buildFolderTree(profileFolders), [profileFolders]);

  const toggleCollapse = (folderId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  };

  const handleDragOver = (e: React.DragEvent, targetKey: string) => {
    if (viewMode !== 'my-projects') return;
    if (!e.dataTransfer.types.includes('text/x-codesave-snippet')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverTarget !== targetKey) {
      setDragOverTarget(targetKey);
    }
  };

  const handleDragLeave = (e: React.DragEvent, targetKey: string) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    if (dragOverTarget === targetKey) {
      setDragOverTarget(null);
    }
  };

  const handleDrop = (e: React.DragEvent, targetFolderId: string | null) => {
    if (viewMode !== 'my-projects') return;
    e.preventDefault();
    setDragOverTarget(null);
    const snippetId = e.dataTransfer.getData('text/x-codesave-snippet');
    if (snippetId) {
      onMoveSnippetToFolder(snippetId, targetFolderId);
    }
  };

  const renderTreeNodes = (
    nodes: FolderNode[],
    options: {
      counts: Record<string, number>;
      allowManage: boolean;
      allowDrop: boolean;
      scope: 'personal' | 'global';
      onSelect: (id: string) => void;
    }
  ) => {
    return nodes.map((node) => {
      const { folder, children, depth } = node;
      const hasChildren = children.length > 0;
      const isCollapsed = collapsedIds.has(folder.id);
      const isSelected = selectedFolderId === folder.id;
      const count = options.counts[folder.id] || 0;
      const isDropActive = options.allowDrop && dragOverTarget === folder.id;
      const paddingLeft = 8 + Math.min(depth, 6) * 14;

      return (
        <div key={folder.id}>
          <div
            onDragOver={options.allowDrop ? (e) => handleDragOver(e, folder.id) : undefined}
            onDragLeave={options.allowDrop ? (e) => handleDragLeave(e, folder.id) : undefined}
            onDrop={options.allowDrop ? (e) => handleDrop(e, folder.id) : undefined}
            style={{ paddingLeft: `${paddingLeft}px` }}
            className={`group flex items-center rounded-md pr-1 transition-colors duration-150 ${
              isDropActive
                ? 'bg-[#1f6feb]/20 outline-1 outline-dashed outline-[#58a6ff] text-[#e6edf3]'
                : isSelected
                  ? 'bg-[#21262d] text-[#e6edf3]'
                  : 'text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3]'
            }`}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapse(folder.id);
                }}
                aria-label={isCollapsed ? `Desplegar ${folder.name}` : `Plegar ${folder.name}`}
                className="p-0.5 mr-0.5 text-[#7d8590] hover:text-[#e6edf3] rounded shrink-0"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            ) : (
              <span className="w-[18px] shrink-0" aria-hidden="true" />
            )}

            <button
              type="button"
              onClick={() => {
                options.onSelect(folder.id);
                onCloseMobile();
              }}
              title={
                options.allowDrop
                  ? `${folder.name} — Arrossega aquí un codi per moure’l`
                  : folder.name
              }
              className="flex-1 flex items-center justify-between gap-1.5 py-1.5 pr-1 text-sm text-left min-w-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
            >
              <span className="flex items-center gap-2 min-w-0">
                {isSelected || isDropActive ? (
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
                  options.allowManage ? 'group-hover:hidden' : ''
                }`}
              >
                {count}
              </span>
            </button>

            {options.allowManage && (
              <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCollapsedIds((prev) => {
                      if (!prev.has(folder.id)) return prev;
                      const next = new Set(prev);
                      next.delete(folder.id);
                      return next;
                    });
                    onCreateFolder(folder.id, options.scope);
                  }}
                  title={`Nova subcarpeta dins de ${folder.name}`}
                  aria-label={`Crear subcarpeta dins de ${folder.name}`}
                  className="p-1 text-[#8b949e] hover:text-[#58a6ff] hover:bg-[#30363d] rounded transition-colors"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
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

          {hasChildren && !isCollapsed && (
            <div className="space-y-0.5 mt-0.5">
              {renderTreeNodes(children, options)}
            </div>
          )}
        </div>
      );
    });
  };

  const content = (
    <div className="flex flex-col h-full bg-[#161b22] border-r border-[#30363d]">
      {/* Capçalera */}
      <div className="flex items-center justify-between px-4 h-12 border-b border-[#21262d] shrink-0">
        <span className="text-xs font-semibold tracking-wide text-[#8b949e]">
          {viewMode === 'my-projects'
            ? 'Espai personal'
            : viewMode === 'profile'
              ? 'Perfil públic'
              : 'Biblioteca'}
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Tancar menú de carpetes"
          className="lg:hidden p-1 text-[#8b949e] hover:text-[#e6edf3] rounded-md hover:bg-[#21262d] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Selector principal d'espais */}
      <div className="px-2 pt-2 pb-2 border-b border-[#21262d] space-y-0.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectPublicFolder(null);
            onCloseMobile();
          }}
          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] ${
            viewMode === 'explore'
              ? 'bg-[#21262d] text-[#e6edf3] font-medium'
              : 'text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3]'
          }`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Globe
              className={`w-4 h-4 shrink-0 ${
                viewMode === 'explore' ? 'text-[#58a6ff]' : 'text-[#7d8590]'
              }`}
            />
            <span className="truncate">Projectes Públics</span>
          </span>
          <span className="font-mono text-xs tabular-nums text-[#7d8590] pl-2 shrink-0">
            {totalPublicCount}
          </span>
        </button>

        {currentUser && (
          <button
            type="button"
            onClick={() => {
              onSelectMyProjects(null);
              onCloseMobile();
            }}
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
        )}
      </div>

      {/* Contingut contextual segons vista */}
      <nav aria-label="Carpetes i navegació" className="flex-1 overflow-y-auto px-2 py-2.5 space-y-1">
        {viewMode === 'my-projects' && currentUser ? (
          <>
            <div className="flex items-center justify-between px-2 pb-1">
              <span className="text-[11px] font-medium text-[#7d8590]">Les meves carpetes</span>
              <button
                type="button"
                onClick={() => onCreateFolder(null, 'personal')}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-[#58a6ff] hover:text-[#e6edf3] hover:bg-[#21262d] rounded transition-colors whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                <span>Nova</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onSelectMyProjects(null);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                selectedFolderId === null
                  ? 'bg-[#21262d] text-[#e6edf3] font-medium'
                  : 'text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Layers
                  className={`w-4 h-4 shrink-0 ${
                    selectedFolderId === null ? 'text-[#58a6ff]' : 'text-[#7d8590]'
                  }`}
                />
                <span className="truncate">Tots els meus codis</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-[#7d8590]">
                {myProjectsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onSelectMyProjects(ROOT_FOLDER_FILTER);
                onCloseMobile();
              }}
              onDragOver={(e) => handleDragOver(e, ROOT_FOLDER_FILTER)}
              onDragLeave={(e) => handleDragLeave(e, ROOT_FOLDER_FILTER)}
              onDrop={(e) => handleDrop(e, null)}
              title="Sense carpeta — Arrossega aquí un codi per treure’l de la seva carpeta"
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                dragOverTarget === ROOT_FOLDER_FILTER
                  ? 'bg-[#1f6feb]/20 outline-1 outline-dashed outline-[#58a6ff] text-[#e6edf3]'
                  : selectedFolderId === ROOT_FOLDER_FILTER
                    ? 'bg-[#21262d] text-[#e6edf3] font-medium'
                    : 'text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Inbox
                  className={`w-4 h-4 shrink-0 ${
                    selectedFolderId === ROOT_FOLDER_FILTER || dragOverTarget === ROOT_FOLDER_FILTER
                      ? 'text-[#58a6ff]'
                      : 'text-[#7d8590]'
                  }`}
                />
                <span className="truncate">Sense carpeta</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-[#7d8590]">
                {myRootCount}
              </span>
            </button>

            <div className="pt-1 space-y-0.5">
              {myTree.length === 0 ? (
                <div className="px-3 py-5 text-center border border-dashed border-[#30363d] rounded-md mt-2">
                  <p className="text-xs text-[#8b949e] leading-relaxed">
                    El teu espai comença buit. Crea les teves carpetes i subcarpetes.
                  </p>
                  <button
                    type="button"
                    onClick={() => onCreateFolder(null, 'personal')}
                    className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-[#58a6ff] hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Crear primera carpeta</span>
                  </button>
                </div>
              ) : (
                <>
                  {renderTreeNodes(myTree, {
                    counts: myFolderCounts,
                    allowManage: true,
                    allowDrop: true,
                    scope: 'personal',
                    onSelect: (id) => onSelectMyProjects(id),
                  })}
                  <p className="px-2 pt-3 text-[11px] text-[#7d8590] leading-relaxed">
                    Arrossega qualsevol codi de la llista sobre una carpeta o subcarpeta per moure’l.
                  </p>
                </>
              )}
            </div>
          </>
        ) : viewMode === 'profile' && profileUsername ? (
          <>
            <button
              type="button"
              onClick={() => {
                onSelectPublicFolder(null);
                onCloseMobile();
              }}
              className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#58a6ff] hover:text-[#e6edf3] hover:bg-[#21262d] rounded-md transition-colors mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Tornar a Projectes Públics</span>
            </button>

            <div className="px-2.5 py-2 rounded-md bg-[#0d1117] border border-[#30363d] mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <UserIcon className="w-4 h-4 text-[#58a6ff] shrink-0" />
                <span className="text-sm font-semibold text-[#e6edf3] truncate">
                  {profileUsername}
                </span>
              </div>
              <p className="text-[11px] text-[#7d8590] mt-0.5 font-mono tabular-nums">
                {profilePublicCount} {profilePublicCount === 1 ? 'codi públic' : 'codis públics'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                onSelectProfileFolder(null);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                selectedFolderId === null
                  ? 'bg-[#21262d] text-[#e6edf3] font-medium'
                  : 'text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Layers
                  className={`w-4 h-4 shrink-0 ${
                    selectedFolderId === null ? 'text-[#58a6ff]' : 'text-[#7d8590]'
                  }`}
                />
                <span className="truncate">Tots els seus codis</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-[#7d8590]">
                {profilePublicCount}
              </span>
            </button>

            {profileTree.length > 0 && (
              <>
                <p className="px-2.5 pt-2.5 pb-1 text-[11px] font-medium text-[#7d8590]">
                  Carpetes públiques de {profileUsername}
                </p>
                <div className="space-y-0.5">
                  {renderTreeNodes(profileTree, {
                    counts: profileFolderCounts,
                    allowManage: false,
                    allowDrop: false,
                    scope: 'personal',
                    onSelect: (id) => onSelectProfileFolder(id),
                  })}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between px-2 pb-1">
              <span className="text-[11px] font-medium text-[#7d8590]">Carpetes generals</span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onCreateFolder(null, 'global')}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium text-[#58a6ff] hover:text-[#e6edf3] hover:bg-[#21262d] rounded transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  <span>Nova</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onSelectPublicFolder(null);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                selectedFolderId === null
                  ? 'bg-[#21262d] text-[#e6edf3] font-medium'
                  : 'text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Layers
                  className={`w-4 h-4 shrink-0 ${
                    selectedFolderId === null ? 'text-[#58a6ff]' : 'text-[#7d8590]'
                  }`}
                />
                <span className="truncate">Tots els codis</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-[#7d8590]">
                {totalPublicCount}
              </span>
            </button>

            {globalTree.length > 0 && (
              <div className="space-y-0.5 pt-0.5">
                {renderTreeNodes(globalTree, {
                  counts: globalFolderCounts,
                  allowManage: isAdmin,
                  allowDrop: false,
                  scope: 'global',
                  onSelect: (id) => onSelectPublicFolder(id),
                })}
              </div>
            )}

            {publicAuthors.length > 0 && (
              <div className="pt-3 mt-3 border-t border-[#21262d]">
                <p className="px-2.5 pb-1.5 text-[11px] font-medium text-[#7d8590]">
                  Autors amb codis públics
                </p>
                <div className="space-y-0.5">
                  {publicAuthors.map((author) => (
                    <button
                      key={author.username}
                      type="button"
                      onClick={() => {
                        onSelectProfile(author.username);
                        onCloseMobile();
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-sm text-[#8b949e] hover:bg-[#21262d]/60 hover:text-[#e6edf3] transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <UserIcon className="w-3.5 h-3.5 shrink-0 text-[#7d8590]" />
                        <span className="truncate">{author.username}</span>
                      </span>
                      <span className="font-mono text-xs tabular-nums text-[#7d8590] pl-2 shrink-0">
                        {author.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </nav>

      {/* Peu discret amb eines Admin (sense botó d'SQL) */}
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
      <aside className="hidden lg:block w-[268px] shrink-0 h-full">{content}</aside>

      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-[#010409]/70 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[280px] max-w-[85vw] h-full shadow-2xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
};
