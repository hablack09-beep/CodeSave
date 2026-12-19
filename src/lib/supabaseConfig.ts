import type { SupabaseClientInstance } from '../types/snippet';

export const SUPPORT_DESTINATION_EMAIL = 'hablackplus@gmail.com';

function isPlaceholder(value: string): boolean {
  if (!value) return true;
  const lower = value.toLowerCase();
  return (
    lower.includes('your_') ||
    lower.includes('my_supabase') ||
    lower.includes('la_teva_') ||
    lower.includes('el_teu_') ||
    lower.includes('example.supabase')
  );
}

function resolveSupabaseUrl(): string {
  return (SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL || '').trim();
}

function resolveSupabaseAnonKey(): string {
  return (SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
}

function resolveEmailJsPublicKey(): string {
  return (EMAILJS_PUBLIC_KEY || import.meta.env.VITE_EMAILJS_PUBLIC_KEY || '').trim();
}

function resolveEmailJsServiceId(): string {
  return (EMAILJS_SERVICE_ID || import.meta.env.VITE_EMAILJS_SERVICE_ID || '').trim();
}

function resolveEmailJsTemplateId(): string {
  return (EMAILJS_TEMPLATE_ID || import.meta.env.VITE_EMAILJS_TEMPLATE_ID || '').trim();
}

export function isSupabaseConfigured(): boolean {
  const url = resolveSupabaseUrl();
  const key = resolveSupabaseAnonKey();
  return !isPlaceholder(url) && !isPlaceholder(key) && url.startsWith('http');
}

export function getSupabaseDisplayUrl(): string {
  return isSupabaseConfigured() ? resolveSupabaseUrl() : '';
}

export function isEmailJsConfigured(): boolean {
  const pub = resolveEmailJsPublicKey();
  const svc = resolveEmailJsServiceId();
  const tpl = resolveEmailJsTemplateId();
  return !isPlaceholder(pub) && !isPlaceholder(svc) && !isPlaceholder(tpl);
}

let cachedClient: SupabaseClientInstance | null = null;
let emailJsInitialized = false;

export function getSupabaseClient(): SupabaseClientInstance | null {
  if (!isSupabaseConfigured()) return null;
  if (cachedClient) return cachedClient;

  if (typeof window !== 'undefined' && window.supabase?.createClient) {
    cachedClient = window.supabase.createClient(resolveSupabaseUrl(), resolveSupabaseAnonKey());
    return cachedClient;
  }

  return null;
}

export async function waitForSupabaseClient(
  timeoutMs = 3000
): Promise<SupabaseClientInstance | null> {
  const immediate = getSupabaseClient();
  if (immediate) return immediate;

  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    const client = getSupabaseClient();
    if (client) return client;
  }

  return null;
}

async function waitForEmailJsClient(timeoutMs = 3000) {
  if (typeof window !== 'undefined' && window.emailjs?.send) {
    return window.emailjs;
  }

  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    await new Promise((resolve) => window.setTimeout(resolve, 100));
    if (typeof window !== 'undefined' && window.emailjs?.send) {
      return window.emailjs;
    }
  }

  return null;
}

export async function sendSupportEmailViaEmailJs(
  username: string,
  message: string
): Promise<'emailjs'> {
  const cleanUsername = username.trim();
  const cleanMessage = message.trim();

  if (!cleanUsername) {
    throw new Error('Introdueix el teu nom d’usuari.');
  }
  if (!cleanMessage) {
    throw new Error('Escriu el missatge o enganxa el codi que vols enviar.');
  }

  if (!isEmailJsConfigured()) {
    throw new Error('El servei de correu EmailJS no està configurat correctament.');
  }

  const emailjs = await waitForEmailJsClient();
  if (!emailjs?.send) {
    throw new Error(
      'No s’ha pogut carregar el servei EmailJS. Comprova la connexió a internet i torna-ho a provar.'
    );
  }

  const publicKey = resolveEmailJsPublicKey();
  if (!emailJsInitialized && typeof emailjs.init === 'function') {
    emailjs.init({ publicKey });
    emailJsInitialized = true;
  }

  await emailjs.send(
    resolveEmailJsServiceId(),
    resolveEmailJsTemplateId(),
    {
      username: cleanUsername,
      message: cleanMessage,
    },
    publicKey
  );

  return 'emailjs';
}

/**
 * Script SQL complet actualitzat per executar a Supabase (SQL Editor → New Query).
 * Crea/actualitza les taules `users`, `folders` (amb `extension`) i `snippets`
 * (amb `author_username`, `user_id` i `is_public`), els índexs, RLS i carpetes inicials.
 */
export const SUPABASE_SETUP_SQL = `-- 1. Activar l'extensió per generar UUIDs
create extension if not exists "pgcrypto";

-- 2. Taula d'usuaris (registre sense correu electrònic, contrasenya xifrada PBKDF2)
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- 3. Taula de carpetes / llenguatges amb extensió d'arxiu
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  extension text not null default '.txt',
  created_at timestamptz not null default now()
);

-- Si ja tenies la taula folders creada, afegeix la columna extension:
alter table public.folders
  add column if not exists extension text not null default '.txt';

-- 4. Taula de fragments de codi (amb autoria, referència d'usuari i privacitat)
create table if not exists public.snippets (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  code text not null,
  folder_id uuid not null references public.folders(id) on delete cascade,
  author_username text not null default 'CodeSave',
  user_id uuid references public.users(id) on delete cascade,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

-- Si ja tenies la taula snippets creada, afegeix les columnes noves:
alter table public.snippets
  add column if not exists author_username text not null default 'CodeSave';
alter table public.snippets
  add column if not exists user_id uuid references public.users(id) on delete cascade;
alter table public.snippets
  add column if not exists is_public boolean not null default false;

-- 5. Índexs per millorar la cerca, els filtres i "Els meus projectes"
create index if not exists idx_users_username on public.users(lower(username));
create index if not exists idx_snippets_folder_id on public.snippets(folder_id);
create index if not exists idx_snippets_user_id on public.snippets(user_id);
create index if not exists idx_snippets_is_public on public.snippets(is_public);
create index if not exists idx_snippets_created_at on public.snippets(created_at desc);

-- 6. Activar Row Level Security (RLS)
alter table public.users enable row level security;
alter table public.folders enable row level security;
alter table public.snippets enable row level security;

-- 7. Polítiques inicials per treballar amb la anon key des del client
-- Nota: Per a producció pública amb dades sensibles, migra l'autenticació a
-- Supabase Auth i restringeix aquestes polítiques amb auth.uid().
drop policy if exists "Gestió users" on public.users;
create policy "Gestió users"
  on public.users for all using (true) with check (true);

drop policy if exists "Lectura pública folders" on public.folders;
create policy "Lectura pública folders"
  on public.folders for select using (true);

drop policy if exists "Gestió folders" on public.folders;
create policy "Gestió folders"
  on public.folders for all using (true) with check (true);

drop policy if exists "Lectura pública snippets" on public.snippets;
create policy "Lectura pública snippets"
  on public.snippets for select using (true);

drop policy if exists "Gestió snippets" on public.snippets;
create policy "Gestió snippets"
  on public.snippets for all using (true) with check (true);

-- 8. Carpetes per defecte amb la seva extensió d'arxiu
insert into public.folders (name, extension) values
  ('Python', '.py'),
  ('OpenJSCAD', '.jscad'),
  ('HTML', '.html'),
  ('C++', '.cpp')
on conflict (name) do update
  set extension = excluded.extension;`;

// ============================================================================
// CONFIGURACIÓ DE SUPABASE I EMAILJS
// Credencials reals connectades a Supabase i EmailJS (enviament a Gmail).
// ============================================================================
export const SUPABASE_URL = 'https://hzfmqxavtwhdmtujxyfg.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_98X0UAE_amstY2DhHYcM5w_NDdDaTju';
export const EMAILJS_PUBLIC_KEY = '6i6PPCDdD4LlaV73D';
export const EMAILJS_SERVICE_ID = 'service_p2diqcb';
export const EMAILJS_TEMPLATE_ID = 'template_0jcqaaj';
