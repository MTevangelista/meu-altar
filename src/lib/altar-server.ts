import type { AvailabilitySlot } from '@/lib/availability';
import type { AltarServerRole, Ministry } from '@/lib/labels';

// Dados enviados à RPC update_altar_server (ver supabase/migrations/20261227000200_altar_server_profile.sql).
export type AltarServerUpdate = {
  full_name: string;
  display_name: string;
  birth_date: string;
  phone: string;
  // Só a equipe muda o cargo; o responsável não envia.
  role?: AltarServerRole;
  guardians: { id: string | null; name: string; phone: string; relationship: string }[];
  removed_guardian_ids: string[];
  other_community_ids: string[];
  availability: AvailabilitySlot[];
  consent: boolean;
};

// Dados enviados à RPC create_altar_server, o cadastro direto pela equipe
// (ver supabase/migrations/20261227000300_team_registration_and_guardian_removal.sql).
export type NewAltarServer = {
  home_community_id: string;
  ministry: Ministry;
  full_name: string;
  display_name: string;
  birth_date: string;
  phone: string;
  role: AltarServerRole | null;
  // Opcionais, sem conta e sem consentimento: a equipe não autoriza por ninguém (RF-65).
  guardians: { name: string; phone: string; relationship: string }[];
  other_community_ids: string[];
  availability: AvailabilitySlot[];
};
