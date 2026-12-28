import 'server-only';
import { redirect } from 'next/navigation';
import { translateAuthError } from '@/lib/auth-errors';
import { RESEND_WAIT_SECONDS } from '@/lib/resend-wait';
import { getSiteUrl } from '@/lib/site-url';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type SignUpResult = { error?: string; name?: string; email?: string; confirmationSentTo?: string };

// Para onde o link do e-mail de confirmação leva.
async function confirmationUrl(next: string): Promise<string> {
  const url = new URL('/auth/callback', await getSiteUrl());
  url.searchParams.set('next', next);
  return url.toString();
}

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

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: name }, emailRedirectTo: await confirmationUrl(next) },
  });
  if (error) return { error: translateAuthError(error.message), name, email };
  if (!data.session) return { confirmationSentTo: email };
  redirect(next);
}

export type ResendResult = { error?: string; waitSeconds: number };

// Pede outro e-mail de confirmação. Se o e-mail não existe ou já foi confirmado, o Supabase responde
// igual e não envia nada: a tela não revela quem tem conta.
export async function resendConfirmationEmail(email: string, next: string): Promise<ResendResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email,
    options: { emailRedirectTo: await confirmationUrl(next) },
  });
  if (!error) return { waitSeconds: RESEND_WAIT_SECONDS };

  // "For security purposes, you can only request this after 43 seconds."
  const wait = /after (\d+) seconds?/i.exec(error.message);
  if (wait) return { error: 'Acabamos de enviar um e-mail. Espere um pouco para pedir outro.', waitSeconds: Number(wait[1]) };
  if (error.code === 'over_email_send_rate_limit') {
    return {
      error: 'O limite de e-mails por hora foi atingido. Tente de novo mais tarde.',
      waitSeconds: RESEND_WAIT_SECONDS,
    };
  }
  console.error('Falha ao reenviar a confirmação', error);
  return { error: 'Não foi possível reenviar o e-mail. Tente de novo.', waitSeconds: 0 };
}
