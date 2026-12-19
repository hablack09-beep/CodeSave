import { SEED_FOLDERS, SEED_SNIPPETS } from '../data/seedData';
import type {
  AppUser,
  Folder,
  LibraryData,
  Snippet,
  StorageMode,
  StoredUser,
  SupportMessage,
} from '../types/snippet';
import { hashPassword, verifyPassword } from './crypto';
import { inferExtensionFromName, normalizeExtension } from './formatters';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseConfig';

const FOLDERS_KEY = 'codeteca_folders_v1';
const SNIPPETS_KEY = 'codeteca_snippets_v1';
const USERS_KEY = 'codeteca_users_v1';
const MESSAGES_KEY = 'codeteca_support_messages_v1';
const INITIALIZED_KEY = 'codeteca_initialized_v1';

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeFolder(raw: Partial<Folder> & { id: string; name: string }): Folder {
  return {
    id: raw.id,
    name: raw.name,
    extension: raw.extension
      ? normalizeExtension(raw.extension)
      : inferExtensionFromName(raw.name),
    created_at: raw.created_at || new Date().toISOString(),
  };
}

function normalizeSnippet(
  raw: Partial<Snippet> & { id: string; title: string; code: string; folder_id: string }
): Snippet {
  const rawAuthor = raw.author_username?.trim() || 'CodeSave';
  const normalizedAuthor =
    rawAuthor === 'Codeteca' && (raw.user_id ?? null) === null ? 'CodeSave' : rawAuthor;
  return {
    id: raw.id,
    title: raw.title,
    description: raw.description ?? null,
    code: raw.code,
    folder_id: raw.folder_id,
    author_username: normalizedAuthor,
    user_id: raw.user_id ?? null,
    is_public: typeof raw.is_public === 'boolean' ? raw.is_public : true,
    created_at: raw.created_at || new Date().toISOString(),
  };
}

function readLocalLibrary(): { folders: Folder[]; snippets: Snippet[] } {
  const initialized = localStorage.getItem(INITIALIZED_KEY);

  if (!initialized) {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(SEED_FOLDERS));
    localStorage.setItem(SNIPPETS_KEY, JSON.stringify(SEED_SNIPPETS));
    localStorage.setItem(INITIALIZED_KEY, '1');
    return { folders: [...SEED_FOLDERS], snippets: [...SEED_SNIPPETS] };
  }

  try {
    const foldersRaw = localStorage.getItem(FOLDERS_KEY);
    const snippetsRaw = localStorage.getItem(SNIPPETS_KEY);
    const parsedFolders = foldersRaw ? JSON.parse(foldersRaw) : [];
    const parsedSnippets = snippetsRaw ? JSON.parse(snippetsRaw) : [];

    const folders: Folder[] = Array.isArray(parsedFolders)
      ? parsedFolders.map((f) => normalizeFolder(f))
      : [];
    const snippets: Snippet[] = Array.isArray(parsedSnippets)
      ? parsedSnippets.map((s) => normalizeSnippet(s))
      : [];

    // Assegura que dades antigues v1 quedin migrades amb extension / author_username / is_public
    writeLocalFolders(folders);
    writeLocalSnippets(snippets);
    return { folders, snippets };
  } catch {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(SEED_FOLDERS));
    localStorage.setItem(SNIPPETS_KEY, JSON.stringify(SEED_SNIPPETS));
    return { folders: [...SEED_FOLDERS], snippets: [...SEED_SNIPPETS] };
  }
}

function writeLocalFolders(folders: Folder[]): void {
  localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  localStorage.setItem(INITIALIZED_KEY, '1');
}

function writeLocalSnippets(snippets: Snippet[]): void {
  localStorage.setItem(SNIPPETS_KEY, JSON.stringify(snippets));
  localStorage.setItem(INITIALIZED_KEY, '1');
}

function readLocalUsers(): StoredUser[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalUsers(users: StoredUser[]): void {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function toPublicUser(user: StoredUser): AppUser {
  return {
    id: user.id,
    username: user.username,
    created_at: user.created_at,
  };
}

// ============================================================================
// CÀRREGA INICIAL DE CARPETES I FRAGMENTS
// ============================================================================
export async function loadLibrary(): Promise<LibraryData> {
  if (isSupabaseConfigured()) {
    const client = getSupabaseClient();
    if (!client) {
      const local = readLocalLibrary();
      return {
        ...local,
        mode: 'local',
        warning:
          'No s’ha pogut carregar @supabase/supabase-js des del CDN. S’està usant mode local temporal.',
      };
    }

    try {
      const [foldersRes, snippetsRes] = await Promise.all([
        client.from('folders').select('*').order('created_at', { ascending: true }),
        client.from('snippets').select('*').order('created_at', { ascending: false }),
      ]);

      if (foldersRes.error) throw new Error(foldersRes.error.message);
      if (snippetsRes.error) throw new Error(snippetsRes.error.message);

      const folders = ((foldersRes.data as Array<Partial<Folder> & { id: string; name: string }>) || []).map(
        normalizeFolder
      );
      const snippets = ((snippetsRes.data as Array<
        Partial<Snippet> & { id: string; title: string; code: string; folder_id: string }
      >) || []).map(normalizeSnippet);

      return {
        folders,
        snippets,
        mode: 'supabase',
      };
    } catch (err) {
      const local = readLocalLibrary();
      const message = err instanceof Error ? err.message : 'Error de connexió';
      return {
        ...local,
        mode: 'local',
        warning: `No s’ha pogut connectar a Supabase (${message}). Comprova les claus o executa el SQL actualitzat. S’està mostrant el mode local.`,
      };
    }
  }

  return {
    ...readLocalLibrary(),
    mode: 'local',
  };
}

// ============================================================================
// GESTIÓ D'USUARIS (REGISTRE, LOGIN, LLISTAT, RESTABLIMENT, ELIMINACIÓ)
// ============================================================================
export async function registerUser(
  username: string,
  password: string,
  mode: StorageMode
): Promise<AppUser> {
  const cleanUsername = username.trim();
  if (cleanUsername.length < 3) {
    throw new Error('El nom d’usuari ha de tenir com a mínim 3 caràcters.');
  }
  if (cleanUsername.length > 32) {
    throw new Error('El nom d’usuari no pot superar els 32 caràcters.');
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(cleanUsername)) {
    throw new Error('El nom d’usuari només pot contenir lletres, números, _, . o -.');
  }
  if (cleanUsername.toLowerCase() === 'codesave' || cleanUsername.toLowerCase() === 'codeteca') {
    throw new Error('Aquest nom d’usuari està reservat.');
  }
  if (password.length < 4) {
    throw new Error('La contrasenya ha de tenir com a mínim 4 caràcters.');
  }

  const passwordHash = await hashPassword(password);

  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const existing = await client
      .from('users')
      .select('id, username')
      .ilike('username', cleanUsername)
      .maybeSingle();

    if (existing.data) {
      throw new Error('Aquest nom d’usuari ja està registrat.');
    }

    const { data, error } = await client
      .from('users')
      .insert({ username: cleanUsername, password_hash: passwordHash })
      .select()
      .single();

    if (error || !data) {
      if (error?.code === '23505') {
        throw new Error('Aquest nom d’usuari ja està registrat.');
      }
      throw new Error(error?.message || 'No s’ha pogut crear el compte a Supabase.');
    }

    return toPublicUser(data as unknown as StoredUser);
  }

  const users = readLocalUsers();
  const duplicate = users.some(
    (u) => u.username.toLowerCase() === cleanUsername.toLowerCase()
  );
  if (duplicate) {
    throw new Error('Aquest nom d’usuari ja està registrat.');
  }

  const created: StoredUser = {
    id: generateId(),
    username: cleanUsername,
    password_hash: passwordHash,
    created_at: new Date().toISOString(),
  };
  writeLocalUsers([...users, created]);
  return toPublicUser(created);
}

export async function loginUser(
  username: string,
  password: string,
  mode: StorageMode
): Promise<AppUser> {
  const cleanUsername = username.trim();
  if (!cleanUsername || !password) {
    throw new Error('Introdueix el nom d’usuari i la contrasenya.');
  }

  let found: StoredUser | null = null;

  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const { data, error } = await client
      .from('users')
      .select('*')
      .ilike('username', cleanUsername)
      .maybeSingle();

    if (error) {
      throw new Error(error.message || 'Error en consultar el compte.');
    }
    found = (data as unknown as StoredUser) || null;
  } else {
    const users = readLocalUsers();
    found =
      users.find((u) => u.username.toLowerCase() === cleanUsername.toLowerCase()) || null;
  }

  if (!found) {
    throw new Error('Usuari o contrasenya incorrectes.');
  }

  const valid = await verifyPassword(password, found.password_hash);
  if (!valid) {
    throw new Error('Usuari o contrasenya incorrectes.');
  }

  return toPublicUser(found);
}

export async function listUsers(mode: StorageMode): Promise<AppUser[]> {
  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const { data, error } = await client
      .from('users')
      .select('id, username, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message || 'No s’han pogut carregar els usuaris.');
    }
    return ((data as AppUser[]) || []).map((u) => ({
      id: u.id,
      username: u.username,
      created_at: u.created_at,
    }));
  }

  return readLocalUsers()
    .map(toPublicUser)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function resetUserPassword(
  userId: string,
  newPassword: string,
  mode: StorageMode
): Promise<void> {
  if (newPassword.length < 4) {
    throw new Error('La nova contrasenya ha de tenir com a mínim 4 caràcters.');
  }

  const passwordHash = await hashPassword(newPassword);

  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const { error } = await client
      .from('users')
      .update({ password_hash: passwordHash })
      .eq('id', userId)
      .select()
      .single();

    if (error) {
      throw new Error(error.message || 'No s’ha pogut restablir la contrasenya.');
    }
    return;
  }

  const users = readLocalUsers();
  const updated = users.map((u) =>
    u.id === userId ? { ...u, password_hash: passwordHash } : u
  );
  writeLocalUsers(updated);
}

export async function deleteUserAccount(userId: string, mode: StorageMode): Promise<void> {
  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    // Els snippets amb user_id associat s'eliminen per ON DELETE CASCADE
    const { error } = await client.from('users').delete().eq('id', userId);
    if (error) {
      throw new Error(error.message || 'No s’ha pogut eliminar el compte.');
    }
    return;
  }

  const users = readLocalUsers();
  const { snippets } = readLocalLibrary();
  writeLocalUsers(users.filter((u) => u.id !== userId));
  writeLocalSnippets(snippets.filter((s) => s.user_id !== userId));
}

// ============================================================================
// GESTIÓ DE CARPETES
// ============================================================================
export async function createFolder(
  name: string,
  extension: string,
  mode: StorageMode
): Promise<Folder> {
  const cleanName = name.trim();
  const cleanExt = normalizeExtension(extension || inferExtensionFromName(cleanName));
  if (!cleanName) throw new Error('El nom de la carpeta és obligatori.');

  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const { data, error } = await client
      .from('folders')
      .insert({ name: cleanName, extension: cleanExt })
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'No s’ha pogut crear la carpeta a Supabase.');
    }
    return normalizeFolder(data as unknown as Folder);
  }

  const { folders } = readLocalLibrary();
  const folder: Folder = {
    id: generateId(),
    name: cleanName,
    extension: cleanExt,
    created_at: new Date().toISOString(),
  };
  writeLocalFolders([...folders, folder]);
  return folder;
}

export async function updateFolder(
  id: string,
  name: string,
  extension: string,
  mode: StorageMode
): Promise<Folder> {
  const cleanName = name.trim();
  const cleanExt = normalizeExtension(extension || inferExtensionFromName(cleanName));
  if (!cleanName) throw new Error('El nom de la carpeta és obligatori.');

  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const { data, error } = await client
      .from('folders')
      .update({ name: cleanName, extension: cleanExt })
      .eq('id', id)
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'No s’ha pogut actualitzar la carpeta.');
    }
    return normalizeFolder(data as unknown as Folder);
  }

  const { folders } = readLocalLibrary();
  const updated = folders.map((f) =>
    f.id === id ? { ...f, name: cleanName, extension: cleanExt } : f
  );
  writeLocalFolders(updated);
  const found = updated.find((f) => f.id === id);
  if (!found) throw new Error('No s’ha trobat la carpeta.');
  return found;
}

export async function deleteFolder(id: string, mode: StorageMode): Promise<void> {
  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const { error } = await client.from('folders').delete().eq('id', id);
    if (error) {
      throw new Error(error.message || 'No s’ha pogut eliminar la carpeta.');
    }
    return;
  }

  const { folders, snippets } = readLocalLibrary();
  writeLocalFolders(folders.filter((f) => f.id !== id));
  writeLocalSnippets(snippets.filter((s) => s.folder_id !== id));
}

// ============================================================================
// GESTIÓ DE FRAGMENTS (SNIPPETS)
// ============================================================================
export interface SnippetInput {
  title: string;
  description: string;
  code: string;
  folder_id: string;
  is_public: boolean;
  author_username: string;
  user_id: string | null;
}

export async function createSnippet(input: SnippetInput, mode: StorageMode): Promise<Snippet> {
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description.trim() || null;
  if (!cleanTitle) throw new Error('El títol del codi és obligatori.');
  if (!input.code.trim()) throw new Error('El contingut del codi és obligatori.');
  if (!input.folder_id) throw new Error('Selecciona una carpeta/llenguatge.');

  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const { data, error } = await client
      .from('snippets')
      .insert({
        title: cleanTitle,
        description: cleanDescription,
        code: input.code,
        folder_id: input.folder_id,
        author_username: input.author_username,
        user_id: input.user_id,
        is_public: input.is_public,
      })
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'No s’ha pogut desar el fragment a Supabase.');
    }
    return normalizeSnippet(data as unknown as Snippet);
  }

  const { snippets } = readLocalLibrary();
  const snippet: Snippet = {
    id: generateId(),
    title: cleanTitle,
    description: cleanDescription,
    code: input.code,
    folder_id: input.folder_id,
    author_username: input.author_username,
    user_id: input.user_id,
    is_public: input.is_public,
    created_at: new Date().toISOString(),
  };
  writeLocalSnippets([snippet, ...snippets]);
  return snippet;
}

export async function updateSnippet(
  id: string,
  input: Pick<SnippetInput, 'title' | 'description' | 'code' | 'folder_id' | 'is_public'>,
  mode: StorageMode
): Promise<Snippet> {
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description.trim() || null;
  if (!cleanTitle) throw new Error('El títol del codi és obligatori.');
  if (!input.code.trim()) throw new Error('El contingut del codi és obligatori.');
  if (!input.folder_id) throw new Error('Selecciona una carpeta/llenguatge.');

  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const { data, error } = await client
      .from('snippets')
      .update({
        title: cleanTitle,
        description: cleanDescription,
        code: input.code,
        folder_id: input.folder_id,
        is_public: input.is_public,
      })
      .eq('id', id)
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'No s’ha pogut actualitzar el fragment.');
    }
    return normalizeSnippet(data as unknown as Snippet);
  }

  const { snippets } = readLocalLibrary();
  const updated = snippets.map((s) =>
    s.id === id
      ? {
          ...s,
          title: cleanTitle,
          description: cleanDescription,
          code: input.code,
          folder_id: input.folder_id,
          is_public: input.is_public,
        }
      : s
  );
  writeLocalSnippets(updated);
  const found = updated.find((s) => s.id === id);
  if (!found) throw new Error('No s’ha trobat el fragment de codi.');
  return found;
}

export async function deleteSnippet(id: string, mode: StorageMode): Promise<void> {
  if (mode === 'supabase') {
    const client = getSupabaseClient();
    if (!client) throw new Error('Client Supabase no disponible.');

    const { error } = await client.from('snippets').delete().eq('id', id);
    if (error) {
      throw new Error(error.message || 'No s’ha pogut eliminar el fragment.');
    }
    return;
  }

  const { snippets } = readLocalLibrary();
  writeLocalSnippets(snippets.filter((s) => s.id !== id));
}

// ============================================================================
// MISSATGES DE SUPORT LOCALS (FALLBACK QUAN NO HI HA CLAUS D'EMAILJS)
// ============================================================================
export function loadLocalSupportMessages(): SupportMessage[] {
  try {
    const raw = localStorage.getItem(MESSAGES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalSupportMessage(username: string, message: string): SupportMessage {
  const created: SupportMessage = {
    id: generateId(),
    username: username.trim(),
    message: message.trim(),
    created_at: new Date().toISOString(),
  };
  const current = loadLocalSupportMessages();
  localStorage.setItem(MESSAGES_KEY, JSON.stringify([created, ...current]));
  return created;
}

export function deleteLocalSupportMessage(id: string): SupportMessage[] {
  const updated = loadLocalSupportMessages().filter((m) => m.id !== id);
  localStorage.setItem(MESSAGES_KEY, JSON.stringify(updated));
  return updated;
}
