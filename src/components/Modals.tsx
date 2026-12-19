import React, { useEffect, useState } from 'react';
import {
  X,
  Lock,
  Eye,
  EyeOff,
  AlertTriangle,
  Copy,
  Check,
  Database,
  Globe,
  Mail,
} from 'lucide-react';
import type { Folder, Snippet, StorageMode } from '../types/snippet';
import {
  SUPABASE_SETUP_SQL,
  SUPPORT_DESTINATION_EMAIL,
  getSupabaseDisplayUrl,
  isEmailJsConfigured,
} from '../lib/supabaseConfig';
import { copyToClipboard } from '../lib/clipboard';
import { inferExtensionFromName, normalizeExtension } from '../lib/formatters';
import { CodeHighlighter } from './CodeHighlighter';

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
      subtitle="Introdueix la contrasenya per crear carpetes, moderar codis públics i gestionar comptes."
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

// 2. Modal de crear / editar carpeta amb extensió d'arxiu
interface FolderModalProps {
  folder: Folder | null;
  existingNames: string[];
  onClose: () => void;
  onSave: (name: string, extension: string) => Promise<void>;
}

export const FolderModal: React.FC<FolderModalProps> = ({
  folder,
  existingNames,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(folder?.name || '');
  const [extension, setExtension] = useState(folder?.extension || '');
  const [extTouched, setExtTouched] = useState(Boolean(folder?.extension));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!extTouched) {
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

    const isDuplicate = existingNames.some(
      (n) =>
        n.toLowerCase() === trimmed.toLowerCase() &&
        n.toLowerCase() !== (folder?.name || '').toLowerCase()
    );
    if (isDuplicate) {
      setError('Ja existeix una carpeta amb aquest nom.');
      return;
    }

    const finalExt = normalizeExtension(extension || inferExtensionFromName(trimmed));

    setSaving(true);
    setError('');
    try {
      await onSave(trimmed, finalExt);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error en desar la carpeta.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={folder ? 'Editar carpeta' : 'Nova carpeta'}
      subtitle="Defineix el nom del llenguatge i l’extensió que s’utilitzarà en descarregar fitxers."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="folder-name" className="block text-xs font-medium text-[#8b949e] mb-1.5">
              Nom de la carpeta
            </label>
            <input
              id="folder-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Ex: Rust, SQL, Bash"
              className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
            />
          </div>

          <div>
            <label htmlFor="folder-extension" className="block text-xs font-medium text-[#8b949e] mb-1.5">
              Extensió d’arxiu
            </label>
            <input
              id="folder-extension"
              type="text"
              value={extension}
              onChange={(e) => {
                setExtTouched(true);
                setExtension(e.target.value);
              }}
              placeholder=".rs"
              className="w-full px-3 py-2 text-sm font-mono bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
            />
          </div>
        </div>

        <p className="text-xs text-[#7d8590]">
          Els fitxers d’aquesta carpeta es descarregaran com a{' '}
          <span className="font-mono text-[#8b949e]">
            exemple{normalizeExtension(extension || inferExtensionFromName(name || 'text'))}
          </span>
          .
        </p>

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

// 3. Modal de crear / editar snippet amb interruptor Privat / Públic (Privat per defecte)
interface SnippetModalProps {
  snippet: Snippet | null;
  folders: Folder[];
  defaultFolderId: string | null;
  forcePublic?: boolean;
  onClose: () => void;
  onSave: (data: {
    title: string;
    folder_id: string;
    description: string;
    code: string;
    is_public: boolean;
  }) => Promise<void>;
}

export const SnippetModal: React.FC<SnippetModalProps> = ({
  snippet,
  folders,
  defaultFolderId,
  forcePublic = false,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState(snippet?.title || '');
  const [folderId, setFolderId] = useState(
    snippet?.folder_id || defaultFolderId || folders[0]?.id || ''
  );
  const [description, setDescription] = useState(snippet?.description || '');
  const [code, setCode] = useState(snippet?.code || '');
  // Per defecte Privat (tal com s'ha confirmat) tret que sigui una publicació directa de l'Admin sense compte
  const [isPublic, setIsPublic] = useState<boolean>(
    snippet ? snippet.is_public : forcePublic
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleCodeKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const nextValue = code.slice(0, start) + '  ' + code.slice(end);
      setCode(nextValue);
      window.requestAnimationFrame(() => {
        target.selectionStart = start + 2;
        target.selectionEnd = start + 2;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('El títol del fragment és obligatori.');
      return;
    }
    if (!folderId) {
      setError('Selecciona una carpeta.');
      return;
    }
    if (!code.trim()) {
      setError('Enganxa o escriu el codi del fragment.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave({
        title: title.trim(),
        folder_id: folderId,
        description: description.trim(),
        code,
        is_public: forcePublic ? true : isPublic,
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
      subtitle="Tria la carpeta, afegeix una descripció opcional i defineix si vols mantenir-lo privat o publicar-lo."
      onClose={onClose}
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
            <label htmlFor="snippet-folder" className="block text-xs font-medium text-[#8b949e] mb-1.5">
              Carpeta / Llenguatge
            </label>
            <select
              id="snippet-folder"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.extension})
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

        {/* Interruptor Privat / Públic */}
        {!forcePublic && (
          <div className="flex items-center justify-between gap-4 p-3 rounded-lg bg-[#0d1117] border border-[#30363d]">
            <div className="flex items-start gap-2.5 min-w-0">
              {isPublic ? (
                <Globe className="w-4 h-4 text-[#3fb950] mt-0.5 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-[#58a6ff] mt-0.5 shrink-0" />
              )}
              <div className="text-xs leading-relaxed">
                <p className="font-medium text-[#e6edf3]">
                  Visibilitat: {isPublic ? 'Públic' : 'Privat'}
                </p>
                <p className="text-[#8b949e]">
                  {isPublic
                    ? 'Visible a la carpeta general del llenguatge perquè tothom el pugui veure i descarregar.'
                    : 'Només tu el podràs veure i editar dins de «Els meus projectes».'}
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isPublic}
              aria-label="Canviar visibilitat entre Privat i Públic"
              onClick={() => setIsPublic((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] ${
                isPublic
                  ? 'bg-[#238636] border-[#2ea043]'
                  : 'bg-[#21262d] border-[#30363d]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-[#e6edf3] transition-transform duration-150 ${
                  isPublic ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        )}

        <div>
          <label htmlFor="snippet-code" className="block text-xs font-medium text-[#8b949e] mb-1.5">
            Codi font
          </label>
          <textarea
            id="snippet-code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (error) setError('');
            }}
            onKeyDown={handleCodeKeyDown}
            rows={11}
            spellCheck={false}
            placeholder="Enganxa aquí el teu codi..."
            className="w-full px-3.5 py-3 text-[13px] leading-relaxed font-mono bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff] resize-y"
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
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  itemType,
  itemName,
  affectedSnippetsCount = 0,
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
            {(itemType === 'folder' || itemType === 'user') && affectedSnippetsCount > 0 && (
              <p className="mt-1.5 text-xs text-[#f85149]">
                També s’eliminaran {affectedSnippetsCount}{' '}
                {affectedSnippetsCount === 1 ? 'fragment associat' : 'fragments associats'}.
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

// 5. Panell SQL Supabase i EmailJS dins del Mode Admin
interface SqlSetupModalProps {
  storageMode: StorageMode;
  warningMessage: string | null;
  onClose: () => void;
  onNotify: (text: string, tone?: 'success' | 'error') => void;
}

export const SqlSetupModal: React.FC<SqlSetupModalProps> = ({
  storageMode,
  warningMessage,
  onClose,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);
  const displayUrl = getSupabaseDisplayUrl();
  const emailConfigured = isEmailJsConfigured();

  const handleCopySql = async () => {
    const ok = await copyToClipboard(SUPABASE_SETUP_SQL);
    if (ok) {
      setCopied(true);
      onNotify('Script SQL copiat al porta-retalls.');
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      onNotify('No s’ha pogut copiar el SQL automàticament.', 'error');
    }
  };

  return (
    <ModalShell
      title="Configuració SQL Supabase i EmailJS"
      subtitle="Executa aquest script a l’Editor SQL de Supabase per actualitzar les taules users, folders i snippets."
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Estat dels serveis */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-lg bg-[#0d1117] border border-[#30363d] text-xs leading-relaxed">
            <div className="flex items-center gap-2 font-medium text-[#e6edf3]">
              <Database className="w-4 h-4 text-[#58a6ff] shrink-0" />
              <span>
                Supabase:{' '}
                <span className={storageMode === 'supabase' ? 'text-[#3fb950]' : 'text-[#58a6ff]'}>
                  {storageMode === 'supabase' ? 'Connectat' : 'Mode local'}
                </span>
              </span>
            </div>
            <p className="text-[#8b949e] mt-1">
              {storageMode === 'supabase' && displayUrl
                ? displayUrl
                : 'Enganxa SUPABASE_URL i SUPABASE_ANON_KEY al final de src/lib/supabaseConfig.ts.'}
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-[#0d1117] border border-[#30363d] text-xs leading-relaxed">
            <div className="flex items-center gap-2 font-medium text-[#e6edf3]">
              <Mail className="w-4 h-4 text-[#58a6ff] shrink-0" />
              <span>
                EmailJS:{' '}
                <span className={emailConfigured ? 'text-[#3fb950]' : 'text-[#58a6ff]'}>
                  {emailConfigured ? 'Configurat' : 'Registre local'}
                </span>
              </span>
            </div>
            <p className="text-[#8b949e] mt-1">
              Destinació: <span className="font-mono text-[#e6edf3]">{SUPPORT_DESTINATION_EMAIL}</span>.
              Variables plantilla: <span className="font-mono">from_username</span>,{' '}
              <span className="font-mono">message</span>, <span className="font-mono">to_email</span>.
            </p>
          </div>
        </div>

        {warningMessage && (
          <p className="text-xs text-[#d29922] leading-relaxed">{warningMessage}</p>
        )}

        {/* Script SQL amb ressaltat i botó de còpia */}
        <div className="border border-[#30363d] rounded-lg overflow-hidden bg-[#0d1117]">
          <div className="flex items-center justify-between px-4 py-2.5 bg-[#161b22] border-b border-[#30363d]">
            <span className="text-xs font-mono text-[#8b949e]">schema_supabase_v2.sql</span>
            <button
              type="button"
              onClick={handleCopySql}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                copied
                  ? 'bg-[#238636] text-white'
                  : 'bg-[#1f6feb] hover:bg-[#388bfd] text-white'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>SQL copiat</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar SQL</span>
                </>
              )}
            </button>
          </div>
          <div className="max-h-[42vh] overflow-auto py-3">
            <CodeHighlighter code={SUPABASE_SETUP_SQL} language="sql" compact />
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 text-xs text-[#8b949e]">
          <span>
            Claus agrupades al final de{' '}
            <code className="font-mono text-[#e6edf3]">src/lib/supabaseConfig.ts</code>.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors shrink-0"
          >
            Tancar
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
