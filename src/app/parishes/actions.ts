'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ParishPayload } from '@/lib/parish';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type ActionResult = { error?: string };

// Quem cria vira Admin e segue para a página da paróquia, de onde convida a equipe.
export async function createParish(payload: ParishPayload): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { data: id, error } = await supabase.rpc('create_parish', { p_data: payload });
  if (error) return { error: rpcErrorMessage(error) };
  redirect(`/parishes/${id}?created=1`);
}

export async function updateParish(parishId: string, payload: ParishPayload): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('update_parish', { p_parish_id: parishId, p_data: payload });
  if (error) return { error: rpcErrorMessage(error) };
  redirect(`/parishes/${parishId}`);
}

export async function saveCommunity(
  parishId: string,
  communityId: string | null,
  name: string,
  abbreviation: string,
  address: string,
): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('save_community', {
    p_parish_id: parishId,
    p_community_id: communityId,
    p_name: name,
    p_abbreviation: abbreviation,
    p_address: address,
  });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}

export async function setCommunityActive(communityId: string, active: boolean): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('set_community_active', { p_community_id: communityId, p_active: active });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}

// Sair (vínculo próprio) ou remover alguém da equipe. Quem sai pode perder o acesso à página.
// deletesParish: a última pessoa confirmou que a paróquia será apagada (RF-27a).
export async function endMembership(
  membershipId: string,
  leaving: boolean,
  deletesParish = false,
): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('end_membership', {
    p_membership_id: membershipId,
    ...(deletesParish && { p_delete_parish: true }),
  });
  if (error) return { error: rpcErrorMessage(error) };
  if (leaving) redirect('/');
  refresh();
  return {};
}
