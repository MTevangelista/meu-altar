// Testes do arquivo de calendário (src/lib/ics.ts e src/lib/mass-event.ts).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

const { buildCalendar, escapeIcsText, foldIcsLine, fromBrazilTime } = await import('../../src/lib/ics.ts');
const { toCalendarEvent } = await import('../../src/lib/mass-event.ts');

const mass = {
  massId: 'm1',
  serverId: 's1',
  serverName: null,
  ministry: 'ALTAR_SERVERS',
  communityName: 'São José; Operário, Matriz',
  start: fromBrazilTime('2026-12-06', '07:00'),
  title: 'Missa da Graça',
  allVested: false,
  canceled: false,
  skills: ['Turiferário', 'Sino'],
};
// Desfaz as linhas dobradas, como o calendário faz.
const unfold = (calendar) => calendar.replace(/\r\n /g, '');

describe('ics text', () => {
  test('escapes backslash, semicolon, comma and line breaks', () => {
    assert.equal(escapeIcsText('a\\b; c, d\r\ne\nf\u0007'), 'a\\\\b\\; c\\, d\\ne\\nf');
  });

  test('folds at 75 bytes without splitting a letter', () => {
    const line = `SUMMARY:${'ção'.repeat(60)} 🙂 fim`;
    const folded = foldIcsLine(line);
    for (const part of folded.split('\r\n')) assert.ok(Buffer.byteLength(part) <= 75, `${Buffer.byteLength(part)}`);
    assert.equal(folded.replace(/\r\n /g, ''), line);
    assert.ok(!folded.includes('\uFFFD'));
  });

  test('a short line stays as it is', () => {
    assert.equal(foldIcsLine('a'.repeat(75)), 'a'.repeat(75));
    assert.equal(foldIcsLine('a'.repeat(76)), `${'a'.repeat(75)}\r\n a`);
  });
});

describe('Brazil time', () => {
  test('is three hours behind UTC today, two during the old daylight saving time', () => {
    assert.equal(fromBrazilTime('2026-12-06', '07:00').toISOString(), '2026-12-06T10:00:00.000Z');
    assert.equal(fromBrazilTime('2027-06-30', '22:30').toISOString(), '2027-07-01T01:30:00.000Z');
    assert.equal(fromBrazilTime('2018-12-15', '07:00').toISOString(), '2018-12-15T09:00:00.000Z');
  });
});

describe('calendar', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const calendar = (items) => buildCalendar(items.map(toCalendarEvent), { name: 'Meu Altar', now });

  test('one event of one hour, in CRLF lines of at most 75 bytes', () => {
    const text = calendar([mass]);
    assert.ok(text.endsWith('END:VCALENDAR\r\n'));
    assert.equal(text.replace(/\r\n/g, '').includes('\n'), false);
    for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
    const lines = unfold(text).split('\r\n');
    for (const expected of [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'UID:mass-m1-server-s1@meu-altar',
      'DTSTAMP:20261201T120000Z',
      'DTSTART:20261206T100000Z',
      'DTEND:20261206T110000Z',
      'SUMMARY:Turiferário / Sino · Missa da Graça',
      'LOCATION:São José\\; Operário\\, Matriz',
      'STATUS:CONFIRMED',
    ]) {
      assert.ok(lines.includes(expected), expected);
    }
  });

  test('a dependent is named, a summons without function says so, a cancellation keeps the UID', () => {
    const summoned = { ...mass, serverName: 'Theo Exemplo', skills: [], allVested: true, title: null };
    assert.equal(toCalendarEvent(summoned).summary, 'Theo Exemplo: Todos de Vestes · Missa');
    const canceled = unfold(calendar([{ ...mass, canceled: true }]));
    assert.ok(canceled.includes('STATUS:CANCELLED'));
    assert.ok(canceled.includes('SUMMARY:Cancelada: '));
    assert.ok(canceled.includes('UID:mass-m1-server-s1@meu-altar'));
  });

  test('without masses it is still a valid calendar', () => {
    const text = calendar([]);
    assert.ok(text.includes('BEGIN:VTIMEZONE'));
    assert.ok(!text.includes('VEVENT'));
  });
});
