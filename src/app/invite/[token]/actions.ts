'use server';

import { redirect } from 'next/navigation';
import { translateAuthError } from '@/lib/auth-errors';
import { getInvitation } from '@/lib/data/invitation';
import { getSiteUrl } from '@/lib/site-url';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { rpcErrorMessage } from '@/lib/rpc-error';

export type InviteAuthState = { error?: string; name?: string; confirmationSentTo?: string };
export type AcceptState = { error?: string };

async function pendingInvitation(token: string) {
  const invitation = await getInvitation(token);
  if (!invitation || invitation.state !== 'PENDING') {
    redirect(`/invite/${encodeURIComponent(token)}`);
  }
  return invitation;
}

// Cria a conta com o e-mail do convite (o hook do Supabase só deixa cadastrar com convite pendente).
export async function signUpForInvitation(_previous: InviteAuthState, formData: FormData): Promise<InviteAuthState> {
  const token = String(formData.get('token') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const invitation = await pendingInvitation(token);

  if (name.split(/\s+/).length < 2) return { error: 'Informe seu nome completo.', name };
  if (password.length < 8) return { error: 'A senha precisa ter pelo menos 8 caracteres.', name };

  const callbackUrl = new URL('/auth/callback', await getSiteUrl());
  callbackUrl.searchParams.set('next', `/invite/${token}`);

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: invitation.email,
    password,
    options: { data: { full_name: name }, emailRedirectTo: callbackUrl.toString() },
  });
  if (error) return { error: translateAuthError(error.message), name };
  // Com confirmação de e-mail ligada no Supabase, a sessão só existe depois do clique no link.
  if (!data.session) return { confirmationSentTo: invitation.email };
  redirect(`/invite/${token}`);
}

export async function signInForInvitation(_previous: InviteAuthState, formData: FormData): Promise<InviteAuthState> {
  const token = String(formData.get('token') ?? '');
  const password = String(formData.get('password') ?? '');
  const invitation = await pendingInvitation(token);

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.signInWithPassword({ email: invitation.email, password });
  if (error) return { error: translateAuthError(error.message) };
  redirect(`/invite/${token}`);
}

export async function signOutFromInvitation(formData: FormData) {
  const token = String(formData.get('token') ?? '');
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  redirect(`/invite/${encodeURIComponent(token)}`);
}

// Convite de Admin, coordenação ou liderança: completa os dados do perfil e cria o vínculo.
export async function acceptInvitation(_previous: AcceptState, formData: FormData): Promise<AcceptState> {
  const token = String(formData.get('token') ?? '');
  const name = String(formData.get('name') ?? '').trim();
  const phone = String(formData.get('phone') ?? '').trim();
  const birthDate = String(formData.get('birth_date') ?? '');

  if (name.split(/\s+/).length < 2) return { error: 'Informe seu nome completo.' };
  if (phone.replace(/\D/g, '').length < 10) return { error: 'Informe um telefone com DDD.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return { error: 'Informe sua data de nascimento.' };

  const supabase = await createServerSupabaseClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) redirect(`/invite/${encodeURIComponent(token)}`);

  const profile = await supabase.from('profile').update({ name, phone, birth_date: birthDate }).eq('id', userId);
  if (profile.error) return { error: 'Não foi possível salvar seus dados. Tente de novo.' };

  const { error } = await supabase.rpc('accept_invitation', { p_token: token });
  if (error) return { error: rpcErrorMessage(error) };
  redirect('/');
}
