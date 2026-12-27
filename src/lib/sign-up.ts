import 'server-only';
import { redirect } from 'next/navigation';
import { translateAuthError } from '@/lib/auth-errors';
import { getSiteUrl } from '@/lib/site-url';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type SignUpResult = { error?: string; name?: string; email?: string; confirmationSentTo?: string };

// Cria a conta com e-mail e senha e segue para "next" (caminho interno já validado).
// Com a confirmação de e-mail ligada no Supabase, a sessão só existe depois do clique no link.
export async function signUpWithEmail({
  email,
  name,
  password,
  next,
}: {
  email: string;
  name: string;
  password: string;
  next: string;
}): Promise<SignUpResult> {
  if (name.split(/\s+/).length < 2) return { error: 'Informe seu nome completo.', name, email };
  if (password.length < 8) return { error: 'A senha precisa ter pelo menos 8 caracteres.', name, email };

  const callbackUrl = new URL('/auth/callback', await getSiteUrl());
  callbackUrl.searchParams.set('next', next);

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: name }, emailRedirectTo: callbackUrl.toString() },
  });
  if (error) return { error: translateAuthError(error.message), name, email };
  if (!data.session) return { confirmationSentTo: email };
  redirect(next);
}
