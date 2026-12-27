'use server';

import { refresh } from 'next/cache';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type ActionResult = { error?: string };

export async function decideNewParishRequest(requestId: string, approve: boolean): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('decide_new_parish_request', { p_request_id: requestId, p_approve: approve });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}

export async function reviewDiocese(dioceseId: string, name: string, state: string): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('review_diocese', { p_diocese_id: dioceseId, p_name: name, p_state: state });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}

export async function mergeDiocese(fromId: string, intoId: string): Promise<ActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc('merge_diocese', { p_from: fromId, p_into: intoId });
  if (error) return { error: rpcErrorMessage(error) };
  refresh();
  return {};
}
