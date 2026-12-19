export interface AppUser {
  id: string;
  username: string;
  created_at: string;
}

export interface StoredUser extends AppUser {
  password_hash: string;
}

export interface Folder {
  id: string;
  name: string;
  extension: string;
  user_id: string | null;
  parent_id: string | null;
  created_at: string;
}

export interface ProjectFile {
  name: string;
  content: string;
}

export interface Snippet {
  id: string;
  title: string;
  description: string | null;
  code: string;
  main_filename?: string;
  extra_files?: ProjectFile[];
  folder_id: string | null;
  language: string;
  author_username: string;
  user_id: string | null;
  is_public: boolean;
  created_at: string;
}

export interface SupportMessage {
  id: string;
  username: string;
  message: string;
  created_at: string;
}

export type StorageMode = 'supabase' | 'local';
export type ViewMode = 'explore' | 'my-projects' | 'profile';

export interface LibraryData {
  folders: Folder[];
  snippets: Snippet[];
  mode: StorageMode;
  warning?: string;
}

export interface SupabaseQueryResult<T> {
  data: T | null;
  error: { message: string; code?: string } | null;
}

export interface SupabaseFilterBuilder<T> extends PromiseLike<SupabaseQueryResult<T>> {
  order: (column: string, options?: { ascending?: boolean }) => SupabaseFilterBuilder<T>;
  eq: (column: string, value: string | boolean) => SupabaseFilterBuilder<T>;
  ilike: (column: string, pattern: string) => SupabaseFilterBuilder<T>;
  maybeSingle: () => Promise<SupabaseQueryResult<T extends Array<infer U> ? U : T>>;
  single: () => Promise<SupabaseQueryResult<T extends Array<infer U> ? U : T>>;
}

export interface SupabaseTableClient {
  select: (columns?: string) => SupabaseFilterBuilder<unknown[]>;
  insert: (values: Record<string, unknown> | Record<string, unknown>[]) => {
    select: () => {
      single: () => Promise<SupabaseQueryResult<Record<string, unknown>>>;
    };
  };
  update: (values: Record<string, unknown>) => {
    eq: (column: string, value: string) => {
      select: () => {
        single: () => Promise<SupabaseQueryResult<Record<string, unknown>>>;
      };
    };
  };
  delete: () => {
    eq: (column: string, value: string) => Promise<SupabaseQueryResult<null>>;
  };
}

export interface SupabaseClientInstance {
  from: (table: string) => SupabaseTableClient;
}

export interface EmailJsClient {
  init: (options: { publicKey: string }) => void;
  send: (
    serviceId: string,
    templateId: string,
    templateParams: Record<string, string>,
    publicKey?: string
  ) => Promise<{ status: number; text: string }>;
}

declare global {
  interface Window {
    supabase?: {
      createClient: (url: string, anonKey: string) => SupabaseClientInstance;
    };
    emailjs?: EmailJsClient;
  }
}
