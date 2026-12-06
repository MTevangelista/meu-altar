// Rótulos em português dos valores guardados no banco.
export const MINISTRY_LABELS = {
  ALTAR_SERVERS: 'Coroinhas e Cerimoniários',
  LECTORS: 'Leitores',
  MINISTERS: 'Ministros',
  COMMUNICATIONS: 'Pascom',
} as const;

export const MEMBERSHIP_ROLE_LABELS = {
  PARISH_ADMIN: 'Admin de Paróquia',
  COORDINATOR: 'Coordenação',
  COMMUNITY_LEADER: 'Liderança',
} as const;

export type Ministry = keyof typeof MINISTRY_LABELS;
export type MembershipRole = keyof typeof MEMBERSHIP_ROLE_LABELS;
