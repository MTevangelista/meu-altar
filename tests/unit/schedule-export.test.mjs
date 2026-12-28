// Testes do PDF e da imagem da escala: o que entra no arquivo e como se divide em colunas e páginas.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

const { buildExportDocument, cleanText } = await import('../../src/lib/schedule-export/document.ts');
const { layoutDocument, layoutMass, paginate, wrapText } = await import('../../src/lib/schedule-export/layout.ts');
const { IMAGE_SPEC, PDF_SPEC } = await import('../../src/lib/schedule-export/specs.ts');

// Sem a fonte: cada letra ocupa pouco mais de meio tamanho.
const measure = (text, size) => text.length * size * 0.55;

const entry = (name, extra = {}) => ({
  id: name,
  vacant: false,
  serverId: name,
  name,
  abbreviation: 'NSF',
  skills: [{ id: 'k', name: 'Turiferário' }],
  role: null,
  registeredSkillIds: [],
  ...extra,
});
const mass = (index, people, extra = {}) => ({
  id: `m${index}`,
  communityId: 'c1',
  communityName: 'N. Sra. de Fátima',
  communityAbbreviation: 'NSF',
  date: '2026-12-06',
  time: '07:00',
  title: `Missa número ${index}`,
  allVested: false,
  canceled: false,
  canEdit: false,
  group: null,
  entries: Array.from({ length: people }, (_, person) => entry(`Pessoa ${index}-${person}`)),
  excusedCommunityIds: [],
  ...extra,
});
const source = (masses, communityId = null) => ({
  parish: { name: 'Paróquia Fictícia', deanery: 'Centro' },
  communities: [
    { id: 'c1', name: 'N. Sra. de Fátima', abbreviation: 'NSF' },
    { id: 'c2', name: 'São José', abbreviation: 'SJO' },
  ],
  ministryLabel: 'Coroinhas e Cerimoniários',
  month: '2026-12',
  communityId,
  roster: { publishedAt: '2026-11-20T12:00:00Z', masses, servers: [] },
});

describe('what goes into the file', () => {
  test('a deactivated record in a coming mass is only "vacant" and the function, even with the name the team receives', () => {
    const list = [mass(1, 0, { entries: [entry('Nome Desativado', { vacant: true }), entry('Ana Exemplo')] })];
    const document = buildExportDocument(source(list));
    assert.deepEqual(document.masses[0].lines, [
      { vacant: true, functions: 'Turiferário' },
      { vacant: false, name: 'Ana Exemplo', abbreviation: 'NSF', functions: 'Turiferário' },
    ]);
    assert.ok(!JSON.stringify(document).includes('Desativado'));
    const texts = layoutDocument(document, PDF_SPEC, measure).flatMap((page) => page.texts.map((item) => item.text));
    assert.ok(texts.includes('Vaga'));
    assert.equal(texts.filter((text) => text === 'Turiferário').length, 2);
    assert.ok(!texts.some((text) => text.startsWith('()')));
    assert.ok(!texts.join(' ').includes('Desativado'));
  });

  test('a canceled mass has no names, and only Todos de Vestes lists excused communities', () => {
    const document = buildExportDocument(
      source([
        mass(1, 2, { canceled: true, group: 'Seminaristas', excusedCommunityIds: ['c2'], allVested: true }),
        mass(2, 0, { allVested: true, excusedCommunityIds: ['c2'] }),
      ]),
    );
    assert.deepEqual([document.masses[0].lines, document.masses[0].group], [[], null]);
    assert.deepEqual(document.masses[1].excused, ['SJO']);
    assert.equal(document.masses[1].heading, 'Domingo, 6 de dezembro · 7h');
  });

  test('the community filter applies', () => {
    const list = [mass(1, 1), mass(2, 1, { communityId: 'c2' })];
    const document = buildExportDocument(source(list, 'c2'));
    assert.deepEqual(document.masses.map((item) => item.title), ['Missa número 2']);
    assert.equal(document.community, 'São José');
  });

  test('characters the font cannot draw are dropped, accents stay', () => {
    assert.equal(cleanText('  João 🙏  Gonçalves © \u0301 漢字 — “ok” '), 'João Gonçalves — “ok”');
    assert.equal(cleanText('Jose\u0301'), 'José');
    assert.equal(cleanText(null), '');
  });
});

describe('pages and columns', () => {
  test('wraps by words, and cuts a word longer than the line', () => {
    assert.deepEqual(wrapText('um dois três', 45, 10, false, measure), ['um dois', 'três']);
    assert.deepEqual(wrapText('a'.repeat(20), 56, 10, false, measure), ['a'.repeat(10), 'a'.repeat(10)]);
  });

  const block = (rows) => ({
    rows: Array.from({ length: rows }, (_, index) => ({ height: 10, boxes: [], texts: [], index })),
    continuation: [{ height: 10, boxes: [], texts: [], header: true }],
  });
  const options = { columns: 2, columnHeight: () => 100, padding: 0, spacing: 5 };

  test('a block that fits in a column is never split', () => {
    const placed = paginate([block(6), block(6), block(3), block(10)], options);
    assert.deepEqual(
      placed.map((item) => [item.page, item.column, item.y, item.rows.length]),
      [[0, 0, 0, 6], [0, 1, 0, 6], [0, 1, 65, 3], [1, 0, 0, 10]],
    );
  });

  test('a taller block continues with a header and loses no row', () => {
    const placed = paginate([block(2), block(25)], options);
    const parts = placed.slice(1);
    assert.deepEqual(parts.map((item) => [item.page, item.column, item.rows.length]), [[0, 1, 10], [1, 0, 10], [1, 1, 7]]);
    assert.ok(parts.slice(1).every((item) => item.rows[0].header));
    const indexes = parts.flatMap((item) => item.rows.filter((row) => !row.header).map((row) => row.index));
    assert.deepEqual(indexes, Array.from({ length: 25 }, (_, index) => index));
  });

  // Um mês cheio: 40 missas, algumas com 13 pessoas.
  const full = buildExportDocument(source(Array.from({ length: 40 }, (_, index) => mass(index, [13, 5, 7, 3][index % 4]))));

  for (const [label, spec] of [['PDF', PDF_SPEC], ['image', IMAGE_SPEC]]) {
    test(`a full month in ${label}: everything once, nothing outside the page, every mass whole`, () => {
      const pages = layoutDocument(full, spec, measure);
      assert.ok(pages.length > 1);
      const texts = pages.flatMap((page) => page.texts.map((item) => item.text));
      for (let index = 0; index < 40; index += 1) {
        assert.equal(texts.filter((text) => text === `Missa número ${index}`).length, 1);
      }
      assert.equal(texts.filter((text) => text.startsWith('Pessoa ')).length, 10 * (13 + 5 + 7 + 3));
      assert.ok(!texts.some((text) => text.includes('continuação')));
      pages.forEach((page, index) => {
        assert.ok(page.height <= spec.height);
        for (const box of page.boxes) {
          assert.ok(box.x >= 0 && box.x + box.width <= page.width + 0.01);
          assert.ok(box.y + box.height <= page.height - spec.margin);
        }
        assert.ok(page.texts.some((item) => item.text === `Página ${index + 1} de ${pages.length}`));
      });
    });
  }

  test('a long name sends the functions to the next line', () => {
    const [item] = buildExportDocument(source([mass(1, 0, { entries: [entry('Maria Eduarda de Albuquerque Figueiredo')] })])).masses;
    const rows = layoutMass(item, 240, PDF_SPEC, measure).rows;
    const lines = rows.flatMap((row) => row.texts.map((text) => text.text));
    assert.ok(lines.includes('Turiferário'));
    assert.ok(rows.every((row) => row.texts.every((text) => text.x + measure(text.text, text.size) <= 240.01)));
  });
});
