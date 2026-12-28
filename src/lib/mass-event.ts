// Uma missa como evento de calendário (RF-103). O mesmo para o link de assinatura e para o download de uma
// missa, para o evento ter sempre o mesmo UID.
import { MINISTRY_LABELS, type Ministry } from '@/lib/labels';
import type { IcsEvent } from '@/lib/ics';

// A missa não tem duração cadastrada.
const DURATION_MS = 60 * 60 * 1000;

export type CalendarMass = {
  massId: string;
  serverId: string;
  // Só quando a missa não é da própria pessoa (dependente).
  serverName: string | null;
  ministry: Ministry;
  communityName: string;
  start: Date;
  title: string | null;
  allVested: boolean;
  canceled: boolean;
  skills: string[];
};

export function toCalendarEvent(mass: CalendarMass): IcsEvent {
  const role = mass.skills.length > 0 ? mass.skills.join(' / ') : 'Todos de Vestes';
  const summary = [
    // Nem todo calendário mostra a situação do evento: o título também diz.
    mass.canceled ? 'Cancelada: ' : '',
    mass.serverName ? `${mass.serverName}: ` : '',
    `${role} · ${mass.title ?? 'Missa'}`,
  ].join('');
  const description = [
    MINISTRY_LABELS[mass.ministry],
    mass.allVested ? 'Missa de Todos de Vestes: compareça paramentado.' : '',
    mass.canceled ? 'Esta missa foi cancelada.' : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    uid: `mass-${mass.massId}-server-${mass.serverId}@meu-altar`,
    start: mass.start,
    end: new Date(mass.start.getTime() + DURATION_MS),
    summary,
    location: mass.communityName,
    description,
    canceled: mass.canceled,
  };
}
