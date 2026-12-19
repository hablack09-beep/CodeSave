import React, { useEffect, useState } from 'react';
import {
  X,
  User,
  Lock,
  Eye,
  EyeOff,
  Mail,
  Send,
  KeyRound,
  Trash2,
  Users,
  Inbox,
  Check,
  Search,
} from 'lucide-react';
import type { AppUser, Snippet, StorageMode, SupportMessage } from '../types/snippet';
import {
  SUPPORT_DESTINATION_EMAIL,
  isEmailJsConfigured,
  sendSupportEmailViaEmailJs,
} from '../lib/supabaseConfig';
import {
  deleteLocalSupportMessage,
  listUsers,
  loadLocalSupportMessages,
  loginUser,
  registerUser,
  resetUserPassword,
} from '../lib/storage';
import { formatShortDate } from '../lib/formatters';

interface SimpleModalProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}

const SimpleModal: React.FC<SimpleModalProps> = ({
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

// 1. Modal d'Inici de Sessió / Registre sense correu electrònic
interface AuthModalProps {
  storageMode: StorageMode;
  onClose: () => void;
  onAuthenticated: (user: AppUser, isNewAccount: boolean) => void;
  onOpenSupport: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  storageMode,
  onClose,
  onAuthenticated,
  onOpenSupport,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (tab === 'register' && password !== confirmPassword) {
      setError('Les contrasenyes no coincideixen.');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'login') {
        const user = await loginUser(username, password, storageMode);
        onAuthenticated(user, false);
      } else {
        const user = await registerUser(username, password, storageMode);
        onAuthenticated(user, true);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No s’ha pogut completar l’operació.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SimpleModal
      title={tab === 'login' ? 'Iniciar sessió' : 'Crear compte nou'}
      subtitle="Només necessites un nom d’usuari i una contrasenya, sense correu electrònic."
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* Selector de pestanya */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#0d1117] border border-[#30363d] rounded-lg">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError('');
            }}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'login'
                ? 'bg-[#21262d] text-[#e6edf3]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            Iniciar sessió
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError('');
            }}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'register'
                ? 'bg-[#21262d] text-[#e6edf3]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            Registrar-se
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label htmlFor="auth-username" className="block text-xs font-medium text-[#8b949e] mb-1.5">
              Nom d’usuari
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#7d8590] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-username"
                type="text"
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Ex: marc_dev"
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-[#8b949e] mb-1.5">
              Contrasenya
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#7d8590] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder={tab === 'register' ? 'Mínim 4 caràcters' : 'La teva contrasenya'}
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
          </div>

          {tab === 'register' && (
            <div>
              <label htmlFor="auth-confirm" className="block text-xs font-medium text-[#8b949e] mb-1.5">
                Repeteix la contrasenya
              </label>
              <input
                id="auth-confirm"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Confirma la contrasenya"
                className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
              />
            </div>
          )}

          {error && (
            <p className="text-xs text-[#f85149]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors"
            >
              Cancel·lar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 rounded-md transition-colors ${
                tab === 'login'
                  ? 'bg-[#1f6feb] hover:bg-[#388bfd]'
                  : 'bg-[#238636] hover:bg-[#2ea043]'
              }`}
            >
              {submitting
                ? 'Processant...'
                : tab === 'login'
                  ? 'Entrar'
                  : 'Crear compte'}
            </button>
          </div>
        </form>

        <div className="pt-3 border-t border-[#21262d] text-center">
          <button
            type="button"
            onClick={onOpenSupport}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#58a6ff] hover:text-[#79c0ff] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#58a6ff] rounded px-1 py-0.5"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>No recordes la contrasenya o vols enviar un codi?</span>
          </button>
        </div>
      </div>
    </SimpleModal>
  );
};

// 2. Formulari directe a Gmail via EmailJS (hablackplus@gmail.com)
interface SupportContactModalProps {
  onClose: () => void;
  onSent: (channel: 'emailjs') => void;
}

export const SupportContactModal: React.FC<SupportContactModalProps> = ({
  onClose,
  onSent,
}) => {
  const [username, setUsername] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const emailConfigured = isEmailJsConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setError('Introdueix el teu nom d’usuari.');
      return;
    }
    if (!message.trim()) {
      setError('Escriu el missatge o enganxa el codi que vols enviar.');
      return;
    }

    setSending(true);
    setError('');
    try {
      await sendSupportEmailViaEmailJs(username, message);
      onSent('emailjs');
      onClose();
    } catch (err) {
      const detail =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'text' in err && typeof err.text === 'string'
            ? err.text
            : '';
      setError(
        detail
          ? `No s’ha pogut enviar el missatge: ${detail} Torna-ho a provar.`
          : 'No s’ha pogut enviar el missatge a través d’EmailJS. Comprova la connexió i torna-ho a provar.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <SimpleModal
      title="Enviar missatge o codi"
      subtitle={`S’enviarà directament a ${SUPPORT_DESTINATION_EMAIL} sense necessitat de posar el teu correu.`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="support-username" className="block text-xs font-medium text-[#8b949e] mb-1.5">
            Nom d’usuari
          </label>
          <input
            id="support-username"
            type="text"
            autoFocus
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              if (error) setError('');
            }}
            placeholder="El teu nom d’usuari"
            className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
          />
        </div>

        <div>
          <label htmlFor="support-message" className="block text-xs font-medium text-[#8b949e] mb-1.5">
            Codi o missatge
          </label>
          <textarea
            id="support-message"
            rows={5}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (error) setError('');
            }}
            placeholder="Indica si has oblidat la contrasenya o enganxa el fragment que vols compartir..."
            className="w-full px-3 py-2 text-sm bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff] resize-y"
          />
        </div>

        {!emailConfigured && (
          <p className="text-xs text-[#f85149] leading-relaxed">
            EmailJS no està configurat. No es podrà enviar el missatge fins que s’afegeixin les credencials.
          </p>
        )}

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
            disabled={sending}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1f6feb] hover:bg-[#388bfd] disabled:opacity-50 rounded-md transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? 'Enviant...' : 'Enviar'}</span>
          </button>
        </div>
      </form>
    </SimpleModal>
  );
};

// 3. Panell Admin de Gestió d'Usuaris i Missatges Locals
interface AdminUsersModalProps {
  storageMode: StorageMode;
  snippets: Snippet[];
  onClose: () => void;
  onRequestDeleteUser: (user: AppUser, snippetCount: number) => void;
  onNotify: (text: string, tone?: 'success' | 'error') => void;
  refreshToken: number;
}

export const AdminUsersModal: React.FC<AdminUsersModalProps> = ({
  storageMode,
  snippets,
  onClose,
  onRequestDeleteUser,
  onNotify,
  refreshToken,
}) => {
  const [tab, setTab] = useState<'users' | 'messages'>('users');
  const [users, setUsers] = useState<AppUser[]>([]);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [resettingUserId, setResettingUserId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [savingReset, setSavingReset] = useState(false);
  const [userSearch, setUserSearch] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setMessages(loadLocalSupportMessages());

    listUsers(storageMode)
      .then((result) => {
        if (!active) return;
        setUsers(result);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'No s’han pogut carregar els usuaris.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [storageMode, refreshToken]);

  const userSnippetStats = snippets.reduce<
    Record<string, { total: number; publicCount: number }>
  >((acc, s) => {
    if (s.user_id) {
      if (!acc[s.user_id]) {
        acc[s.user_id] = { total: 0, publicCount: 0 };
      }
      acc[s.user_id].total += 1;
      if (s.is_public) {
        acc[s.user_id].publicCount += 1;
      }
    }
    return acc;
  }, {});

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return u.username.toLowerCase().includes(q);
  });

  const handleConfirmReset = async (user: AppUser) => {
    if (newPassword.length < 4) {
      onNotify('La nova contrasenya ha de tenir almenys 4 caràcters.', 'error');
      return;
    }
    setSavingReset(true);
    try {
      await resetUserPassword(user.id, newPassword, storageMode);
      onNotify(`Contrasenya restablerta per a «${user.username}».`);
      setResettingUserId(null);
      setNewPassword('');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No s’ha pogut restablir la contrasenya.',
        'error'
      );
    } finally {
      setSavingReset(false);
    }
  };

  const handleDeleteMessage = (id: string) => {
    setMessages(deleteLocalSupportMessage(id));
    onNotify('Missatge eliminat.');
  };

  return (
    <SimpleModal
      title="Gestionar usuaris i missatges"
      subtitle="Les contrasenyes es guarden xifrades amb PBKDF2. Pots assignar una nova contrasenya o eliminar comptes."
      onClose={onClose}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Pestanyes */}
        <div className="flex items-center gap-1 p-1 bg-[#0d1117] border border-[#30363d] rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'users'
                ? 'bg-[#21262d] text-[#e6edf3]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Usuaris registrats</span>
            <span className="font-mono tabular-nums text-[#7d8590]">{users.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('messages')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === 'messages'
                ? 'bg-[#21262d] text-[#e6edf3]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <Inbox className="w-3.5 h-3.5" />
            <span>Missatges locals</span>
            <span className="font-mono tabular-nums text-[#7d8590]">{messages.length}</span>
          </button>
        </div>

        {tab === 'users' ? (
          loading ? (
            <p className="text-xs text-[#8b949e] py-8 text-center">Carregant usuaris...</p>
          ) : error ? (
            <p className="text-xs text-[#f85149] py-6 text-center">{error}</p>
          ) : users.length === 0 ? (
            <div className="py-10 text-center">
              <Users className="w-8 h-8 text-[#7d8590] mx-auto mb-2.5" />
              <p className="text-sm font-medium text-[#e6edf3]">Cap usuari registrat encara</p>
              <p className="text-xs text-[#8b949e] mt-1">
                Quan algú creï un compte apareixerà aquí.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Barra de cerca d'usuaris */}
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#7d8590] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cercar usuari pel nom..."
                  aria-label="Cercar usuari pel nom"
                  className="w-full pl-9 pr-9 py-2 text-xs bg-[#0d1117] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff] focus:border-[#58a6ff]"
                />
                {userSearch && (
                  <button
                    type="button"
                    onClick={() => setUserSearch('')}
                    aria-label="Netejar cerca d’usuaris"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-[#7d8590] hover:text-[#e6edf3]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {filteredUsers.length === 0 ? (
                <div className="py-8 text-center border border-[#30363d] rounded-lg bg-[#0d1117]">
                  <p className="text-xs text-[#8b949e]">
                    Cap usuari coincideix amb «{userSearch.trim()}».
                  </p>
                </div>
              ) : (
                <div className="border border-[#30363d] rounded-lg divide-y divide-[#21262d] bg-[#0d1117]">
                  {filteredUsers.map((user) => {
                    const stats = userSnippetStats[user.id] || { total: 0, publicCount: 0 };
                    const isResetting = resettingUserId === user.id;

                    return (
                      <div key={user.id} className="p-3.5 space-y-3">
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#e6edf3] truncate">
                              {user.username}
                            </p>
                            <p className="text-xs text-[#7d8590] mt-0.5 flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono tabular-nums">
                                {stats.total} {stats.total === 1 ? 'codi' : 'codis'} ({stats.publicCount} públics)
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                Alta: {formatShortDate(user.created_at)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>Hash PBKDF2 segur</span>
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setResettingUserId(isResetting ? null : user.id);
                                setNewPassword('');
                              }}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors whitespace-nowrap"
                            >
                              <KeyRound className="w-3.5 h-3.5 text-[#58a6ff]" />
                              <span>Restablir contrasenya</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestDeleteUser(user, stats.total)}
                              aria-label={`Eliminar usuari ${user.username}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#f85149] bg-[#21262d] hover:bg-[#f85149]/15 border border-[#30363d] hover:border-[#f85149]/40 rounded-md transition-colors whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Eliminar</span>
                            </button>
                          </div>
                        </div>

                        {isResetting && (
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              autoFocus
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              placeholder="Nova contrasenya temporal (mínim 4 caràcters)"
                              className="flex-1 px-3 py-1.5 text-xs bg-[#161b22] text-[#e6edf3] placeholder-[#7d8590] border border-[#30363d] rounded-md focus:outline-none focus:ring-2 focus:ring-[#58a6ff]"
                            />
                            <button
                              type="button"
                              disabled={savingReset}
                              onClick={() => handleConfirmReset(user)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#238636] hover:bg-[#2ea043] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{savingReset ? 'Desant...' : 'Desar'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )
        ) : messages.length === 0 ? (
          <div className="py-10 text-center">
            <Inbox className="w-8 h-8 text-[#7d8590] mx-auto mb-2.5" />
            <p className="text-sm font-medium text-[#e6edf3]">No hi ha missatges locals</p>
            <p className="text-xs text-[#8b949e] mt-1">
              Els missatges enviats des del formulari de suport mentre EmailJS no estigui configurat es guardaran aquí.
            </p>
          </div>
        ) : (
          <div className="border border-[#30363d] rounded-lg divide-y divide-[#21262d] bg-[#0d1117]">
            {messages.map((msg) => (
              <div key={msg.id} className="p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-[#7d8590]">
                    <span className="text-sm font-semibold text-[#e6edf3]">{msg.username}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatShortDate(msg.created_at)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteMessage(msg.id)}
                    aria-label="Eliminar missatge"
                    className="p-1 text-[#8b949e] hover:text-[#f85149] hover:bg-[#21262d] rounded transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <pre className="text-xs text-[#e6edf3] whitespace-pre-wrap font-mono leading-relaxed bg-[#161b22] border border-[#21262d] rounded-md p-2.5">
                  {msg.message}
                </pre>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-[#e6edf3] bg-[#21262d] hover:bg-[#30363d] border border-[#30363d] rounded-md transition-colors"
          >
            Tancar
          </button>
        </div>
      </div>
    </SimpleModal>
  );
};
