/**
 * Environment helpers shared by the browser and server.
 *
 * Supabase credentials are optional in development: without them the public
 * pages still work and the teacher area shows a setup notice instead of
 * crashing. This keeps a fresh clone runnable before Lovable Cloud is connected.
 */

const env = import.meta.env;

export const SUPABASE_URL = env["VITE_SUPABASE_URL"] ?? "";
export const SUPABASE_PUBLISHABLE_KEY = env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);
