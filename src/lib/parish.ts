// Regras do cadastro da paróquia usadas no navegador e no servidor.

// Palavras que não entram na sigla sugerida.
const SKIPPED_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'paroquia', 'comunidade', 'capela', 'igreja']);

// "São José Operário" → "SJO"; "N. Sra. de Fátima" → "NSF". A pessoa pode trocar.
export function suggestAbbreviation(name: string): string {
  const words = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .split(/[^A-Z]+/)
    .filter((word) => word && !SKIPPED_WORDS.has(word.toLowerCase()));
  if (words.length === 0) return '';
  if (words.length === 1) return words[0].slice(0, 3);
  return words
    .slice(0, 4)
    .map((word) => word[0])
    .join('');
}

// Sigla digitada: só letras sem acento, em maiúsculas, até 4.
export function cleanAbbreviation(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 4);
}

export type CommunityInput = { name: string; abbreviation: string; address?: string };

// Link para pedir entrada na paróquia já com o código preenchido.
export function joinPath(code: string): string {
  return `/parishes/join?code=${encodeURIComponent(code)}`;
}

// Dados do formulário de paróquia (cadastro e edição), no formato das RPCs create_parish/update_parish.
export type ParishPayload = {
  ministry?: string | null;
  name: string;
  state: string;
  city: string;
  city_ibge_code: number | null;
  neighborhood: string;
  diocese_id: string | null;
  diocese_name: string;
  deanery: string;
  main_church?: CommunityInput;
  communities?: CommunityInput[];
};

export type DioceseOption = { id: string; name: string; state: string | null; reviewed: boolean };

export type SimilarParish = { id: string; code: string; name: string; city: string; state: string; neighborhood: string | null };

export type ParishSummary = SimilarParish & {
  diocese_name: string | null;
  community_count: number;
  coordinated_ministries: string[];
};
