'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { safePath } from '@/lib/safe-path';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type SignInState = { error?: string; email?: string };

function translateAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(message)) return 'Confirme o e-mail pelo link que enviamos antes de entrar.';
  if (/rate limit/i.test(message)) return 'Muitas tentativas. Espere um pouco e tente de novo.';
  return 'Não foi possível entrar. Tente de novo.';
}

export async function signInWithEmail(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) {
    return { error: 'Preencha e-mail e senha.', email };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: translateAuthError(error.message), email };
  }
  redirect(safePath(String(formData.get('next') ?? '')));
}

export async function signInWithGoogle(formData: FormData) {
  const origin = (await headers()).get('origin') ?? process.env.NEXT_PUBLIC_SITE_URL ?? '';
  const next = safePath(String(formData.get('next') ?? ''));
  const callbackUrl = new URL('/auth/callback', origin);
  callbackUrl.searchParams.set('next', next);

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: callbackUrl.toString() },
  });
  if (error || !data.url) {
    redirect(`/login?error=${encodeURIComponent('Não foi possível abrir o login do Google.')}`);
  }
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  redirect('/login');
}
