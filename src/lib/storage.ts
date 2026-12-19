import { SEED_FOLDERS, SEED_SNIPPETS } from '../data/seedData';
import type {
  AppUser,
  Folder,
  LibraryData,
  ProjectFile,
  Snippet,
  StorageMode,
  StoredUser,
  SupportMessage,
} from '../types/snippet';
import { parseStoredProjectCode, serializeProjectCode } from './projectFiles';
import { hashPassword, verifyPassword } from './crypto';
import {
  getExtensionForLanguage,
  inferExtensionFromName,
  normalizeExtension,
  normalizeLanguageLabel,
} from './formatters';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  waitForSupabaseClient,
} from './supabaseConfig';

// Només s'usa localStorage com a bústia temporal dels missatges de suport antics
const MESSAGES_KEY = 'codeteca_support_messages_v1';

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
    user_id: raw.user_id ?? null,
    parent_id: raw.parent_id ?? null,
    created_at: raw.created_at || new Date().toISOString(),
  };
}

function normalizeSnippet(
  raw: Partial<Snippet> & { id: string; title: string; code: string },
  foldersById: Record<string, Folder> = {}
): Snippet {
  const rawAuthor = raw.author_username?.trim() || 'CodeSave';
  const normalizedAuthor =
    rawAuthor === 'Codeteca' && (raw.user_id ?? null) === null ? 'CodeSave' : rawAuthor;
  const folderId = raw.folder_id ?? null;
  const fallbackFolderName = folderId ? foldersById[folderId]?.name || null : null;
  const normalizedLanguage = normalizeLanguageLabel(raw.language, fallbackFolderName);
  const parsedProject = parseStoredProjectCode(raw.code, normalizedLanguage);
  return {
    id: raw.id,
    title: raw.title,
    description: raw.description ?? null,
    code: parsedProject.mainCode,
    main_filename: parsedProject.mainFilename,
    extra_files: parsedProject.extraFiles,
    folder_id: folderId,
    language: normalizedLanguage,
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

  const foldersById: Record<string, Folder> = {};
  for (const f of folders) {
    foldersById[f.id] = f;
  }

  const snippets = (
    (snippetsRes.data as Array<Partial<Snippet> & { id: string; title: string; code: string }>) ||
    []
  ).map((raw) => normalizeSnippet(raw, foldersById));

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

  const globalFolderByName = new Map<string, Folder>();
  for (const folder of current.folders) {
    if (folder.user_id === null) {
      globalFolderByName.set(folder.name.trim().toLowerCase(), folder);
    }
  }

  let createdFoldersCount = 0;
  for (const seedFolder of SEED_FOLDERS) {
    const key = seedFolder.name.trim().toLowerCase();
    if (!globalFolderByName.has(key)) {
      const { data, error } = await client
        .from('folders')
        .insert({
          name: seedFolder.name,
          extension: seedFolder.extension,
          user_id: null,
          parent_id: null,
        })
        .select()
        .single();

      if (error || !data) {
        throw new Error(error?.message || `No s’ha pogut crear la carpeta «${seedFolder.name}».`);
      }
      const created = normalizeFolder(data as unknown as Folder);
      globalFolderByName.set(key, created);
      createdFoldersCount++;
    }
  }

  // Mapejar IDs de seed -> IDs reals de Supabase
  const seedFolderIdToReal = new Map<string, Folder>();
  for (const seedFolder of SEED_FOLDERS) {
    const real = globalFolderByName.get(seedFolder.name.trim().toLowerCase());
    if (real) {
      seedFolderIdToReal.set(seedFolder.id, real);
    }
  }

  const existingSnippetKeys = new Set(
    current.snippets.map((s) => `${s.folder_id || 'root'}::${s.title.trim().toLowerCase()}`)
  );

  let createdSnippetsCount = 0;
  for (const seedSnippet of SEED_SNIPPETS) {
    if (!seedSnippet.folder_id) continue;
    const realFolder = seedFolderIdToReal.get(seedSnippet.folder_id);
    if (!realFolder) continue;
    const dedupeKey = `${realFolder.id}::${seedSnippet.title.trim().toLowerCase()}`;
    if (existingSnippetKeys.has(dedupeKey)) continue;

    const { error } = await client
      .from('snippets')
      .insert({
        title: seedSnippet.title,
        description: seedSnippet.description,
        code: seedSnippet.code,
        folder_id: realFolder.id,
        language: normalizeLanguageLabel(null, realFolder.name),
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
// GESTIÓ DE CARPETES I SUBCARPETES A SUPABASE (TAULA public.folders)
// ============================================================================
export interface FolderOptions {
  user_id?: string | null;
  parent_id?: string | null;
}

export async function createFolder(
  name: string,
  extension: string,
  _mode: StorageMode,
  options?: FolderOptions
): Promise<Folder> {
  const cleanName = name.trim();
  const cleanExt = normalizeExtension(extension || inferExtensionFromName(cleanName));
  if (!cleanName) throw new Error('El nom de la carpeta és obligatori.');

  const client = await requireSupabaseClient();
  const { data, error } = await client
    .from('folders')
    .insert({
      name: cleanName,
      extension: cleanExt,
      user_id: options?.user_id ?? null,
      parent_id: options?.parent_id ?? null,
    })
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
  _mode: StorageMode,
  options?: { parent_id?: string | null }
): Promise<Folder> {
  const cleanName = name.trim();
  const cleanExt = normalizeExtension(extension || inferExtensionFromName(cleanName));
  if (!cleanName) throw new Error('El nom de la carpeta és obligatori.');

  const payload: Record<string, unknown> = {
    name: cleanName,
    extension: cleanExt,
  };
  if (options && 'parent_id' in options) {
    payload.parent_id = options.parent_id ?? null;
  }

  const client = await requireSupabaseClient();
  const { data, error } = await client
    .from('folders')
    .update(payload)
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
  main_filename?: string;
  extra_files?: ProjectFile[];
  folder_id: string | null;
  language: string;
  is_public: boolean;
  author_username: string;
  user_id: string | null;
}

export async function createSnippet(
  input: SnippetInput,
  _mode: StorageMode,
  foldersById: Record<string, Folder> = {}
): Promise<Snippet> {
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description.trim() || null;
  const cleanLanguage = normalizeLanguageLabel(
    input.language,
    input.folder_id ? foldersById[input.folder_id]?.name : null
  );
  if (!cleanTitle) throw new Error('El títol del codi és obligatori.');
  if (!input.code.trim()) throw new Error('El contingut del codi és obligatori.');

  const serializedCode = serializeProjectCode(
    input.main_filename || '',
    input.code,
    input.extra_files || [],
    cleanLanguage
  );

  const client = await requireSupabaseClient();
  const { data, error } = await client
    .from('snippets')
    .insert({
      title: cleanTitle,
      description: cleanDescription,
      code: serializedCode,
      folder_id: input.folder_id || null,
      language: cleanLanguage,
      author_username: input.author_username,
      user_id: input.user_id,
      is_public: input.is_public,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'No s’ha pogut desar el fragment a Supabase.');
  }
  return normalizeSnippet(data as unknown as Snippet, foldersById);
}

export async function updateSnippet(
  id: string,
  input: Pick<
    SnippetInput,
    'title' | 'description' | 'code' | 'main_filename' | 'extra_files' | 'folder_id' | 'language' | 'is_public'
  >,
  _mode: StorageMode,
  foldersById: Record<string, Folder> = {}
): Promise<Snippet> {
  const cleanTitle = input.title.trim();
  const cleanDescription = input.description.trim() || null;
  const cleanLanguage = normalizeLanguageLabel(
    input.language,
    input.folder_id ? foldersById[input.folder_id]?.name : null
  );
  if (!cleanTitle) throw new Error('El títol del codi és obligatori.');
  if (!input.code.trim()) throw new Error('El contingut del codi és obligatori.');

  const serializedCode = serializeProjectCode(
    input.main_filename || '',
    input.code,
    input.extra_files || [],
    cleanLanguage
  );

  const client = await requireSupabaseClient();
  const { data, error } = await client
    .from('snippets')
    .update({
      title: cleanTitle,
      description: cleanDescription,
      code: serializedCode,
      folder_id: input.folder_id || null,
      language: cleanLanguage,
      is_public: input.is_public,
    })
    .eq('id', id)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'No s’ha pogut actualitzar el fragment a Supabase.');
  }
  return normalizeSnippet(data as unknown as Snippet, foldersById);
}

export async function moveSnippetToFolder(
  id: string,
  folderId: string | null,
  foldersById: Record<string, Folder> = {}
): Promise<Snippet> {
  const client = await requireSupabaseClient();
  const { data, error } = await client
    .from('snippets')
    .update({ folder_id: folderId || null })
    .eq('id', id)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'No s’ha pogut moure el fragment de carpeta.');
  }
  return normalizeSnippet(data as unknown as Snippet, foldersById);
}

export async function deleteSnippet(id: string, _mode: StorageMode): Promise<void> {
  const client = await requireSupabaseClient();
  const { error } = await client.from('snippets').delete().eq('id', id);
  if (error) {
    throw new Error(error.message || 'No s’ha pogut eliminar el fragment a Supabase.');
  }
}

export function resolveSnippetExtension(snippet: Snippet): string {
  return getExtensionForLanguage(snippet.language);
}

// ============================================================================
// MISSATGES DE SUPORT LOCALS (NOMÉS PER A CONSULTA D'ANTICS REGISTRES ADMIN)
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

export function deleteLocalSupportMessage(id: string): SupportMessage[] {
  const updated = loadLocalSupportMessages().filter((m) => m.id !== id);
  localStorage.setItem(MESSAGES_KEY, JSON.stringify(updated));
  return updated;
}
