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

// ============================================================================
// CONFIGURACIÓ DE SUPABASE I EMAILJS
// Credencials reals connectades a Supabase i EmailJS (enviament a Gmail).
// ============================================================================
export const SUPABASE_URL = 'https://hzfmqxavtwhdmtujxyfg.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_98X0UAE_amstY2DhHYcM5w_NDdDaTju';
export const EMAILJS_PUBLIC_KEY = '6i6PPCDdD4LlaV73D';
export const EMAILJS_SERVICE_ID = 'service_p2diqcb';
export const EMAILJS_TEMPLATE_ID = 'template_0jcqaaj';
