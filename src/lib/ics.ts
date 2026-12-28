// Arquivo de calendário (.ics, RFC 5545). Sem dependências, para poder ser testado direto no Node.

export type IcsEvent = {
  uid: string;
  start: Date;
  end: Date;
  summary: string;
  location: string;
  description: string;
  canceled: boolean;
};

const TIME_ZONE = 'America/Sao_Paulo';

const localParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

// Diferença, em milissegundos, entre o relógio de Brasília e o UTC num instante.
function offsetAt(instant: number): number {
  const parts = Object.fromEntries(localParts.formatToParts(instant).map((part) => [part.type, Number(part.value)]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - instant;
}

// Data ("AAAA-MM-DD") e hora ("HH:MM") de Brasília como um instante.
export function fromBrazilTime(date: string, time: string): Date {
  const wallClock = Date.parse(`${date}T${time}:00Z`);
  const guess = wallClock - offsetAt(wallClock);
  // Segunda passada: perto de uma mudança de fuso (houve horário de verão até 2019), a primeira pode errar.
  return new Date(wallClock - offsetAt(guess));
}

// Barra, ponto e vírgula, vírgula e quebra de linha têm significado no formato; outros controles não entram.
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
}

const encoder = new TextEncoder();

// Cada linha tem no máximo 75 bytes; a continuação começa com um espaço. Conta bytes em UTF-8 (letra com
// acento ocupa dois) e nunca corta uma letra no meio.
export function foldIcsLine(line: string): string {
  const lines: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      lines.push(current);
      current = ' ';
      size = 1;
    }
    current += char;
    size += bytes;
  }
  lines.push(current);
  return lines.join('\r\n');
}

// "20261206T100000Z"
const utcStamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function eventLines(event: IcsEvent, now: Date): string[] {
  return [
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${utcStamp(event.start)}`,
    `DTEND:${utcStamp(event.end)}`,
    `SUMMARY:${escapeIcsText(event.summary)}`,
    `LOCATION:${escapeIcsText(event.location)}`,
    `DESCRIPTION:${escapeIcsText(event.description)}`,
    `STATUS:${event.canceled ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
  ];
}

// O formato pede ao menos um componente: sem missa nenhuma, vai só a definição do fuso.
const TIME_ZONE_LINES = [
  'BEGIN:VTIMEZONE',
  `TZID:${TIME_ZONE}`,
  'BEGIN:STANDARD',
  'DTSTART:19700101T000000',
  'TZOFFSETFROM:-0300',
  'TZOFFSETTO:-0300',
  'TZNAME:-03',
  'END:STANDARD',
  'END:VTIMEZONE',
];

export function buildCalendar(events: IcsEvent[], { name, now = new Date() }: { name: string; now?: Date }): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Meu Altar//Escala//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(name)}`,
    `X-WR-TIMEZONE:${TIME_ZONE}`,
    // De quanto em quanto tempo vale a pena buscar de novo (cada calendário decide se segue).
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
    ...(events.length === 0 ? TIME_ZONE_LINES : events.flatMap((event) => eventLines(event, now))),
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
