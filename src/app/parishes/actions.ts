'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import type { DioceseOption, ParishPayload, ParishSummary, SimilarParish } from '@/lib/parish';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type ActionResult = { error?: string };

const isMinistry = (value: unknown): value is Ministry => typeof value === 'string' && value in MINISTRY_LABELS;

export async function searchDioceses(query: string): Promise<DioceseOption[]> {
  if (query.trim().length < 2) return [];
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.rpc('search_dioceses', { p_query: query.slice(0, 80) });
  return (data ?? []) as DioceseOption[];
}

export type CreateParishResult = ActionResult & { similar?: SimilarParish[] };

// Antes de cadastrar, mostra paróquias parecidas (RF-21). Com "confirmed", cadastra
// e leva para a página da paróquia, que mostra o código.
export async function createParish(payload: ParishPayload, confirmed: boolean): Promise<CreateParishResult> {
  const supabase = await createServerSupabaseClient();
  if (!confirmed) {
    const { data, error } = await supabase.rpc('find_similar_parishes', {
      p_name: payload.name,
      p_state: payload.state,
      p_city: payload.city,
    });
    if (error) return { error: rpcErrorMessage(error) };
    if (data && data.length > 0) return { similar: data as SimilarParish[] };
  }

  const { data, error } = await supabase.rpc('create_parish', { p_data: payload });
  if (error) return { error: rpcErrorMessage(error) };
  const [{ id }] = data as { id: string; code: string }[];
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

export async function findParishByCode(code: string): Promise<ParishSummary | null> {
  const supabase = await createServerSupabaseClient();
  const { data } = await supabase.rpc('find_parish_by_code', { p_code: code.slice(0, 20) });
  const parish = (data as ParishSummary[] | null)?.[0];
  return parish ? { ...parish, community_count: Number(parish.community_count) } : null;
}

export async function requestToJoin(code: string, ministry: string): Promise<ActionResult> {
  if (!isMinistry(ministry)) return { error: 'Escolha a pastoral.' };
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('request_to_join_parish', { p_code: code, p_ministry: ministry });
  if (error) return { error: rpcErrorMessage(error, 'Não foi possível enviar o pedido. Tente de novo.') };
  redirect('/?joinRequested=1');
}

export async function cancelJoinRequest(requestId: string): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('cancel_join_request', { p_request_id: requestId });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}

export async function requestNewParish(_previous: ActionResult, formData: FormData): Promise<ActionResult> {
  const ministry = formData.get('ministry');
  if (!isMinistry(ministry)) return { error: 'Escolha a pastoral.' };
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('request_new_parish', {
    p_ministry: ministry,
    p_parish_name: String(formData.get('parish_name') ?? ''),
    p_state: String(formData.get('state') ?? ''),
    p_city: String(formData.get('city') ?? ''),
    p_message: String(formData.get('message') ?? ''),
  });
  if (error) return { error: rpcErrorMessage(error, 'Não foi possível enviar o pedido. Tente de novo.') };
  redirect('/');
}

export async function cancelNewParishRequest(requestId: string): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('cancel_new_parish_request', { p_request_id: requestId });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}

export async function leaveMembership(membershipId: string): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('leave_membership', { p_membership_id: membershipId });
  if (error) return { error: rpcErrorMessage(error) };
  redirect('/');
}

export async function decideJoinRequest(requestId: string, approve: boolean): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('decide_join_request', { p_request_id: requestId, p_approve: approve });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}
