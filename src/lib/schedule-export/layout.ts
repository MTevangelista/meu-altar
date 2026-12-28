// Onde cada texto vai na página, para o PDF e para a imagem. As duas saídas usam a mesma conta: quebra de
// linha, colunas e páginas são decididas aqui, e quem desenha só posiciona. Uma missa nunca é cortada quando
// cabe inteira numa coluna.
import type { ExportDocument, ExportMass } from './document';

export type Measure = (text: string, size: number, bold: boolean) => number;

export type Ink = 'ink' | 'muted' | 'accent' | 'warning' | 'white';
export type Fill = 'accent' | 'danger' | 'line';

export type Text = { x: number; y: number; text: string; size: number; bold: boolean; ink: Ink };
export type Box = { x: number; y: number; width: number; height: number; fill?: Fill; border?: boolean };
export type Page = { width: number; height: number; boxes: Box[]; texts: Text[] };

export type PageSpec = {
  width: number;
  // A altura da folha; com "fit", o máximo, e a página encolhe até o conteúdo.
  height: number;
  fit: boolean;
  margin: number;
  columns: number;
  gap: number;
  padding: number;
  // Espaço entre uma missa e outra.
  spacing: number;
  sizes: { parish: number; subtitle: number; heading: number; title: number; detail: number; person: number };
  // Cabeçalho completo em todas as páginas (imagens circulam soltas) ou só na primeira (PDF).
  fullHeaderEveryPage: boolean;
};

// Uma linha horizontal de um bloco, com posições a partir do canto do bloco.
type Row = { height: number; boxes: Box[]; texts: Text[] };
export type Block = { rows: Row[]; continuation: Row[] };

const lineHeight = (size: number) => Math.round(size * 1.35 * 100) / 100;

// Quebra por palavras; palavra maior que a largura é cortada por letras.
export function wrapText(text: string, width: number, size: number, bold: boolean, measure: Measure): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ').filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined, size, bold) <= width) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const char of word) {
      if (line && measure(line + char, size, bold) > width) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function textRows(
  text: string,
  { width, size, bold = false, ink = 'ink', x = 0, measure }: {
    width: number;
    size: number;
    bold?: boolean;
    ink?: Ink;
    x?: number;
    measure: Measure;
  },
): Row[] {
  return wrapText(text, width - x, size, bold, measure).map((line) => ({
    height: lineHeight(size),
    boxes: [],
    texts: [{ x, y: 0, text: line, size, bold, ink }],
  }));
}

const gapRow = (height: number): Row => ({ height, boxes: [], texts: [] });

// Destaque em caixa colorida (Todos de Vestes, Cancelada).
function badgeRow(text: string, fill: Fill, size: number, measure: Measure): Row {
  const pad = size * 0.5;
  const height = lineHeight(size) + pad * 0.5;
  return {
    height: height + pad * 0.4,
    boxes: [{ x: 0, y: pad * 0.2, width: measure(text, size, true) + pad * 2, height, fill }],
    texts: [{ x: pad, y: pad * 0.45, text, size, bold: true, ink: 'white' }],
  };
}

// "Nome (SIGLA)" à esquerda e as funções à direita; sem largura para os dois, as funções vão para baixo.
function personRows(line: ExportMass['lines'][number], width: number, size: number, measure: Measure): Row[] {
  const { functions } = line;
  const name = line.vacant ? 'Vaga' : line.name;
  const tag = line.vacant ? '' : `(${line.abbreviation})`;
  const ink: Ink = line.vacant ? 'warning' : 'ink';
  const nameWidth = measure(name, size, true);
  const space = measure(' ', size, false);
  const leftWidth = tag ? nameWidth + space + measure(tag, size, false) : nameWidth;
  const rightWidth = measure(functions, size, false);
  const fitsName = leftWidth <= width;

  const rows: Row[] = fitsName
    ? [
        {
          height: lineHeight(size),
          boxes: [],
          texts: [
            { x: 0, y: 0, text: name, size, bold: true, ink },
            ...(tag ? [{ x: nameWidth + space, y: 0, text: tag, size, bold: false, ink: 'muted' as const }] : []),
          ],
        },
      ]
    : textRows(`${name} ${tag}`, { width, size, bold: true, measure });

  if (!functions) return rows;
  if (fitsName && leftWidth + size + rightWidth <= width) {
    rows[0].texts.push({ x: width - rightWidth, y: 0, text: functions, size, bold: false, ink: 'muted' });
    return rows;
  }
  return [...rows, ...textRows(functions, { width, size, ink: 'muted', x: size, measure })];
}

export function layoutMass(mass: ExportMass, width: number, spec: PageSpec, measure: Measure): Block {
  const { sizes } = spec;
  const heading = textRows(mass.heading, { width, size: sizes.heading, bold: true, ink: 'accent', measure });
  const rows: Row[] = [
    ...heading,
    ...textRows(mass.title, { width, size: sizes.title, bold: true, ink: mass.canceled ? 'muted' : 'ink', measure }),
    ...textRows(mass.community, { width, size: sizes.detail, ink: 'muted', measure }),
  ];

  if (mass.canceled) rows.push(badgeRow('CANCELADA', 'danger', sizes.detail, measure));
  if (!mass.canceled && mass.allVested) {
    rows.push(badgeRow('TODOS DE VESTES', 'accent', sizes.detail, measure));
    if (mass.excused.length > 0) {
      const excused = `Comunidades dispensadas: ${mass.excused.join(', ')}`;
      rows.push(...textRows(excused, { width, size: sizes.detail, ink: 'muted', measure }));
    }
  }

  const body: Row[] = [
    ...(mass.group ? textRows(mass.group, { width, size: sizes.person, bold: true, measure }) : []),
    ...mass.lines.flatMap((line) => personRows(line, width, sizes.person, measure)),
  ];
  if (body.length > 0) {
    const ruleHeight = sizes.person * 0.9;
    rows.push({ height: ruleHeight, boxes: [{ x: 0, y: ruleHeight / 2, width, height: 1, fill: 'line' }], texts: [] });
    rows.push(...body);
  } else if (!mass.canceled && !mass.allVested) {
    rows.push(...textRows('Sem escala.', { width, size: sizes.detail, ink: 'muted', measure }));
  }

  // Quando a missa não cabe numa coluna, a continuação repete de qual missa se trata.
  const continuation = [
    ...textRows(`${mass.heading} (continuação)`, {
      width,
      size: sizes.heading,
      bold: true,
      ink: 'accent',
      measure,
    }),
    gapRow(sizes.person * 0.4),
  ];
  return { rows, continuation };
}

export type Placed = { page: number; column: number; y: number; height: number; rows: Row[] };

// Distribui os blocos em colunas e páginas. "columnHeight" é a altura útil das colunas de cada página.
export function paginate(
  blocks: Block[],
  { columns, columnHeight, padding, spacing }: {
    columns: number;
    columnHeight: (page: number) => number;
    padding: number;
    spacing: number;
  },
): Placed[] {
  const placed: Placed[] = [];
  let page = 0;
  let column = 0;
  let y = 0;
  const heightOf = (rows: Row[]) => rows.reduce((total, row) => total + row.height, padding * 2);
  const advance = () => {
    column += 1;
    y = 0;
    if (column === columns) {
      column = 0;
      page += 1;
    }
  };
  const put = (rows: Row[]) => {
    const height = heightOf(rows);
    placed.push({ page, column, y, height, rows });
    y += height + spacing;
  };

  for (const block of blocks) {
    const height = heightOf(block.rows);
    // As páginas seguintes podem ser mais altas que a primeira (PDF: o cabeçalho grande é só nela).
    const tallest = columnHeight(page + 1);
    if (height <= tallest || height <= columnHeight(page)) {
      while (y + height > columnHeight(page)) advance();
      put(block.rows);
      continue;
    }

    // Maior que uma coluna inteira: começa numa vazia e continua nas seguintes.
    if (y > 0) advance();
    let pending = block.rows;
    let header: Row[] = [];
    while (pending.length > 0) {
      const rows = [...header];
      let used = heightOf(rows);
      let count = 0;
      // Ao menos uma linha por coluna, para nunca ficar parado.
      while (count < pending.length && (count === 0 || used + pending[count].height <= columnHeight(page))) {
        used += pending[count].height;
        count += 1;
      }
      put([...rows, ...pending.slice(0, count)]);
      pending = pending.slice(count);
      header = block.continuation;
      if (pending.length > 0) advance();
    }
  }
  return placed;
}

function headerRows(document: ExportDocument, width: number, spec: PageSpec, measure: Measure, full: boolean): Row[] {
  const { sizes } = spec;
  if (!full) {
    const line = `${document.month} · ${document.ministry} · ${document.parishName}`;
    return textRows(line, { width, size: sizes.detail, ink: 'muted', measure });
  }
  return [
    ...textRows(document.parishName, { width, size: sizes.parish, bold: true, measure }),
    ...(document.deanery
      ? textRows(/^forania\b/i.test(document.deanery) ? document.deanery : `Forania ${document.deanery}`, {
          width,
          size: sizes.detail,
          ink: 'muted',
          measure,
        })
      : []),
    ...textRows(`Escala de ${document.ministry}`, { width, size: sizes.subtitle, measure }),
    ...textRows(document.month, { width, size: sizes.subtitle, bold: true, ink: 'accent', measure }),
    ...(document.community
      ? textRows(`Somente: ${document.community}`, { width, size: sizes.detail, ink: 'muted', measure })
      : []),
  ];
}

export function layoutDocument(document: ExportDocument, spec: PageSpec, measure: Measure): Page[] {
  const width = spec.width - spec.margin * 2;
  const columnWidth = (width - spec.gap * (spec.columns - 1)) / spec.columns;
  // Rodapé com o número da página.
  const footer = lineHeight(spec.sizes.detail) * 2;
  const heightOf = (rows: Row[]) => rows.reduce((total, row) => total + row.height, 0);

  const firstHeader = headerRows(document, width, spec, measure, true);
  const nextHeader = headerRows(document, width, spec, measure, spec.fullHeaderEveryPage);
  const headerOf = (page: number) => (page === 0 ? firstHeader : nextHeader);
  const top = (page: number) => spec.margin + heightOf(headerOf(page)) + spec.spacing;

  const blocks = document.masses.map((mass) => layoutMass(mass, columnWidth - spec.padding * 2, spec, measure));
  const placed = paginate(blocks, {
    columns: spec.columns,
    columnHeight: (page) => spec.height - spec.margin - footer - top(page),
    padding: spec.padding,
    spacing: spec.spacing,
  });

  const total = placed.length > 0 ? placed[placed.length - 1].page + 1 : 1;
  return Array.from({ length: total }, (_, index) => {
    const blocksHere = placed.filter((item) => item.page === index);
    const contentEnd = Math.max(top(index), ...blocksHere.map((item) => top(index) + item.y + item.height));
    const height = spec.fit ? Math.ceil(Math.min(spec.height, contentEnd + footer + spec.margin)) : spec.height;
    const page: Page = { width: spec.width, height, boxes: [], texts: [] };

    const draw = (rows: Row[], x: number, y: number) => {
      for (const row of rows) {
        page.boxes.push(...row.boxes.map((box) => ({ ...box, x: box.x + x, y: box.y + y })));
        page.texts.push(...row.texts.map((text) => ({ ...text, x: text.x + x, y: text.y + y })));
        y += row.height;
      }
    };

    draw(headerOf(index), spec.margin, spec.margin);
    for (const item of blocksHere) {
      const x = spec.margin + item.column * (columnWidth + spec.gap);
      const y = top(index) + item.y;
      page.boxes.push({ x, y, width: columnWidth, height: item.height, border: true });
      draw(item.rows, x + spec.padding, y + spec.padding);
    }

    const label = `Página ${index + 1} de ${total}`;
    page.texts.push({
      x: (spec.width - measure(label, spec.sizes.detail, false)) / 2,
      y: height - spec.margin - lineHeight(spec.sizes.detail),
      text: label,
      size: spec.sizes.detail,
      bold: false,
      ink: 'muted',
    });
    return page;
  });
}
