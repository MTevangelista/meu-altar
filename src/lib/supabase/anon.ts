import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { io } from 'next/cache';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './env';

// Cliente sem sessão, para o que é aberto a visitantes e não pode depender de cookies (o link do calendário).
export async function createAnonSupabaseClient() {
  // Só no momento da requisição, nunca no pré-render (ver server.ts).
  await io();
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
