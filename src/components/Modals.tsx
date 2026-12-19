import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  Plus,
  FileCode2,
} from 'lucide-react';
import type { Folder, ProjectFile, Snippet } from '../types/snippet';
import {
  LANGUAGE_OPTIONS,
  getExtensionForLanguage,
  inferExtensionFromName,
  normalizeExtension,
} from '../lib/formatters';
import {
  getDefaultMainFilename,
  sanitizeProjectFilename,
} from '../lib/projectFiles';
import {
  buildFolderTree,
  collectDescendantIds,
  flattenFolderTree,
} from '../lib/folderTree';
import { SmartCodeEditor } from './SmartCodeEditor';

const ADMIN_PASSCODE = 'Hblack378';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-md',
  children,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#010409]/75 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} bg-[#161b22] border border-[#30363d] rounded-xl shadow-2xl overflow-hidden animate-modal-in max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#21262d] shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#e6edf3]">{title}</h2>
            {subtitle && (
              <p className="text-xs text-[#8b949e] mt-0.5 leading-relaxed">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tancar diàleg"
            className="p-1 text-[#8b949e] hover:text-[#e6edf3] hover:bg-[#21262d] rounded-md transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

// 1. Modal d'accés Admin
interface AdminLoginModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({ onClose, onSuccess }) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === ADMIN_PASSCODE) {
      setError('');
      onSuccess();
    } else {
      setError('Contrasenya incorrecta. Torna-ho a provar.');
    }
  };

  return (
    <ModalShell
      title="Accés al Mode Admin"
      subtitle="Introdueix la contrasenya per moderar codis públics i gestionar comptes d’usuari."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="admin-password" className="block text-xs font-medium text-[#8b949e] mb-1.5">
            Contrasenya
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#7d8590] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="admin-password"
              type={showPassword ? 'text' : 'password'}
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Introdueix el codi d'accés"
              className="w-full pl-9 pr-10 py-2 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Amagar contrasenya' : 'Mostrar contrasenya'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#7d8590] hover:text-[#e6edf3] rounded"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          {error && (
            <p className="mt-2 text-xs text-[#f85149]" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors"
          >
            Cancel·lar
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#1f6feb] hover:bg-[#388bfd] rounded-md transition-colors"
          >
            Entrar
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// 2. Modal de crear / editar carpeta o subcarpeta
interface FolderModalProps {
  folder: Folder | null;
  scope: 'personal' | 'global';
  initialParentId: string | null;
  availableFolders: Folder[];
  onClose: () => void;
  onSave: (name: string, extension: string, parentId: string | null) => Promise<void>;
}

export const FolderModal: React.FC<FolderModalProps> = ({
  folder,
  scope,
  initialParentId,
  availableFolders,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(folder?.name || '');
  const [parentId, setParentId] = useState<string>(
    folder ? folder.parent_id || '' : initialParentId || ''
  );
  const [extension, setExtension] = useState(folder?.extension || '');
  const [extTouched, setExtTouched] = useState(Boolean(folder?.extension));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const forbiddenParentIds = useMemo(() => {
    if (!folder) return new Set<string>();
    return collectDescendantIds(availableFolders, folder.id);
  }, [availableFolders, folder]);

  const parentOptions = useMemo(() => {
    const flat = flattenFolderTree(buildFolderTree(availableFolders));
    return flat.filter((item) => !forbiddenParentIds.has(item.folder.id));
  }, [availableFolders, forbiddenParentIds]);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!extTouched && scope === 'global') {
      setExtension(val.trim() ? inferExtensionFromName(val) : '');
    }
    if (error) setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Escriu un nom per a la carpeta.');
      return;
    }

    const finalParentId = parentId || null;

    // Comprova duplicat només entre germanes sota la mateixa carpeta pare
    const isDuplicate = availableFolders.some(
      (f) =>
        f.id !== folder?.id &&
        (f.parent_id ?? null) === finalParentId &&
        f.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (isDuplicate) {
      setError('Ja existeix una carpeta amb aquest nom en aquest nivell.');
      return;
    }

    const finalExt =
      scope === 'global'
        ? normalizeExtension(extension || inferExtensionFromName(trimmed))
        : normalizeExtension(folder?.extension || '.txt');

    setSaving(true);
    setError('');
    try {
      await onSave(trimmed, finalExt, finalParentId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error en desar la carpeta.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={
        folder
          ? 'Editar carpeta'
          : initialParentId
            ? 'Nova subcarpeta'
            : 'Nova carpeta'
      }
      subtitle={
        scope === 'personal'
          ? 'Pots posar-li el nom que vulguis i niuar-la dins de qualsevol altra carpeta. Dins hi pots barrejar codis de diferents llenguatges.'
          : 'Crea o edita una carpeta general de la biblioteca pública.'
      }
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className={scope === 'global' ? 'grid grid-cols-1 sm:grid-cols-3 gap-3' : ''}>
          <div className={scope === 'global' ? 'sm:col-span-2' : ''}>
            <label htmlFor="folder-name" className="block text-xs font-medium text-[#8b949e] mb-1.5">
              Nom de la carpeta
            </label>
            <input
              id="folder-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder={scope === 'personal' ? 'Ex: Projectes 2025, Robots, Web...' : 'Ex: Python, C++, Rust...'}
              className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
            />
          </div>

          {scope === 'global' && (
            <div>
              <label htmlFor="folder-extension" className="block text-xs font-medium text-[#8b949e] mb-1.5">
                Extensió
              </label>
              <input
                id="folder-extension"
                type="text"
                value={extension}
                onChange={(e) => {
                  setExtTouched(true);
                  setExtension(e.target.value);
                }}
                placeholder=".py"
                className="w-full px-3 py-2 text-sm font-mono bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
              />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="folder-parent" className="block text-xs font-medium text-[#8b949e] mb-1.5">
            Carpeta mare <span className="text-[#7d8590] font-normal">(opcional)</span>
          </label>
          <select
            id="folder-parent"
            value={parentId}
            onChange={(e) => {
              setParentId(e.target.value);
              if (error) setError('');
            }}
            className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
          >
            <option value="">Cap (nivell principal)</option>
            {parentOptions.map((item) => (
              <option key={item.folder.id} value={item.folder.id}>
                {'\u00A0'.repeat(item.depth * 3)}
                {item.depth > 0 ? '└ ' : ''}
                {item.folder.name}
              </option>
            ))}
          </select>
        </div>

        {error && (
          <p className="text-xs text-[#f85149]" role="alert">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors"
          >
            Cancel·lar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#238636] hover:bg-[#2ea043] disabled:opacity-50 rounded-md transition-colors"
          >
            {saving ? 'Desant...' : folder ? 'Desar canvis' : 'Crear carpeta'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// 3. Modal de crear / editar snippet amb selector de llenguatge independent, carpeta niuada i pestanyes multi-fitxer
interface SnippetModalProps {
  snippet: Snippet | null;
  folders: Folder[];
  defaultFolderId: string | null;
  forcePublic?: boolean;
  onClose: () => void;
  onSave: (data: {
    title: string;
    folder_id: string | null;
    language: string;
    description: string;
    code: string;
    main_filename: string;
    extra_files: ProjectFile[];
    is_public: boolean;
  }) => Promise<void>;
}

const MAIN_TAB_KEY = '__main__';

export const SnippetModal: React.FC<SnippetModalProps> = ({
  snippet,
  folders,
  defaultFolderId,
  forcePublic = false,
  onClose,
  onSave,
}) => {
  const initialLang = snippet?.language || 'Python';
  const [title, setTitle] = useState(snippet?.title || '');
  const [language, setLanguage] = useState(initialLang);
  const [folderId, setFolderId] = useState<string>(
    snippet ? snippet.folder_id || '' : defaultFolderId || ''
  );
  const [description, setDescription] = useState(snippet?.description || '');
  const [mainFilename, setMainFilename] = useState(
    snippet?.main_filename || getDefaultMainFilename(initialLang)
  );
  const [mainFilenameTouched, setMainFilenameTouched] = useState(
    Boolean(
      snippet?.main_filename &&
        snippet.main_filename !== getDefaultMainFilename(initialLang)
    )
  );
  const [code, setCode] = useState(snippet?.code || '');
  const [extraFiles, setExtraFiles] = useState<ProjectFile[]>(() =>
    snippet?.extra_files ? snippet.extra_files.map((f) => ({ ...f })) : []
  );
  const [activeTab, setActiveTab] = useState<string>(MAIN_TAB_KEY);
  const [showAddFile, setShowAddFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [fileError, setFileError] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const flatFolders = useMemo(() => flattenFolderTree(buildFolderTree(folders)), [folders]);
  const selectedExt = getExtensionForLanguage(language);

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    if (!mainFilenameTouched) {
      setMainFilename(getDefaultMainFilename(nextLang));
    }
  };

  const activeFileContent = useMemo(() => {
    if (activeTab === MAIN_TAB_KEY) return code;
    return extraFiles.find((f) => f.name === activeTab)?.content ?? '';
  }, [activeTab, code, extraFiles]);

  const handleActiveCodeChange = (nextValue: string) => {
    if (activeTab === MAIN_TAB_KEY) {
      setCode(nextValue);
    } else {
      setExtraFiles((prev) =>
        prev.map((f) => (f.name === activeTab ? { ...f, content: nextValue } : f))
      );
    }
    if (error) setError('');
  };

  const handleAddExtraFile = () => {
    const cleanName = sanitizeProjectFilename(newFileName);
    if (!cleanName) {
      setFileError('Escriu un nom vàlid (ex: style.css, script.js, dades.csv).');
      return;
    }
    const lower = cleanName.toLowerCase();
    if (
      lower === mainFilename.trim().toLowerCase() ||
      extraFiles.some((f) => f.name.toLowerCase() === lower)
    ) {
      setFileError(`Ja existeix un fitxer anomenat «${cleanName}» en aquest projecte.`);
      return;
    }
    setExtraFiles((prev) => [...prev, { name: cleanName, content: '' }]);
    setActiveTab(cleanName);
    setNewFileName('');
    setFileError('');
    setShowAddFile(false);
  };

  const handleRemoveExtraFile = (name: string) => {
    setExtraFiles((prev) => prev.filter((f) => f.name !== name));
    if (activeTab === name) {
      setActiveTab(MAIN_TAB_KEY);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('El títol del fragment és obligatori.');
      return;
    }
    if (!code.trim()) {
      setActiveTab(MAIN_TAB_KEY);
      setError(`Enganxa o escriu el codi del fitxer principal (${mainFilename}).`);
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave({
        title: title.trim(),
        folder_id: folderId || null,
        language,
        description: description.trim(),
        code,
        main_filename: sanitizeProjectFilename(mainFilename) || getDefaultMainFilename(language),
        extra_files: extraFiles,
        // En editar es conserva l'estat actual; en crear per usuari sempre és Privat
        is_public: snippet ? snippet.is_public : forcePublic,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error en desar el fragment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={snippet ? 'Editar fragment de codi' : 'Nou fragment de codi'}
      subtitle={
        snippet
          ? 'Actualitza el títol, el llenguatge, la carpeta o el contingut del teu fragment.'
          : forcePublic
            ? 'Es publicarà com a CodeSave dins Projectes Públics.'
            : 'Es desarà automàticament com a Privat a «Els meus projectes». Podràs publicar-lo quan vulguis.'
      }
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="snippet-title" className="block text-xs font-medium text-[#8b949e] mb-1.5">
              Títol del codi
            </label>
            <input
              id="snippet-title"
              type="text"
              autoFocus
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError('');
              }}
              placeholder="Ex: Funció debounce en JavaScript"
              className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
            />
          </div>

          <div>
            <label htmlFor="snippet-language" className="block text-xs font-medium text-[#8b949e] mb-1.5">
              Llenguatge <span className="font-mono text-[#7d8590]">({selectedExt})</span>
            </label>
            <select
              id="snippet-language"
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang} value={lang}>
                  {lang} ({getExtensionForLanguage(lang)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="snippet-folder" className="block text-xs font-medium text-[#8b949e] mb-1.5">
              Carpeta <span className="text-[#7d8590] font-normal">(opcional)</span>
            </label>
            <select
              id="snippet-folder"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
            >
              <option value="">Sense carpeta (arrel)</option>
              {flatFolders.map((item) => (
                <option key={item.folder.id} value={item.folder.id}>
                  {'\u00A0'.repeat(item.depth * 3)}
                  {item.depth > 0 ? '└ ' : ''}
                  {item.folder.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="snippet-description" className="block text-xs font-medium text-[#8b949e] mb-1.5">
            Descripció curta <span className="text-[#7d8590] font-normal">(opcional)</span>
          </label>
          <input
            id="snippet-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Explica breument què fa aquest fragment o quan fer-lo servir."
            className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
            <label htmlFor="snippet-code" className="text-xs font-medium text-[#8b949e]">
              Fitxers del projecte
            </label>
            <span className="text-[11px] text-[#7d8590] font-mono">
              Tab · Shift+Tab · Auto-tancament · Auto-indent
            </span>
          </div>

          {/* Barra de pestanyes amb fitxer principal, pestanyes extra i botó + Afegir fitxer */}
          <div className="flex items-center gap-1.5 flex-wrap px-2 py-1.5 bg-[#0d1117] border border-b-0 border-[#30363d] rounded-t-md">
            <button
              type="button"
              onClick={() => setActiveTab(MAIN_TAB_KEY)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono rounded-md border transition-colors ${
                activeTab === MAIN_TAB_KEY
                  ? 'bg-[#161b22] text-[#e6edf3] border-[#58a6ff]'
                  : 'bg-transparent text-[#8b949e] hover:text-[#e6edf3] border-transparent hover:bg-[#161b22]/60'
              }`}
              title="Fitxer principal d'entrada"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#58a6ff] shrink-0" />
              <span>{mainFilename}</span>
            </button>

            {extraFiles.map((file) => {
              const isActive = activeTab === file.name;
              return (
                <div
                  key={file.name}
                  className={`inline-flex items-center rounded-md border transition-colors ${
                    isActive
                      ? 'bg-[#161b22] text-[#e6edf3] border-[#58a6ff]'
                      : 'bg-transparent text-[#8b949e] hover:text-[#e6edf3] border-transparent hover:bg-[#161b22]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveTab(file.name)}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 text-xs font-mono"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-[#8b949e] shrink-0" />
                    <span className="max-w-[140px] truncate">{file.name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveExtraFile(file.name)}
                    aria-label={`Eliminar fitxer ${file.name}`}
                    className="pr-2 pl-0.5 py-1 text-[#7d8590] hover:text-[#f85149] transition-colors"
                    title={`Eliminar ${file.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setFileError('');
                setShowAddFile((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#58a6ff] hover:text-[#e6edf3] bg-[#161b22] hover:bg-[#21262d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap"
              title="Afegeix un fitxer connectat al projecte (ex: style.css, script.js, dades.csv, utils.py)"
            >
              <Plus className="w-3 h-3" />
              <span>Afegir fitxer</span>
            </button>
          </div>

          {showAddFile && (
            <div className="px-2.5 py-2 bg-[#161b22] border-x border-[#30363d] space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="text"
                  value={newFileName}
                  onChange={(e) => {
                    setNewFileName(e.target.value);
                    if (fileError) setFileError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddExtraFile();
                    }
                  }}
                  placeholder="Nom del fitxer (ex: style.css, script.js, dades.csv, utils.py)"
                  className="flex-1 min-w-[200px] px-2.5 py-1 text-xs font-mono bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff]"
                />
                <button
                  type="button"
                  onClick={handleAddExtraFile}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-[#238636] hover:bg-[#2ea043] rounded-md transition-colors whitespace-nowrap"
                >
                  Crear pestanya
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddFile(false);
                    setFileError('');
                  }}
                  className="px-2.5 py-1 text-xs font-medium text-[#8b949e] hover:text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap"
                >
                  Cancel·lar
                </button>
              </div>
              {fileError && <p className="text-[11px] text-[#f85149]">{fileError}</p>}
            </div>
          )}

          {activeTab === MAIN_TAB_KEY && (
            <div className="px-2.5 py-1.5 bg-[#161b22]/50 border-x border-[#30363d] flex items-center gap-2 flex-wrap">
              <label
                htmlFor="snippet-main-filename"
                className="text-[11px] text-[#7d8590] shrink-0"
              >
                Nom del fitxer principal:
              </label>
              <input
                id="snippet-main-filename"
                type="text"
                value={mainFilename}
                onChange={(e) => {
                  setMainFilenameTouched(true);
                  setMainFilename(e.target.value);
                }}
                className="px-2 py-0.5 text-xs font-mono bg-[#0d1117] text-[#e6edf3] border border-[#30363d] rounded focus:outline-none focus:ring-1 focus:ring-[#58a6ff]"
              />
            </div>
          )}

          <SmartCodeEditor
            id="snippet-code"
            value={activeFileContent}
            onChange={handleActiveCodeChange}
            placeholder={
              activeTab === MAIN_TAB_KEY
                ? `Escriu aquí el codi principal (${mainFilename})...`
                : `Escriu aquí el contingut de ${activeTab}...`
            }
            rows={12}
          />
        </div>

        {error && (
          <p className="text-xs text-[#f85149]" role="alert">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors"
          >
            Cancel·lar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#238636] hover:bg-[#2ea043] disabled:opacity-50 rounded-md transition-colors"
          >
            {saving ? 'Desant...' : snippet ? 'Desar canvis' : 'Guardar codi'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// 4. Modal de confirmació d'eliminació (carpeta, snippet o compte d'usuari)
interface DeleteConfirmModalProps {
  itemType: 'folder' | 'snippet' | 'user';
  itemName: string;
  affectedSnippetsCount?: number;
  affectedSubfoldersCount?: number;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  itemType,
  itemName,
  affectedSnippetsCount = 0,
  affectedSubfoldersCount = 0,
  onClose,
  onConfirm,
}) => {
  const [deleting, setDeleting] = useState(false);

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const titleMap = {
    folder: 'Eliminar carpeta',
    snippet: 'Eliminar fragment de codi',
    user: 'Eliminar compte d’usuari',
  };

  return (
    <ModalShell title={titleMap[itemType]} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#f85149] shrink-0 mt-0.5" />
          <div className="text-sm text-[#e6edf3] leading-relaxed">
            <p>
              Segur que vols eliminar <span className="font-semibold">«{itemName}»</span>?
            </p>
            {itemType === 'folder' && affectedSubfoldersCount > 0 && (
              <p className="mt-1.5 text-xs text-[#f85149]">
                També s’eliminaran {affectedSubfoldersCount}{' '}
                {affectedSubfoldersCount === 1 ? 'subcarpeta interior' : 'subcarpetes interiors'}.
              </p>
            )}
            {(itemType === 'folder' || itemType === 'user') && affectedSnippetsCount > 0 && (
              <p className="mt-1 text-xs text-[#f85149]">
                {affectedSnippetsCount}{' '}
                {affectedSnippetsCount === 1 ? 'fragment associat' : 'fragments associats'}{' '}
                {itemType === 'folder'
                  ? 's’eliminaran o quedaran sense carpeta segons la configuració de Supabase.'
                  : 's’eliminaran amb aquest compte.'}
              </p>
            )}
            <p className="mt-1.5 text-xs text-[#8b949e]">
              Aquesta acció no es pot desfer.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors"
          >
            Cancel·lar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={deleting}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#da3633] hover:bg-[#f85149] disabled:opacity-50 rounded-md transition-colors"
          >
            {deleting ? 'Eliminant...' : 'Eliminar'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
