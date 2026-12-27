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

export const REQUEST_STATUS_LABELS = {
  PENDING: 'Aguardando',
  APPROVED: 'Aprovado',
  REJECTED: 'Recusado',
  CANCELED: 'Cancelado',
} as const;

export type RequestStatus = keyof typeof REQUEST_STATUS_LABELS;

// Estados brasileiros, na ordem do nome (RF-42).
export const BRAZILIAN_STATES = [
  ['AC', 'Acre'], ['AL', 'Alagoas'], ['AP', 'Amapá'], ['AM', 'Amazonas'], ['BA', 'Bahia'],
  ['CE', 'Ceará'], ['DF', 'Distrito Federal'], ['ES', 'Espírito Santo'], ['GO', 'Goiás'],
  ['MA', 'Maranhão'], ['MT', 'Mato Grosso'], ['MS', 'Mato Grosso do Sul'], ['MG', 'Minas Gerais'],
  ['PA', 'Pará'], ['PB', 'Paraíba'], ['PR', 'Paraná'], ['PE', 'Pernambuco'], ['PI', 'Piauí'],
  ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'], ['RS', 'Rio Grande do Sul'],
  ['RO', 'Rondônia'], ['RR', 'Roraima'], ['SC', 'Santa Catarina'], ['SP', 'São Paulo'],
  ['SE', 'Sergipe'], ['TO', 'Tocantins'],
] as const;

export type BrazilianState = (typeof BRAZILIAN_STATES)[number][0];

export function isBrazilianState(value: string): value is BrazilianState {
  return BRAZILIAN_STATES.some(([code]) => code === value);
}
