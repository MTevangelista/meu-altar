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

// Como chamar o servidor de cada pastoral.
export const ALTAR_SERVER_TITLES: Record<Ministry, string> = {
  ALTAR_SERVERS: 'Coroinha ou Cerimoniário',
  LECTORS: 'Leitor',
  MINISTERS: 'Ministro',
  COMMUNICATIONS: 'Pascom',
};

// Saudação de quem ainda não informou o nome: "Olá, Coordenador(a)".
export const GREETING_ROLE_LABELS: Record<InvitationRole, string> = {
  PARISH_ADMIN: 'Admin',
  COORDINATOR: 'Coordenador(a)',
  COMMUNITY_LEADER: 'Liderança',
  ALTAR_SERVER: 'Servidor(a)',
};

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

// Parentesco dos responsáveis (o banco guarda o texto).
export const RELATIONSHIPS = ['Mãe', 'Pai', 'Avó', 'Avô', 'Tia', 'Tio', 'Irmã', 'Irmão', 'Responsável legal', 'Outro'] as const;

export const MASS_TYPE_LABELS = {
  SUNDAY: 'Dominical',
  WEEKDAY: 'Semanal',
  SOLEMNITY: 'Solenidade',
  FEAST: 'Festa',
  DEVOTION: 'Devoção',
  SPECIAL: 'Especial',
} as const;

export type MassType = keyof typeof MASS_TYPE_LABELS;
