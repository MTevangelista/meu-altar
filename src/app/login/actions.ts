'use server';

import { redirect } from 'next/navigation';
import { isEmailNotConfirmed, translateAuthError } from '@/lib/auth-errors';
import { safePath } from '@/lib/safe-path';
import { getSiteUrl } from '@/lib/site-url';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type SignInState = { error?: string; email?: string; needsConfirmation?: boolean };

export async function signInWithEmail(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) {
    return { error: 'Preencha e-mail e senha.', email };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: translateAuthError(error.message), email, needsConfirmation: isEmailNotConfirmed(error.message) };
  }
  redirect(safePath(String(formData.get('next') ?? '')));
}

export async function signInWithGoogle(formData: FormData) {
  const next = safePath(String(formData.get('next') ?? ''));
  const callbackUrl = new URL('/auth/callback', await getSiteUrl());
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
