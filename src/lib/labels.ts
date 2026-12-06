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

export const INVITATION_ROLE_LABELS = {
  ...MEMBERSHIP_ROLE_LABELS,
  ALTAR_SERVER: 'Servidor',
} as const;

export const ALTAR_SERVER_ROLE_LABELS = {
  SERVER: 'Coroinha',
  MASTER_OF_CEREMONIES: 'Cerimoniário',
} as const;

export const SHIFT_LABELS = {
  MORNING: 'Manhã',
  MIDDAY: 'Meio-dia',
  EVENING: 'Noite',
} as const;

// Domingo = 0, como no banco (domínio "weekday").
export const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const;
export const WEEKDAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const;

export type InvitationRole = keyof typeof INVITATION_ROLE_LABELS;
export type AltarServerRole = keyof typeof ALTAR_SERVER_ROLE_LABELS;
export type Shift = keyof typeof SHIFT_LABELS;
