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
import {
  getSupabaseClient,
  isSupabaseConfigured,
  waitForSupabaseClient,
} from './supabaseConfig';

// Només s'usa localStorage com a bústia temporal dels missatges de suport
// mentre no hi hagi claus configurades per a EmailJS.
const MESSAGES_KEY = 'codeteca_support_messages_v1';

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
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
    is_public: typeof raw.is_public === 'boolean' ? raw.is_public : false,
    created_at: raw.created_at || new Date().toISOString(),
  };
}

function toPublicUser(user: StoredUser): AppUser {
  return {
    id: user.id,
    username: user.username,
    created_at: user.created_at,
  };
}

async function requireSupabaseClient() {
  if (!isSupabaseConfigured()) {
    throw new Error('Falten les credencials de Supabase (SUPABASE_URL i SUPABASE_ANON_KEY).');
  }
  const client = getSupabaseClient() || (await waitForSupabaseClient(3000));
  if (!client) {
    throw new Error(
      'No s’ha pogut carregar la llibreria oficial de Supabase des del CDN. Comprova la connexió a Internet i torna-ho a intentar.'
    );
  }
  return client;
}

// ============================================================================
// CÀRREGA INICIAL DES DE SUPABASE (ZERO FALLBACK A LOCALSTORAGE)
// ============================================================================
export async function loadLibrary(): Promise<LibraryData> {
  const client = await requireSupabaseClient();

  const [foldersRes, snippetsRes] = await Promise.all([
    client.from('folders').select('*').order('created_at', { ascending: true }),
    client.from('snippets').select('*').order('created_at', { ascending: false }),
  ]);

  if (foldersRes.error) {
    throw new Error(`Error en llegir la taula folders: ${foldersRes.error.message}`);
  }
  if (snippetsRes.error) {
    throw new Error(`Error en llegir la taula snippets: ${snippetsRes.error.message}`);
  }

  const folders = (
    (foldersRes.data as Array<Partial<Folder> & { id: string; name: string }>) || []
  ).map(normalizeFolder);
  const snippets = (
    (snippetsRes.data as Array<
      Partial<Snippet> & { id: string; title: string; code: string; folder_id: string }
    >) || []
  ).map(normalizeSnippet);

  return {
    folders,
    snippets,
    mode: 'supabase',
  };
}

// ============================================================================
// CÀRREGA OPCIONAL D'EXEMPLES INICIALS A SUPABASE (NOMÉS ADMIN)
// ============================================================================
export interface SeedResult {
  folders: Folder[];
  snippets: Snippet[];
  createdFoldersCount: number;
  createdSnippetsCount: number;
}

export async function seedDefaultDataToSupabase(): Promise<SeedResult> {
  const client = await requireSupabaseClient();
  const current = await loadLibrary();

  const folderByName = new Map<string, Folder>();
  for (const folder of current.folders) {
    folderByName.set(folder.name.trim().toLowerCase(), folder);
  }

  let createdFoldersCount = 0;
  for (const seedFolder of SEED_FOLDERS) {
    const key = seedFolder.name.trim().toLowerCase();
    if (!folderByName.has(key)) {
      const { data, error } = await client
        .from('folders')
        .insert({ name: seedFolder.name, extension: seedFolder.extension })
        .select()
        .single();

      if (error || !data) {
        throw new Error(error?.message || `No s’ha pogut crear la carpeta «${seedFolder.name}».`);
      }
      const created = normalizeFolder(data as unknown as Folder);
      folderByName.set(key, created);
      createdFoldersCount++;
    }
  }

  // Mapejar IDs de seed -> IDs reals de Supabase
  const seedFolderIdToRealId = new Map<string, string>();
  for (const seedFolder of SEED_FOLDERS) {
    const real = folderByName.get(seedFolder.name.trim().toLowerCase());
    if (real) {
      seedFolderIdToRealId.set(seedFolder.id, real.id);
    }
  }

  const existingSnippetKeys = new Set(
    current.snippets.map((s) => `${s.folder_id}::${s.title.trim().toLowerCase()}`)
  );

  let createdSnippetsCount = 0;
  for (const seedSnippet of SEED_SNIPPETS) {
    const realFolderId = seedFolderIdToRealId.get(seedSnippet.folder_id);
    if (!realFolderId) continue;
    const dedupeKey = `${realFolderId}::${seedSnippet.title.trim().toLowerCase()}`;
    if (existingSnippetKeys.has(dedupeKey)) continue;

    const { error } = await client
      .from('snippets')
      .insert({
        title: seedSnippet.title,
        description: seedSnippet.description,
        code: seedSnippet.code,
        folder_id: realFolderId,
        author_username: 'CodeSave',
        user_id: null,
        is_public: true,
      })
      .select()
      .single();

    if (error) {
      throw new Error(error.message || `No s’ha pogut inserir «${seedSnippet.title}».`);
    }
    existingSnippetKeys.add(dedupeKey);
    createdSnippetsCount++;
  }

  const refreshed = await loadLibrary();
  return {
    folders: refreshed.folders,
    snippets: refreshed.snippets,
    createdFoldersCount,
    createdSnippetsCount,
  };
}

// ============================================================================
// GESTIÓ D'USUARIS A SUPABASE (TAULA public.users)
// ============================================================================
export async function registerUser(
  username: string,
  password: string,
  _mode: StorageMode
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

  const client = await requireSupabaseClient();
  const passwordHash = await hashPassword(password);

  const existing = await client
    .from('users')
    .select('id, username')
    .ilike('username', escapeLikePattern(cleanUsername))
    .maybeSingle();

  if (existing.error) {
    throw new Error(existing.error.message || 'No s’ha pogut comprovar el nom d’usuari.');
  }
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

export async function loginUser(
  username: string,
  password: string,
  _mode: StorageMode
): Promise<AppUser> {
  const cleanUsername = username.trim();
  if (!cleanUsername || !password) {
    throw new Error('Introdueix el nom d’usuari i la contrasenya.');
  }

  const client = await requireSupabaseClient();
  const { data, error } = await client
    .from('users')
    .select('*')
    .ilike('username', escapeLikePattern(cleanUsername))
    .maybeSingle();

  if (error) {
    throw new Error(error.message || 'Error en consultar el compte a Supabase.');
  }

  const found = (data as unknown as StoredUser) || null;
  if (!found) {
    throw new Error('Usuari o contrasenya incorrectes.');
  }

  const valid = await verifyPassword(password, found.password_hash);
  if (!valid) {
    throw new Error('Usuari o contrasenya incorrectes.');
  }

  return toPublicUser(found);
}

export async function listUsers(_mode: StorageMode): Promise<AppUser[]> {
  const client = await requireSupabaseClient();
  const { data, error } = await client
    .from('users')
    .select('id, username, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message || 'No s’han pogut carregar els usuaris de Supabase.');
  }

  return ((data as AppUser[]) || []).map((u) => ({
    id: u.id,
    username: u.username,
    created_at: u.created_at,
  }));
}

export async function resetUserPassword(
  userId: string,
  newPassword: string,
  _mode: StorageMode
): Promise<void> {
  if (newPassword.length < 4) {
    throw new Error('La nova contrasenya ha de tenir com a mínim 4 caràcters.');
  }

  const client = await requireSupabaseClient();
  const passwordHash = await hashPassword(newPassword);

  const { error } = await client
    .from('users')
    .update({ password_hash: passwordHash })
    .eq('id', userId)
    .select()
    .single();

  if (error) {
    throw new Error(error.message || 'No s’ha pogut restablir la contrasenya a Supabase.');
  }
}

export async function deleteUserAccount(userId: string, _mode: StorageMode): Promise<void> {
  const client = await requireSupabaseClient();
  const { error } = await client.from('users').delete().eq('id', userId);
  if (error) {
    throw new Error(error.message || 'No s’ha pogut eliminar el compte a Supabase.');
  }
}

// ============================================================================
// GESTIÓ DE CARPETES A SUPABASE (TAULA public.folders)
// ============================================================================
export async function createFolder(
  name: string,
  extension: string,
  _mode: StorageMode
): Promise<Folder> {
  const cleanName = name.trim();
  const cleanExt = normalizeExtension(extension || inferExtensionFromName(cleanName));
  if (!cleanName) throw new Error('El nom de la carpeta és obligatori.');

  const client = await requireSupabaseClient();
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

export async function updateFolder(
  id: string,
  name: string,
  extension: string,
  _mode: StorageMode
): Promise<Folder> {
  const cleanName = name.trim();
  const cleanExt = normalizeExtension(extension || inferExtensionFromName(cleanName));
  if (!cleanName) throw new Error('El nom de la carpeta és obligatori.');

  const client = await requireSupabaseClient();
  const { data, error } = await client
    .from('folders')
    .update({ name: cleanName, extension: cleanExt })
    .eq('id', id)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'No s’ha pogut actualitzar la carpeta a Supabase.');
  }
  return normalizeFolder(data as unknown as Folder);
}

export async function deleteFolder(id: string, _mode: StorageMode): Promise<void> {
  const client = await requireSupabaseClient();
  const { error } = await client.from('folders').delete().eq('id', id);
  if (error) {
    throw new Error(error.message || 'No s’ha pogut eliminar la carpeta a Supabase.');
  }
}

// ============================================================================
// GESTIÓ DE FRAGMENTS A SUPABASE (TAULA public.snippets)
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

export async function createSnippet(input: SnippetInput, _mode: StorageMode): Promise<Snippet> {
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description.trim() || null;
  if (!cleanTitle) throw new Error('El títol del codi és obligatori.');
  if (!input.code.trim()) throw new Error('El contingut del codi és obligatori.');
  if (!input.folder_id) throw new Error('Selecciona una carpeta/llenguatge.');

  const client = await requireSupabaseClient();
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

export async function updateSnippet(
  id: string,
  input: Pick<SnippetInput, 'title' | 'description' | 'code' | 'folder_id' | 'is_public'>,
  _mode: StorageMode
): Promise<Snippet> {
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description.trim() || null;
  if (!cleanTitle) throw new Error('El títol del codi és obligatori.');
  if (!input.code.trim()) throw new Error('El contingut del codi és obligatori.');
  if (!input.folder_id) throw new Error('Selecciona una carpeta/llenguatge.');

  const client = await requireSupabaseClient();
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
    throw new Error(error?.message || 'No s’ha pogut actualitzar el fragment a Supabase.');
  }
  return normalizeSnippet(data as unknown as Snippet);
}

export async function deleteSnippet(id: string, _mode: StorageMode): Promise<void> {
  const client = await requireSupabaseClient();
  const { error } = await client.from('snippets').delete().eq('id', id);
  if (error) {
    throw new Error(error.message || 'No s’ha pogut eliminar el fragment a Supabase.');
  }
}

// ============================================================================
// MISSATGES DE SUPORT LOCALS (NOMÉS RESERVA PER A EMAILJS SENSE CLAUS)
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
