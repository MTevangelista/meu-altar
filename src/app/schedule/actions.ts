'use server';

import { refresh } from 'next/cache';
import type { Ministry } from '@/lib/labels';
import { rpcErrorMessage } from '@/lib/rpc-error';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export type RosterActionResult = { error?: string };

// Quem pode mudar o quê é conferido no banco. A tela é relida mesmo quando a gravação é recusada: quem recebe
// "outra pessoa alterou esta escala" precisa ver como ela ficou.
async function call(name: string, args: Record<string, unknown>): Promise<RosterActionResult> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.rpc(name, args);
  refresh();
  return error ? { error: rpcErrorMessage(error) } : {};
}

// "revision" é a da escala que a pessoa está vendo (nula = ainda não há escala).
export async function saveRosterEntry(
  massId: string,
  ministry: Ministry,
  revision: string | null,
  altarServerId: string,
  skillIds: string[],
  ignoreSkill: boolean,
): Promise<RosterActionResult> {
  return call('save_roster_entry', {
    p_mass_id: massId,
    p_ministry: ministry,
    p_revision: revision,
    p_altar_server_id: altarServerId,
    p_skill_ids: skillIds,
    p_ignore_skill: ignoreSkill,
  });
}

export async function removeRosterEntry(entryId: string, revision: string | null): Promise<RosterActionResult> {
  return call('remove_roster_entry', { p_entry_id: entryId, p_revision: revision });
}

export async function moveRosterEntry(entryId: string, revision: string | null, up: boolean): Promise<RosterActionResult> {
  return call('move_roster_entry', { p_entry_id: entryId, p_revision: revision, p_up: up });
}

export async function setRosterGroup(
  massId: string,
  ministry: Ministry,
  revision: string | null,
  group: string,
): Promise<RosterActionResult> {
  return call('set_roster_group', { p_mass_id: massId, p_ministry: ministry, p_revision: revision, p_group: group });
}

export async function setCommunityExcused(
  massId: string,
  ministry: Ministry,
  communityId: string,
  excused: boolean,
): Promise<RosterActionResult> {
  return call('set_mass_community_excused', {
    p_mass_id: massId,
    p_ministry: ministry,
    p_community_id: communityId,
    p_excused: excused,
  });
}

// "month" é "AAAA-MM".
export async function setCommunityMonthReady(
  communityId: string,
  ministry: Ministry,
  month: string,
  ready: boolean,
): Promise<RosterActionResult> {
  return call('set_community_month_ready', {
    p_community_id: communityId,
    p_ministry: ministry,
    p_month: `${month}-01`,
    p_ready: ready,
  });
}

export async function publishMonth(parishId: string, ministry: Ministry, month: string): Promise<RosterActionResult> {
  return call('publish_parish_month', { p_parish_id: parishId, p_ministry: ministry, p_month: `${month}-01` });
}
