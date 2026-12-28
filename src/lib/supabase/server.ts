import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { io } from 'next/cache';
import { cookies } from 'next/headers';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './env';

// Cliente Supabase para Server Components, Server Actions e Route Handlers.
// Crie um por requisição; nunca compartilhe entre requisições.
export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  // O cliente lê Date.now() para conferir a validade da sessão. Com partialPrefetching, só cookies()
  // não tira essa leitura do pré-render (ver a página io.md da documentação do Next).
  await io();

  return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components não gravam cookies; o proxy renova a sessão a cada navegação.
        }
      },
    },
  });
}
