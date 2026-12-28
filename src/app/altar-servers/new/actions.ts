'use server';

import { redirect, RedirectType } from 'next/navigation';
import type { NewAltarServer } from '@/lib/altar-server';
import type { Ministry } from '@/lib/labels';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { ActionResult } from '../[id]/actions';

// Nome na escala já usado na pastoral da paróquia? Devolve "Nome (SIGLA)" ou null (RF-68).
export async function checkNewAltarServerName(
  communityId: string,
  ministry: Ministry,
  displayName: string,
): Promise<string | null> {
  if (displayName.trim().length < 3) return null;
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.rpc('find_new_altar_server_name_conflict', {
    p_community_id: communityId,
    p_ministry: ministry,
    p_display_name: displayName,
  });
  return (data as string | null) ?? null;
}

// Quem pode cadastrar em cada comunidade é conferido no banco.
export async function createAltarServer(payload: NewAltarServer): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('create_altar_server', { p_data: payload });
  if (error) return { error: rpcErrorMessage(error) };
  // "replace": o "voltar" do navegador não reabre o formulário já enviado.
  redirect(`/altar-servers/${data as string}?created=1`, RedirectType.replace);
}
