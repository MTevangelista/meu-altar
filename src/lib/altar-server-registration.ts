import type { AltarServerRole, Shift } from '@/lib/labels';

// Dados enviados à RPC register_altar_server (ver supabase/migrations/20261206000400_invitations.sql).
export type RegistrationGuardian = {
  name: string;
  phone: string;
  relationship: string;
  is_account_holder: boolean;
};

export type RegistrationPayload = {
  is_self: boolean;
  full_name: string;
  display_name: string;
  birth_date: string;
  phone: string;
  role: AltarServerRole | null;
  other_community_ids: string[];
  availability: { weekday: number; shift: Shift }[];
  guardians: RegistrationGuardian[];
  consent: boolean;
};

// Sugestão de nome na escala (RF-68): primeiro nome + último sobrenome, como na escala impressa.
// "Pedro Henrique de Souza Lopes" → "Pedro Lopes". A pessoa pode trocar por outro sobrenome.
export function suggestDisplayName(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return words[0] ?? '';
  return `${words[0]} ${words[words.length - 1]}`;
}

export function hasFirstAndLastName(value: string): boolean {
  return /\S+\s+\S+/.test(value.trim());
}
