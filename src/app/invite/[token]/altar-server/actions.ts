'use server';

import { redirect } from 'next/navigation';
import type { RegistrationPayload } from '@/lib/altar-server-registration';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { rpcErrorMessage } from '@/lib/rpc-error';

// Nome na escala já usado na pastoral da paróquia? Devolve "Nome (SIGLA)" ou null (RF-68).
export async function checkDisplayName(token: string, displayName: string): Promise<string | null> {
  if (displayName.trim().length < 3) return null;
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.rpc('find_display_name_conflict', { p_token: token, p_display_name: displayName });
  return (data as string | null) ?? null;
}

// As regras (idade, responsáveis, consentimento, nome único) são conferidas no banco.
export async function registerAltarServer(token: string, payload: RegistrationPayload): Promise<{ error?: string }> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('register_altar_server', { p_token: token, p_data: payload });
  if (error) return { error: rpcErrorMessage(error) };
  redirect('/');
}
