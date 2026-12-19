import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Lock,
  Unlock,
  Menu,
  X,
  AlertCircle,
  User,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import type { AppUser, Folder, Snippet, StorageMode, ViewMode } from './types/snippet';
import {
  loadLibrary,
  seedDefaultDataToSupabase,
  createFolder,
  updateFolder,
  deleteFolder,
  createSnippet,
  updateSnippet,
  deleteSnippet,
  deleteUserAccount,
} from './lib/storage';
import { Sidebar } from './components/Sidebar';
import { SnippetList } from './components/SnippetList';
import { CodeViewer } from './components/CodeViewer';
import {
  AdminLoginModal,
  FolderModal,
  SnippetModal,
  DeleteConfirmModal,
  SqlSetupModal,
} from './components/Modals';
import {
  AuthModal,
  SupportContactModal,
  AdminUsersModal,
} from './components/AuthModals';
import { Toast, type ToastMessage } from './components/Toast';

const ADMIN_SESSION_KEY = 'codeteca_admin_session';
const USER_SESSION_KEY = 'codeteca_user_session';

type DeleteTarget =
  | { type: 'folder'; folder: Folder }
  | { type: 'snippet'; snippet: Snippet }
  | { type: 'user'; user: AppUser; snippetCount: number }
  | null;

export default function App() {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [storageMode] = useState<StorageMode>('supabase');
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [seedingDefaults, setSeedingDefaults] = useState(false);
  const [loading, setLoading] = useState(true);

  const [viewMode, setViewMode] = useState<ViewMode>('explore');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selectedSnippetId, setSelectedSnippetId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileViewingCode, setMobileViewingCode] = useState(false);

  const [currentUser, setCurrentUser] = useState<AppUser | null>(() => {
    try {
      const raw = sessionStorage.getItem(USER_SESSION_KEY);
      return raw ? (JSON.parse(raw) as AppUser) : null;
    } catch {
      return null;
    }
  });

  const [isAdmin, setIsAdmin] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Modals
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [showAdminUsersModal, setShowAdminUsersModal] = useState(false);
  const [usersRefreshToken, setUsersRefreshToken] = useState(0);
  const [folderModalState, setFolderModalState] = useState<{ open: boolean; folder: Folder | null }>({
    open: false,
    folder: null,
  });
  const [snippetModalState, setSnippetModalState] = useState<{ open: boolean; snippet: Snippet | null }>({
    open: false,
    snippet: null,
  });
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [showSqlPanel, setShowSqlPanel] = useState(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const notify = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  // Carrega directa des de Supabase (sense fallback a localStorage)
  const fetchLibrary = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await loadLibrary();
      setFolders(data.folders);
      setSnippets(data.snippets);
      setWarningMessage(data.warning || null);

      setSelectedSnippetId((currentId) => {
        if (currentId && data.snippets.some((s) => s.id === currentId)) {
          return currentId;
        }
        const firstPublic = data.snippets.find((s) => s.is_public);
        return firstPublic ? firstPublic.id : null;
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Error desconegut connectant amb Supabase.';
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLibrary();
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [fetchLibrary]);

  const handleSeedDefaults = async () => {
    setSeedingDefaults(true);
    try {
      const result = await seedDefaultDataToSupabase();
      setFolders(result.folders);
      setSnippets(result.snippets);
      const firstPublic = result.snippets.find((s) => s.is_public);
      if (firstPublic && !selectedSnippetId) {
        setSelectedSnippetId(firstPublic.id);
      }
      if (result.createdFoldersCount === 0 && result.createdSnippetsCount === 0) {
        notify('Els exemples inicials ja estan carregats a Supabase.');
      } else {
        notify(
          `Carregats ${result.createdFoldersCount} carpetes i ${result.createdSnippetsCount} exemples a Supabase.`
        );
      }
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'No s’han pogut carregar els exemples a Supabase.',
        'error'
      );
    } finally {
      setSeedingDefaults(false);
    }
  };

  // Drecera de teclat Ctrl+K / Cmd+K per enfocar el buscador
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const foldersById = useMemo(() => {
    const map: Record<string, Folder> = {};
    for (const f of folders) {
      map[f.id] = f;
    }
    return map;
  }, [folders]);

  const publicSnippets = useMemo(
    () => snippets.filter((s) => s.is_public),
    [snippets]
  );

  const myProjectSnippets = useMemo(
    () => (currentUser ? snippets.filter((s) => s.user_id === currentUser.id) : []),
    [snippets, currentUser]
  );

  const publicFolderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of publicSnippets) {
      counts[s.folder_id] = (counts[s.folder_id] || 0) + 1;
    }
    return counts;
  }, [publicSnippets]);

  const allFolderSnippetCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const s of snippets) {
      counts[s.folder_id] = (counts[s.folder_id] || 0) + 1;
    }
    return counts;
  }, [snippets]);

  const filteredSnippets = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const baseList = viewMode === 'my-projects' ? myProjectSnippets : publicSnippets;

    return baseList.filter((snippet) => {
      if (viewMode === 'explore' && selectedFolderId && snippet.folder_id !== selectedFolderId) {
        return false;
      }
      if (!query) return true;
      const folderName = (foldersById[snippet.folder_id]?.name || '').toLowerCase();
      return (
        snippet.title.toLowerCase().includes(query) ||
        (snippet.description || '').toLowerCase().includes(query) ||
        folderName.includes(query) ||
        snippet.author_username.toLowerCase().includes(query)
      );
    });
  }, [viewMode, myProjectSnippets, publicSnippets, selectedFolderId, searchQuery, foldersById]);

  const activeSnippet = useMemo(() => {
    if (!selectedSnippetId) return null;
    return filteredSnippets.find((s) => s.id === selectedSnippetId) || null;
  }, [filteredSnippets, selectedSnippetId]);

  useEffect(() => {
    if (loading) return;
    if (filteredSnippets.length === 0) return;
    const stillVisible = filteredSnippets.some((s) => s.id === selectedSnippetId);
    if (!stillVisible) {
      setSelectedSnippetId(filteredSnippets[0].id);
    }
  }, [filteredSnippets, selectedSnippetId, loading]);

  const activeHeading =
    viewMode === 'my-projects'
      ? 'Els meus projectes'
      : selectedFolderId
        ? foldersById[selectedFolderId]?.name || 'Carpeta'
        : 'Tots els codis';

  const displayedSnippet = activeSnippet || filteredSnippets[0] || null;

  // Permisos estrictes d'edició i eliminació
  const canEditSnippet = (snippet: Snippet | null): boolean => {
    if (!snippet) return false;
    if (currentUser && snippet.user_id === currentUser.id) return true;
    if (isAdmin && snippet.user_id === null) return true;
    return false;
  };

  const canDeleteSnippet = (snippet: Snippet | null): boolean => {
    if (!snippet) return false;
    if (currentUser && snippet.user_id === currentUser.id) return true;
    if (isAdmin && (snippet.is_public || snippet.user_id === null)) return true;
    return false;
  };

  const canToggleSnippetVisibility = (snippet: Snippet | null): boolean => {
    if (!snippet) return false;
    return Boolean(currentUser && snippet.user_id === currentUser.id);
  };

  const canCreateSnippet = Boolean(currentUser || isAdmin);

  // Navegació
  const handleSelectPublicFolder = (folderId: string | null) => {
    setViewMode('explore');
    setSelectedFolderId(folderId);
    setMobileViewingCode(false);
  };

  const handleSelectMyProjects = () => {
    if (!currentUser) return;
    setViewMode('my-projects');
    setMobileViewingCode(false);
  };

  const handleSelectSnippet = (snippetId: string) => {
    setSelectedSnippetId(snippetId);
    setMobileViewingCode(true);
  };

  // Sessió d'usuari
  const handleAuthenticated = (user: AppUser, isNewAccount: boolean) => {
    try {
      sessionStorage.setItem(USER_SESSION_KEY, JSON.stringify(user));
    } catch {
      // Ignora si sessionStorage no està disponible
    }
    setCurrentUser(user);
    setViewMode('my-projects');
    setMobileViewingCode(false);
    setUsersRefreshToken((t) => t + 1);
    notify(
      isNewAccount
        ? `Compte creat. Benvingut, ${user.username}!`
        : `Sessió iniciada com a ${user.username}.`
    );
  };

  const handleUserLogout = () => {
    try {
      sessionStorage.removeItem(USER_SESSION_KEY);
    } catch {
      // Ignora si sessionStorage no està disponible
    }
    setCurrentUser(null);
    if (viewMode === 'my-projects') {
      setViewMode('explore');
    }
    setMobileViewingCode(false);
    notify('Has tancat la sessió d’usuari.');
  };

  // Sessió Admin
  const handleAdminLoginSuccess = () => {
    try {
      sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
    } catch {
      // Ignora
    }
    setIsAdmin(true);
    setShowAdminLogin(false);
    notify('Mode Admin activat.');
  };

  const handleAdminLogout = () => {
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Ignora
    }
    setIsAdmin(false);
    setFolderModalState({ open: false, folder: null });
    setShowAdminUsersModal(false);
    setShowSqlPanel(false);
    setDeleteTarget(null);
    notify('Has sortit del Mode Admin.');
  };

  // CRUD Carpetes (només Admin)
  const handleSaveFolder = async (name: string, extension: string) => {
    if (folderModalState.folder) {
      const updated = await updateFolder(
        folderModalState.folder.id,
        name,
        extension,
        storageMode
      );
      setFolders((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      notify(`Carpeta «${updated.name}» (${updated.extension}) actualitzada.`);
    } else {
      const created = await createFolder(name, extension, storageMode);
      setFolders((prev) => [...prev, created]);
      setViewMode('explore');
      setSelectedFolderId(created.id);
      notify(`Carpeta «${created.name}» (${created.extension}) creada.`);
    }
  };

  // CRUD Snippets
  const handleSaveSnippet = async (data: {
    title: string;
    folder_id: string;
    description: string;
    code: string;
    is_public: boolean;
  }) => {
    if (snippetModalState.snippet) {
      if (!canEditSnippet(snippetModalState.snippet)) {
        throw new Error('Només l’autor pot modificar aquest fragment.');
      }
      const updated = await updateSnippet(snippetModalState.snippet.id, data, storageMode);
      setSnippets((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setSelectedSnippetId(updated.id);
      notify('Fragment actualitzat correctament.');
    } else {
      const author = currentUser ? currentUser.username : 'CodeSave';
      const userId = currentUser ? currentUser.id : null;
      const isPublicOnCreate = currentUser ? false : true;
      const created = await createSnippet(
        {
          ...data,
          is_public: isPublicOnCreate,
          author_username: author,
          user_id: userId,
        },
        storageMode
      );
      setSnippets((prev) => [created, ...prev]);

      if (!created.is_public && currentUser) {
        setViewMode('my-projects');
      } else {
        setViewMode('explore');
        setSelectedFolderId(created.folder_id);
      }
      setSelectedSnippetId(created.id);
      setMobileViewingCode(true);
      notify(
        created.is_public
          ? 'Fragment publicat a la carpeta general.'
          : 'Fragment guardat com a privat a Els meus projectes.'
      );
    }
  };

  // Canvi ràpid de visibilitat (Privat <-> Públic) des de la llista o el visor
  const handleToggleSnippetVisibility = async (snippet: Snippet) => {
    if (!canToggleSnippetVisibility(snippet)) {
      notify('Només l’autor pot canviar la visibilitat d’aquest fragment.', 'error');
      return;
    }

    const nextIsPublic = !snippet.is_public;
    try {
      const updated = await updateSnippet(
        snippet.id,
        {
          title: snippet.title,
          description: snippet.description || '',
          code: snippet.code,
          folder_id: snippet.folder_id,
          is_public: nextIsPublic,
        },
        storageMode
      );
      setSnippets((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      const folderName = foldersById[updated.folder_id]?.name || 'general';
      notify(
        updated.is_public
          ? `Publicat a la carpeta ${folderName}.`
          : 'Passat a Privat dins d’Els meus projectes.'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'No s’ha pogut canviar la visibilitat.',
        'error'
      );
    }
  };

  // Eliminació (carpeta, snippet o compte d'usuari)
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    try {
      if (deleteTarget.type === 'folder') {
        const targetId = deleteTarget.folder.id;
        await deleteFolder(targetId, storageMode);
        setFolders((prev) => prev.filter((f) => f.id !== targetId));
        setSnippets((prev) => prev.filter((s) => s.folder_id !== targetId));
        if (selectedFolderId === targetId) {
          setSelectedFolderId(null);
        }
        notify(`Carpeta «${deleteTarget.folder.name}» eliminada.`);
      } else if (deleteTarget.type === 'snippet') {
        const targetId = deleteTarget.snippet.id;
        await deleteSnippet(targetId, storageMode);
        setSnippets((prev) => {
          const remaining = prev.filter((s) => s.id !== targetId);
          if (selectedSnippetId === targetId) {
            setSelectedSnippetId(null);
            setMobileViewingCode(false);
          }
          return remaining;
        });
        notify('Fragment eliminat.');
      } else if (deleteTarget.type === 'user') {
        const targetUser = deleteTarget.user;
        await deleteUserAccount(targetUser.id, storageMode);
        setSnippets((prev) => prev.filter((s) => s.user_id !== targetUser.id));
        if (currentUser?.id === targetUser.id) {
          sessionStorage.removeItem(USER_SESSION_KEY);
          setCurrentUser(null);
          setViewMode('explore');
        }
        setUsersRefreshToken((t) => t + 1);
        notify(`Compte «${targetUser.username}» i els seus codis eliminats.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error en eliminar.', 'error');
    }
  };

  const handleSupportSent = (channel: 'emailjs' | 'local') => {
    if (channel === 'emailjs') {
      notify('Missatge enviat correctament a hablackplus@gmail.com.');
    } else {
      notify('Missatge desat localment per a revisió al panell Admin.');
    }
  };

  return (
    <div className="flex flex-col h-screen bg-[#0d1117] text-[#e6edf3] overflow-hidden">
      {/* Barra superior neta en 3 zones */}
      <header className="flex items-center justify-between gap-3 sm:gap-6 px-4 h-14 bg-[#161b22] border-b border-[#30363d] shrink-0">
        {/* Zona 1: Marca d'una sola línia */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Obrir carpetes"
            className="lg:hidden p-1.5 text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#21262d] rounded-md transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <a
            href="#inici"
            onClick={(e) => {
              e.preventDefault();
              setViewMode('explore');
              setSelectedFolderId(null);
              setSearchQuery('');
              setMobileViewingCode(false);
            }}
            className="text-lg font-bold tracking-tight text-[#e6edf3] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] rounded"
          >
            CodeSave
          </a>
        </div>

        {/* Zona 2: Barra de cerca en temps real */}
        <div className="flex-1 max-w-md min-w-0">
          <div className="relative">
            <Search
              className="w-4 h-4 text-[#7d8590] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca per nom, autor o llenguatge..."
              aria-label="Cercar fragments de codi per nom, autor o llenguatge"
              className="w-full pl-9 pr-14 py-1.5 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff] transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Netejar cerca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[#7d8590] hover:text-[#e6edf3] rounded"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <kbd className="hidden md:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-[10px] font-mono text-[#7d8590] border border-[#30363d] rounded pointer-events-none">
                Ctrl K
              </kbd>
            )}
          </div>
        </div>

        {/* Zona 3: Accés d'usuari i botó discret Mode Admin */}
        <div className="flex items-center gap-2 shrink-0">
          {currentUser ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleSelectMyProjects}
                title="Obrir Els meus projectes"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap shrink-0 max-w-[140px]"
              >
                <User className="w-3.5 h-3.5 text-[#58a6ff] shrink-0" />
                <span className="truncate">{currentUser.username}</span>
              </button>
              <button
                type="button"
                onClick={handleUserLogout}
                title="Tancar sessió"
                aria-label="Tancar sessió d’usuari"
                className="inline-flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-medium text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#21262d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Sortir</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#1f6feb] hover:bg-[#388bfd] rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
            >
              <User className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Iniciar sessió</span>
              <span className="sm:hidden">Entrar</span>
            </button>
          )}

          {isAdmin ? (
            <button
              type="button"
              onClick={handleAdminLogout}
              title="Sortir del Mode Admin"
              aria-label="Sortir del Mode Admin"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#58a6ff] bg-[#21262d] hover:bg-[#30363d] border border-[#58a6ff]/40 rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Sortir Admin</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAdminLogin(true)}
              title="Mode Admin"
              aria-label="Activar Mode Admin"
              className="inline-flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-medium text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#21262d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Admin</span>
            </button>
          )}
        </div>
      </header>

      {/* Avís discret només si falla la connexió a Supabase */}
      {warningMessage && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-2 bg-[#2b2111] border-b border-[#d29922]/40 text-xs text-[#e3b341] shrink-0"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{warningMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setWarningMessage(null)}
            aria-label="Tancar avís"
            className="text-[#e3b341] hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Espai de treball principal de 3 panells o pantalla d'error de connexió */}
      {loadError ? (
        <main className="flex-1 flex flex-col items-center justify-center bg-[#0d1117] px-6 text-center">
          <div className="max-w-md w-full p-6 rounded-xl bg-[#161b22] border border-[#30363d] space-y-4">
            <AlertCircle className="w-9 h-9 text-[#f85149] mx-auto" />
            <div>
              <h1 className="text-base font-semibold text-[#e6edf3]">
                No s’ha pogut connectar amb Supabase
              </h1>
              <p className="text-xs text-[#8b949e] mt-1.5 leading-relaxed break-words">
                {loadError}
              </p>
            </div>
            <p className="text-xs text-[#7d8590] leading-relaxed">
              No s’ha desat cap dada en local. Comprova la connexió, que les taules{' '}
              <code className="font-mono text-[#e6edf3]">users</code>,{' '}
              <code className="font-mono text-[#e6edf3]">folders</code> i{' '}
              <code className="font-mono text-[#e6edf3]">snippets</code> existeixin i les polítiques RLS.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void fetchLibrary()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1f6feb] hover:bg-[#388bfd] disabled:opacity-50 rounded-md transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? 'Connectant...' : 'Reintentar'}</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowSqlPanel(true)}
                  className="px-4 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors"
                >
                  Veure SQL
                </button>
              )}
            </div>
          </div>
        </main>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <Sidebar
            folders={folders}
            folderCounts={publicFolderCounts}
            totalPublicCount={publicSnippets.length}
            myProjectsCount={myProjectSnippets.length}
            selectedFolderId={selectedFolderId}
            viewMode={viewMode}
            currentUser={currentUser}
            isAdmin={isAdmin}
            storageMode={storageMode}
            showSeedButton={folders.length === 0 || snippets.length === 0}
            seedingDefaults={seedingDefaults}
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
            onSelectPublicFolder={handleSelectPublicFolder}
            onSelectMyProjects={handleSelectMyProjects}
            onCreateFolder={() => setFolderModalState({ open: true, folder: null })}
            onEditFolder={(folder) => setFolderModalState({ open: true, folder })}
            onDeleteFolder={(folder) => setDeleteTarget({ type: 'folder', folder })}
            onSeedDefaults={() => void handleSeedDefaults()}
            onOpenUsersPanel={() => setShowAdminUsersModal(true)}
            onOpenSqlPanel={() => setShowSqlPanel(true)}
          />

          <div
            className={`${
              mobileViewingCode ? 'hidden md:flex' : 'flex'
            } w-full md:w-auto h-full shrink-0`}
          >
            <SnippetList
              snippets={filteredSnippets}
              foldersById={foldersById}
              activeHeading={activeHeading}
              viewMode={viewMode}
              searchQuery={searchQuery}
              selectedSnippetId={displayedSnippet?.id || null}
              canCreateSnippet={canCreateSnippet}
              loading={loading}
              hasFolders={folders.length > 0}
              onSelectSnippet={handleSelectSnippet}
              onCreateSnippet={() => setSnippetModalState({ open: true, snippet: null })}
              onToggleVisibility={handleToggleSnippetVisibility}
              onClearSearch={() => setSearchQuery('')}
            />
          </div>

          <div
            className={`${
              mobileViewingCode ? 'flex' : 'hidden md:flex'
            } flex-1 min-w-0 h-full`}
          >
            <CodeViewer
              snippet={displayedSnippet}
              folder={displayedSnippet ? foldersById[displayedSnippet.folder_id] || null : null}
              canEdit={canEditSnippet(displayedSnippet)}
              canDelete={canDeleteSnippet(displayedSnippet)}
              canToggleVisibility={canToggleSnippetVisibility(displayedSnippet)}
              canCreateSnippet={canCreateSnippet}
              hasFolders={folders.length > 0}
              onBackMobile={() => setMobileViewingCode(false)}
              onEdit={(snippet) => setSnippetModalState({ open: true, snippet })}
              onDelete={(snippet) => setDeleteTarget({ type: 'snippet', snippet })}
              onToggleVisibility={handleToggleSnippetVisibility}
              onCreateSnippet={() => setSnippetModalState({ open: true, snippet: null })}
              onNotify={notify}
            />
          </div>
        </div>
      )}

      {/* Modals */}
      {showAuthModal && (
        <AuthModal
          storageMode={storageMode}
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={handleAuthenticated}
          onOpenSupport={() => {
            setShowAuthModal(false);
            setShowSupportModal(true);
          }}
        />
      )}

      {showSupportModal && (
        <SupportContactModal
          onClose={() => setShowSupportModal(false)}
          onSent={handleSupportSent}
        />
      )}

      {showAdminLogin && (
        <AdminLoginModal
          onClose={() => setShowAdminLogin(false)}
          onSuccess={handleAdminLoginSuccess}
        />
      )}

      {showAdminUsersModal && (
        <AdminUsersModal
          storageMode={storageMode}
          snippets={snippets}
          refreshToken={usersRefreshToken}
          onClose={() => setShowAdminUsersModal(false)}
          onRequestDeleteUser={(user, snippetCount) =>
            setDeleteTarget({ type: 'user', user, snippetCount })
          }
          onNotify={notify}
        />
      )}

      {folderModalState.open && (
        <FolderModal
          folder={folderModalState.folder}
          existingNames={folders.map((f) => f.name)}
          onClose={() => setFolderModalState({ open: false, folder: null })}
          onSave={handleSaveFolder}
        />
      )}

      {snippetModalState.open && (
        <SnippetModal
          snippet={snippetModalState.snippet}
          folders={folders}
          defaultFolderId={viewMode === 'explore' ? selectedFolderId : null}
          forcePublic={!currentUser && isAdmin}
          onClose={() => setSnippetModalState({ open: false, snippet: null })}
          onSave={handleSaveSnippet}
        />
      )}

      {deleteTarget && (
        <DeleteConfirmModal
          itemType={deleteTarget.type}
          itemName={
            deleteTarget.type === 'folder'
              ? deleteTarget.folder.name
              : deleteTarget.type === 'snippet'
                ? deleteTarget.snippet.title
                : deleteTarget.user.username
          }
          affectedSnippetsCount={
            deleteTarget.type === 'folder'
              ? allFolderSnippetCounts[deleteTarget.folder.id] || 0
              : deleteTarget.type === 'user'
                ? deleteTarget.snippetCount
                : 0
          }
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      {showSqlPanel && (
        <SqlSetupModal
          storageMode={storageMode}
          warningMessage={warningMessage}
          onClose={() => setShowSqlPanel(false)}
          onNotify={notify}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
