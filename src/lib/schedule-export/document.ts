// O que entra no PDF e na imagem da escala (RF-89, RF-100), já pronto para desenhar. É aqui que se decide o que
// pode sair num arquivo que vai para o grupo: só nome de exibição, sigla e função.
import type { RosterMass, RosterMonth } from '@/lib/data/roster';
import { formatDayHeading, formatMonth, formatTime } from '@/lib/mass';

export type ExportLine =
  | { vacant: true; functions: string }
  | { vacant: false; name: string; abbreviation: string; functions: string };

export type ExportMass = {
  heading: string;
  title: string;
  community: string;
  canceled: boolean;
  allVested: boolean;
  // Siglas das comunidades dispensadas do Todos de Vestes.
  excused: string[];
  group: string | null;
  lines: ExportLine[];
};

export type ExportDocument = {
  parishName: string;
  deanery: string | null;
  ministry: string;
  month: string;
  // Comunidade escolhida no filtro da tela.
  community: string | null;
  masses: ExportMass[];
};

export type ExportSource = {
  parish: { name: string; deanery: string | null };
  communities: { id: string; name: string; abbreviation: string }[];
  ministryLabel: string;
  // "AAAA-MM"
  month: string;
  communityId: string | null;
  roster: RosterMonth;
};

// Só o que a fonte do projeto desenha: letras latinas, pontuação comum e o euro. O resto (emoji, outros
// alfabetos) sai, também porque o gerador de imagem buscaria na internet a fonte que faltasse.
const UNSUPPORTED = /[^\u0020-\u007e\u00a0-\u00ac\u00ae-\u0148\u014a-\u017f\u2010-\u2027\u20ac]|\p{Extended_Pictographic}/gu;

export function cleanText(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(UNSUPPORTED, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function toLine(entry: RosterMass['entries'][number]): ExportLine {
  // Cadastro desativado numa missa que ainda vai acontecer: para a equipe o banco manda o nome junto, mas no
  // arquivo sai só a vaga, com a função que falta.
  const functions = entry.skills.map((skill) => cleanText(skill.name)).join(' / ');
  if (entry.vacant) return { vacant: true, functions };
  return {
    vacant: false,
    name: cleanText(entry.name),
    abbreviation: cleanText(entry.abbreviation),
    functions,
  };
}

export function buildExportDocument(source: ExportSource): ExportDocument {
  const communities = new Map(source.communities.map((community) => [community.id, community]));
  const chosen = source.communityId ? communities.get(source.communityId) : undefined;

  return {
    parishName: cleanText(source.parish.name),
    deanery: cleanText(source.parish.deanery) || null,
    ministry: source.ministryLabel,
    month: formatMonth(source.month),
    community: chosen ? cleanText(chosen.name) : null,
    masses: source.roster.masses
      .filter((mass) => !source.communityId || mass.communityId === source.communityId)
      .map((mass) => ({
        heading: `${formatDayHeading(mass.date)} · ${formatTime(mass.time)}`,
        title: cleanText(mass.title) || 'Missa',
        community: `${cleanText(mass.communityName)} (${cleanText(mass.communityAbbreviation)})`,
        canceled: mass.canceled,
        allVested: mass.allVested,
        excused: mass.allVested
          ? mass.excusedCommunityIds.flatMap((id) => cleanText(communities.get(id)?.abbreviation) || []).sort()
          : [],
        // Missa cancelada não leva nomes: ninguém vai servir nela.
        group: mass.canceled ? null : cleanText(mass.group) || null,
        lines: mass.canceled ? [] : mass.entries.map(toLine),
      })),
  };
}
