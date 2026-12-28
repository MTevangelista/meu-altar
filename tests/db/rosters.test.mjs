// Testes da escala: montar, marcar como pronta, publicar e ver (20261228000300_rosters.sql).
// Rodar com: npm run db:test
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { asUser, createDatabase, createUser } from './pglite.mjs';

let db;
const users = {};
const ids = {};
const skills = {};
let today;

async function scalar(sql, params = []) {
  const { rows } = await db.query(sql, params);
  return rows[0] ? Object.values(rows[0])[0] : undefined;
}

async function rows(sql, params = []) {
  return (await db.query(sql, params)).rows;
}

const as = (user, sql, params = []) => asUser(db, user, () => rows(sql, params));
const value = async (user, sql, params = []) => Object.values((await as(user, sql, params))[0] ?? {})[0];

// Cada bloco de testes usa o seu mês, para um não mexer no outro. 0 = mês atual.
const monthStart = (offset) => {
  const [year, month] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
};
const addDays = (date, days) => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
};
const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
// O n-ésimo domingo do mês (1 = o primeiro).
const sunday = (offset, nth = 1) => {
  const first = monthStart(offset);
  return addDays(first, ((7 - weekdayOf(first)) % 7) + 7 * (nth - 1));
};

const saveMass = (user, data, { id = null } = {}) =>
  value(user, `select public.save_mass($1, $2, true)`, [
    id,
    JSON.stringify({ community_id: ids.nsf, mass_type: 'SUNDAY', ...data }),
  ]);
const setCanceled = (user, mass, canceled) => as(user, `select public.set_mass_canceled($1, $2)`, [mass, canceled]);
const deleteMass = (user, mass) => as(user, `select public.delete_mass($1)`, [mass]);

const revision = (mass, ministry = 'ALTAR_SERVERS') =>
  scalar(`select revision from public.roster where mass_id = $1 and ministry = $2`, [mass, ministry]).then(
    (found) => found ?? null,
  );
// Sem "revision", grava como quem acabou de abrir a tela.
const put = async (user, mass, server, skillIds, { ministry = 'ALTAR_SERVERS', ignore = false, seen } = {}) =>
  as(user, `select public.save_roster_entry($1, $2, $3, $4, $5, $6)`, [
    mass,
    ministry,
    seen === undefined ? await revision(mass, ministry) : seen,
    server,
    skillIds,
    ignore,
  ]);
const entryId = (mass, server) =>
  scalar(
    `select e.id from public.roster_entry e join public.roster r on r.id = e.roster_id
     where r.mass_id = $1 and e.altar_server_id = $2`,
    [mass, server],
  );
const remove = async (user, mass, server, seen) =>
  as(user, `select public.remove_roster_entry($1, $2)`, [await entryId(mass, server), seen ?? (await revision(mass))]);
const move = async (user, mass, server, up, seen) =>
  as(user, `select public.move_roster_entry($1, $2, $3)`, [await entryId(mass, server), seen ?? (await revision(mass)), up]);
const setGroup = async (user, mass, group, { ministry = 'ALTAR_SERVERS', seen } = {}) =>
  as(user, `select public.set_roster_group($1, $2, $3, $4)`, [
    mass,
    ministry,
    seen === undefined ? await revision(mass, ministry) : seen,
    group,
  ]);
const excuse = (user, mass, community, excused = true, ministry = 'ALTAR_SERVERS') =>
  as(user, `select public.set_mass_community_excused($1, $2, $3, $4)`, [mass, ministry, community, excused]);

const ready = (user, community, month, isReady = true, ministry = 'ALTAR_SERVERS') =>
  as(user, `select public.set_community_month_ready($1, $2, $3, $4)`, [community, ministry, month, isReady]);
const publish = (user, month, ministry = 'ALTAR_SERVERS', parish = ids.parish) =>
  as(user, `select public.publish_parish_month($1, $2, $3)`, [parish, ministry, month]);
const roster = (user, month, ministry = 'ALTAR_SERVERS') =>
  value(user, `select public.roster_month($1, $2, $3)`, [ids.parish, ministry, month]);
const progress = (user, month, ministry = 'ALTAR_SERVERS') =>
  value(user, `select public.roster_month_progress($1, $2, $3)`, [ids.parish, ministry, month]);
const editor = (user, mass, ministry = 'ALTAR_SERVERS') =>
  value(user, `select public.mass_roster($1, $2)`, [mass, ministry]);
const candidates = (user, mass, skillIds, ministry = 'ALTAR_SERVERS') =>
  as(user, `select * from public.roster_candidates($1, $2, $3)`, [mass, ministry, skillIds]);
const upcoming = (user) => as(user, `select * from public.my_upcoming_masses()`);
const visibleMasses = async (user, list) =>
  (await as(user, `select id from public.mass where id = any ($1)`, [list])).map((row) => row.id);

const monthState = async (community, month, ministry = 'ALTAR_SERVERS') => {
  const [row] = await rows(
    `select status, needs_review from public.community_month_roster
     where community_id = $1 and ministry = $2 and month = $3`,
    [community, ministry, month],
  );
  return row ? [row.status, row.needs_review] : null;
};
const entries = async (mass, ministry = 'ALTAR_SERVERS') =>
  (
    await rows(
      `select s.display_name,
         (select string_agg(k.name, ' / ' order by k.sort_order) from public.roster_entry_skill x
          join public.skill k on k.id = x.skill_id where x.roster_entry_id = e.id) as skills
       from public.roster_entry e
       join public.roster r on r.id = e.roster_id
       join public.altar_server s on s.id = e.altar_server_id
       where r.mass_id = $1 and r.ministry = $2 order by e.sort_order, e.created_at, e.id`,
      [mass, ministry],
    )
  ).map((row) => [row.display_name, row.skills]);

// Cria um servidor direto no banco, disponível aos domingos (manhã e noite) e com as funções pedidas.
async function addServer(name, { community, ministry = 'ALTAR_SERVERS', role = 'SERVER', user = null, can = [], also = [],
  parish, available = true, birthDate = '1995-01-01' } = {}) {
  const id = await scalar(
    `insert into public.altar_server
       (parish_id, home_community_id, ministry, full_name, display_name, birth_date, role, user_id, skills_set_at)
     values ($1, $2, $3, $4, $4, $5, $6, $7, now()) returning id`,
    [parish ?? ids.parish, community ?? ids.nsf, ministry, name, birthDate, ministry === 'ALTAR_SERVERS' ? role : null, user],
  );
  for (const skill of can) {
    await db.query(`insert into public.altar_server_skill (altar_server_id, skill_id) values ($1, $2)`, [id, skill]);
  }
  for (const other of also) {
    await db.query(`insert into public.altar_server_community values ($1, $2)`, [id, other]);
  }
  if (available) {
    await db.query(
      `insert into public.availability (altar_server_id, weekday, shift) values ($1, 0, 'MORNING'), ($1, 0, 'EVENING')`,
      [id],
    );
  }
  return id;
}

before(async () => {
  db = await createDatabase();
  today = await scalar(`select (now() at time zone 'America/Sao_Paulo')::date::text`);

  for (const [key, name] of [
    ['helena', 'Helena Prado'], // Admin
    ['ana', 'Ana Souza'], // coordenação dos Coroinhas
    ['rita', 'Rita Leitora'], // coordenação dos Leitores
    ['paulo', 'Paulo Mendes'], // liderança da SJO (Coroinhas)
    ['lia', 'Lia Campos'], // liderança da Matriz (Coroinhas)
    ['davi', 'Davi Rocha'], // servidor adulto
    ['maria', 'Maria Silva'], // responsável pelo Lucas
    ['bento', 'Bento Alves'], // Admin de outra paróquia
    ['fora', 'Sem Vínculo'],
  ]) {
    users[key] = await createUser(db, `${key}@exemplo.com`, name);
  }

  const parish = (name, user) =>
    scalar(`insert into public.parish (name, state, city, created_by) values ($1, 'SP', 'Campinas', $2) returning id`, [name, user]);
  ids.parish = await parish('Paróquia N. Sra. de Fátima', users.helena);
  ids.otherParish = await parish('Paróquia São Bento', users.bento);

  const community = (parishId, name, abbreviation, main = false) =>
    scalar(
      `insert into public.community (parish_id, name, abbreviation, is_main_church) values ($1, $2, $3, $4) returning id`,
      [parishId, name, abbreviation, main],
    );
  ids.nsf = await community(ids.parish, 'N. Sra. de Fátima', 'NSF', true);
  ids.sjo = await community(ids.parish, 'São José Operário', 'SJO');
  ids.sma = await community(ids.parish, 'São Miguel Arcanjo', 'SMA');
  ids.sbe = await community(ids.otherParish, 'São Bento', 'SBE', true);

  await db.query(
    `insert into public.membership (user_id, role, ministry, parish_id, community_id) values
       ($1, 'PARISH_ADMIN', null, $7, null),
       ($2, 'COORDINATOR', 'ALTAR_SERVERS', $7, null),
       ($3, 'COORDINATOR', 'LECTORS', $7, null),
       ($4, 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $7, $8),
       ($5, 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $7, $9),
       ($6, 'PARISH_ADMIN', null, $10, null)`,
    [users.helena, users.ana, users.rita, users.paulo, users.lia, users.bento, ids.parish, ids.sjo, ids.nsf, ids.otherParish],
  );

  for (const [key, name] of [
    ['principal', 'Cerimoniário Principal'],
    ['cross', 'Cruciferário'],
    ['bell', 'Sino'],
    ['thurifer', 'Turiferário'],
    ['reading', '1ª Leitura'],
  ]) {
    skills[key] = await scalar(`select id from public.skill where name = $1`, [name]);
  }

  const altar = [skills.cross, skills.bell];
  ids.lucas = await addServer('Lucas Silva', { can: altar, birthDate: '2014-03-10' });
  await db.query(
    `insert into public.guardian (altar_server_id, name, phone, user_id, consent_at)
     values ($1, 'Maria Silva', '19 99999-0000', $2, now())`,
    [ids.lucas, users.maria],
  );
  ids.davi = await addServer('Davi Rocha', {
    community: ids.sjo, role: 'MASTER_OF_CEREMONIES', user: users.davi, can: [skills.principal, ...altar], also: [ids.nsf],
  });
  ids.bia = await addServer('Bia Costa', { can: altar });
  ids.caio = await addServer('Caio Melo', { community: ids.sjo, can: altar, also: [ids.nsf] });
  // Da SMA, só serve lá.
  ids.nina = await addServer('Nina Reis', { community: ids.sma, can: altar });
  // Da Matriz, sem disponibilidade.
  ids.enzo = await addServer('Enzo Dias', { can: altar, available: false });
  // Da Matriz, sem a função de cruciferário.
  ids.gabi = await addServer('Gabi Luz', { can: [skills.bell] });
  ids.lector = await addServer('Rosa Leitora', { ministry: 'LECTORS', can: [skills.reading] });
  ids.stranger = await addServer('Otto Bento', { parish: ids.otherParish, community: ids.sbe, can: altar });
});

describe('who can build, and what stays closed', () => {
  const month = () => monthStart(1);

  before(async () => {
    ids.mainMass = await saveMass(users.helena, { date: sunday(1), time: '07:00', title: '1º Domingo' });
    ids.sjoMass = await saveMass(users.helena, { community_id: ids.sjo, date: sunday(1), time: '09:00' });
  });

  test('admin and the ministry coordination build any community; the leader only their own', async () => {
    await put(users.helena, ids.mainMass, ids.lucas, [skills.cross]);
    await put(users.ana, ids.sjoMass, ids.davi, [skills.principal]);
    await put(users.paulo, ids.sjoMass, ids.caio, [skills.bell]);
    await put(users.lia, ids.mainMass, ids.bia, [skills.bell]);
    await assert.rejects(put(users.paulo, ids.mainMass, ids.caio, [skills.cross]), /não pode montar a escala/);
    await assert.rejects(remove(users.paulo, ids.mainMass, ids.lucas), /não pode montar a escala/);
    await assert.rejects(move(users.paulo, ids.mainMass, ids.bia, true), /não pode montar a escala/);
    await assert.rejects(setGroup(users.paulo, ids.mainMass, 'Seminaristas'), /não pode montar a escala/);
    await assert.rejects(candidates(users.paulo, ids.mainMass, [skills.cross]), /não pode montar a escala/);
    await assert.rejects(ready(users.paulo, ids.nsf, month()), /não pode mudar a escala/);
    // Mas vê o rascunho de todas as comunidades (RF-86c), sem poder editar.
    const seen = await roster(users.paulo, month());
    assert.deepEqual(
      seen.masses.map((mass) => [mass.community_abbreviation, mass.can_edit, mass.entries.length]),
      [['NSF', false, 2], ['SJO', true, 2]],
    );
  });

  test('another ministry, another parish, altar servers, guardians and accounts without a role cannot write', async () => {
    for (const user of [users.rita, users.bento, users.davi, users.maria, users.fora]) {
      await assert.rejects(put(user, ids.mainMass, ids.caio, [skills.cross]), /não pode montar a escala/);
      await assert.rejects(remove(user, ids.mainMass, ids.lucas), /não pode montar a escala/);
      await assert.rejects(move(user, ids.mainMass, ids.bia, true), /não pode montar a escala/);
      await assert.rejects(setGroup(user, ids.mainMass, 'Seminaristas'), /não pode montar a escala/);
      await assert.rejects(excuse(user, ids.mainMass, ids.sjo), /não pode montar a escala/);
      await assert.rejects(candidates(user, ids.mainMass, [skills.cross]), /não pode montar a escala/);
      await assert.rejects(ready(user, ids.nsf, month()), /não pode mudar a escala/);
      await assert.rejects(publish(user, month()), /Só o Admin ou a coordenação/);
      await assert.rejects(progress(user, month()), /Só a equipe da pastoral/);
      assert.equal(await editor(user, ids.mainMass), null);
    }
    // A coordenação de outra pastoral monta a própria escala na mesma missa (Q18).
    await put(users.rita, ids.mainMass, ids.lector, [skills.reading], { ministry: 'LECTORS' });
    assert.deepEqual(await entries(ids.mainMass, 'LECTORS'), [['Rosa Leitora', '1ª Leitura']]);
    assert.deepEqual(await entries(ids.mainMass), [['Lucas Silva', 'Cruciferário'], ['Bia Costa', 'Sino']]);
    for (const user of [users.rita, users.bento, users.fora]) {
      await assert.rejects(roster(user, month()), /não tem acesso/);
      assert.deepEqual(await as(user, `select id from public.roster where ministry = 'ALTAR_SERVERS'`), []);
    }
  });

  test('nobody writes the roster tables directly, and the internal functions are closed', async () => {
    const attempts = [
      `insert into public.roster (mass_id, ministry) values ('${ids.mainMass}', 'MINISTERS')`,
      `update public.roster set assigned_group = 'Seminaristas'`,
      `delete from public.roster`,
      `insert into public.roster_entry (roster_id) values ('${ids.mainMass}')`,
      `update public.roster_entry set sort_order = 9`,
      `delete from public.roster_entry`,
      `insert into public.roster_entry_skill values ('${ids.mainMass}', '${skills.bell}')`,
      `delete from public.roster_entry_skill`,
      `insert into public.community_month_roster (community_id, ministry, month) values ('${ids.nsf}', 'LECTORS', '2027-01-01')`,
      `update public.community_month_roster set status = 'READY'`,
      `delete from public.community_month_roster`,
      `insert into public.parish_month_roster (parish_id, ministry, month) values ('${ids.parish}', 'LECTORS', '2027-01-01')`,
      `update public.parish_month_roster set status = 'DRAFT'`,
      `delete from public.parish_month_roster`,
      `insert into public.mass_excused_community values ('${ids.mainMass}', '${ids.sjo}', 'LECTORS')`,
      `delete from public.mass_excused_community`,
      `select public.open_mass_for_roster('${ids.mainMass}', 'ALTAR_SERVERS')`,
      `select public.finish_roster_change('${ids.mainMass}', 'X')`,
      `select public.roster_entries_json('${ids.mainMass}', now(), true)`,
      `select public.check_roster_revision('${ids.mainMass}', 'ALTAR_SERVERS', null)`,
    ];
    for (const user of [users.helena, users.paulo]) {
      for (const sql of attempts) {
        await assert.rejects(asUser(db, user, () => db.query(sql)), /permission denied/, sql);
      }
    }
  });

  test('visitors cannot call or read anything', async () => {
    const calls = [
      `select public.save_roster_entry('${ids.mainMass}', 'ALTAR_SERVERS', null, '${ids.bia}', array[]::uuid[])`,
      `select public.remove_roster_entry('${ids.mainMass}', null)`,
      `select public.move_roster_entry('${ids.mainMass}', null, true)`,
      `select public.set_roster_group('${ids.mainMass}', 'ALTAR_SERVERS', null, 'X')`,
      `select public.set_mass_community_excused('${ids.mainMass}', 'ALTAR_SERVERS', '${ids.nsf}', true)`,
      `select public.set_community_month_ready('${ids.nsf}', 'ALTAR_SERVERS', '${month()}', true)`,
      `select public.publish_parish_month('${ids.parish}', 'ALTAR_SERVERS', '${month()}')`,
      `select * from public.roster_scopes()`,
      `select public.roster_month('${ids.parish}', 'ALTAR_SERVERS', '${month()}')`,
      `select public.mass_roster('${ids.mainMass}', 'ALTAR_SERVERS')`,
      `select * from public.roster_candidates('${ids.mainMass}', 'ALTAR_SERVERS', array[]::uuid[])`,
      `select public.roster_month_progress('${ids.parish}', 'ALTAR_SERVERS', '${month()}')`,
      `select * from public.my_upcoming_masses()`,
      `select * from public.roster`,
      `select * from public.roster_entry`,
      `select * from public.community_month_roster`,
      `select * from public.parish_month_roster`,
    ];
    await db.exec(`set role anon`);
    try {
      for (const sql of calls) await assert.rejects(db.query(sql), /permission denied/, sql);
    } finally {
      await db.exec(`reset role`);
    }
  });

  test('each person gets the ministries they can see', async () => {
    const scopes = async (user) =>
      (await as(user, `select ministry, is_team, can_publish from public.roster_scopes()`)).map((row) => [
        row.ministry, row.is_team, row.can_publish,
      ]);
    assert.equal((await scopes(users.helena)).length, 4);
    assert.ok((await scopes(users.helena)).every(([, team, can]) => team && can));
    assert.deepEqual(await scopes(users.ana), [['ALTAR_SERVERS', true, true]]);
    assert.deepEqual(await scopes(users.paulo), [['ALTAR_SERVERS', true, false]]);
    assert.deepEqual(await scopes(users.maria), [['ALTAR_SERVERS', false, false]]);
    assert.deepEqual(await scopes(users.davi), [['ALTAR_SERVERS', false, false]]);
    assert.deepEqual(await scopes(users.fora), []);
  });
});

describe('building a roster', () => {
  const month = () => monthStart(2);

  before(async () => {
    ids.build = await saveMass(users.helena, { date: sunday(2), time: '07:00' });
  });

  test('the database checks ministry, parish, active record, functions and role', async () => {
    const mass = ids.build;
    await assert.rejects(put(users.ana, mass, ids.lector, [skills.cross]), /nesta pastoral da paróquia/);
    await assert.rejects(put(users.ana, mass, ids.stranger, [skills.cross]), /nesta pastoral da paróquia/);
    await assert.rejects(put(users.ana, mass, ids.bia, [skills.reading]), /Função não encontrada/);
    await assert.rejects(put(users.ana, mass, ids.bia, []), /pelo menos uma função/);
    const off = await addServer('Saulo Lima', { can: [skills.bell] });
    await as(users.ana, `select public.set_altar_server_active($1, false)`, [off]);
    await assert.rejects(put(users.ana, mass, off, [skills.bell]), /desativado/);

    // Função não registrada: só ignorando o filtro de propósito.
    await assert.rejects(put(users.ana, mass, ids.gabi, [skills.cross]), (error) => {
      assert.equal(error.message, 'Gabi Luz não tem a função "Cruciferário" registrada.');
      assert.equal(error.hint, 'MISSING_SKILL');
      assert.equal(error.code, 'P0001');
      return true;
    });
    await put(users.ana, mass, ids.gabi, [skills.cross], { ignore: true });
    // Quem já está com a função não precisa ignorar de novo para ganhar outra que tem.
    await put(users.ana, mass, ids.gabi, [skills.cross, skills.bell]);
    // Cargo: nem ignorando o filtro (RF-66).
    await assert.rejects(put(users.ana, mass, ids.gabi, [skills.principal], { ignore: true }), /só para cerimoniários/);
    await remove(users.ana, mass, ids.gabi);
    assert.equal(await revision(mass), null);
  });

  test('a server appears once per roster, with the functions together', async () => {
    const mass = ids.build;
    await put(users.ana, mass, ids.lucas, [skills.cross]);
    await put(users.ana, mass, ids.lucas, [skills.bell, skills.cross, skills.bell]);
    await put(users.ana, mass, ids.bia, [skills.bell]);
    assert.deepEqual(await entries(mass), [['Lucas Silva', 'Cruciferário / Sino'], ['Bia Costa', 'Sino']]);
  });

  test('two people editing the same roster never overwrite each other in silence', async () => {
    const mass = ids.build;
    const seen = await revision(mass);
    await put(users.lia, mass, ids.davi, [skills.principal], { seen });
    const stale = (error) => {
      assert.match(error.message, /Outra pessoa alterou esta escala/);
      assert.equal(error.hint, 'STALE_ROSTER');
      return true;
    };
    await assert.rejects(put(users.ana, mass, ids.lucas, [skills.bell], { seen }), stale);
    await assert.rejects(remove(users.ana, mass, ids.lucas, seen), stale);
    await assert.rejects(move(users.ana, mass, ids.bia, true, seen), stale);
    await assert.rejects(setGroup(users.ana, mass, 'Seminaristas', { seen }), stale);
    // Quem não viu escala nenhuma também é avisado quando já existe uma.
    await assert.rejects(put(users.ana, mass, ids.caio, [skills.bell], { seen: null }), stale);
    assert.equal((await entries(mass)).length, 3);
    assert.deepEqual((await entries(mass))[0], ['Lucas Silva', 'Cruciferário / Sino']);
  });

  test('the order can be changed', async () => {
    const mass = ids.build;
    const names = async () => (await entries(mass)).map(([name]) => name);
    await move(users.ana, mass, ids.davi, true);
    assert.deepEqual(await names(), ['Lucas Silva', 'Davi Rocha', 'Bia Costa']);
    await move(users.ana, mass, ids.lucas, false);
    assert.deepEqual(await names(), ['Davi Rocha', 'Lucas Silva', 'Bia Costa']);
    // Nas pontas, fica como está.
    await move(users.ana, mass, ids.davi, true);
    await move(users.ana, mass, ids.bia, false);
    assert.deepEqual(await names(), ['Davi Rocha', 'Lucas Silva', 'Bia Costa']);
  });

  test('a group replaces the list, never on top of it', async () => {
    const mass = ids.build;
    await assert.rejects(setGroup(users.ana, mass, 'Seminaristas'), /Remova os servidores/);
    for (const server of [ids.davi, ids.lucas, ids.bia]) await remove(users.ana, mass, server);
    await setGroup(users.ana, mass, '  Seminaristas  ');
    assert.equal((await editor(users.ana, mass)).group, 'Seminaristas');
    await assert.rejects(put(users.ana, mass, ids.bia, [skills.bell]), /está com um grupo/);
    await assert.rejects(setGroup(users.ana, mass, 'x'.repeat(81)), /até 80 letras/);
    await setGroup(users.ana, mass, '');
    assert.equal(await revision(mass), null);
    const [found] = await rows(`select data from public.audit_log where entity_id = $1 and data::text ~* 'seminar'`, [mass]);
    assert.equal(found, undefined);
  });

  test('a canceled mass has no changes to its roster', async () => {
    const mass = await saveMass(users.helena, { date: sunday(2), time: '16:00' });
    await put(users.ana, mass, ids.bia, [skills.bell]);
    await setCanceled(users.helena, mass, true);
    await assert.rejects(put(users.ana, mass, ids.lucas, [skills.bell]), /cancelada/);
    await assert.rejects(remove(users.ana, mass, ids.bia), /cancelada/);
    assert.equal((await entries(mass)).length, 1);
    assert.deepEqual(await monthState(ids.nsf, month()), ['IN_PROGRESS', false]);
  });
});

describe('candidates', () => {
  const names = (list) => list.map((row) => row.display_name);

  before(async () => {
    // As contagens deste bloco não dependem do que os anteriores montaram.
    await db.query(`delete from public.roster`);
    ids.target = await saveMass(users.helena, { date: sunday(4, 3), time: '07:00' });
    // Histórico. Os 12 meses que terminam no mês da missa (4) começam no mês -7; o -8 já não conta.
    const past = async (offset, server, skill) => {
      const mass = await scalar(
        `insert into public.mass (community_id, starts_at) values ($1, ($2::date + time '07:00') at time zone 'America/Sao_Paulo') returning id`,
        [ids.nsf, sunday(offset)],
      );
      const rosterId = await scalar(`insert into public.roster (mass_id, ministry) values ($1, 'ALTAR_SERVERS') returning id`, [mass]);
      const entry = await scalar(
        `insert into public.roster_entry (roster_id, altar_server_id) values ($1, $2) returning id`,
        [rosterId, server],
      );
      await db.query(`insert into public.roster_entry_skill values ($1, $2)`, [entry, skill]);
    };
    await past(-7, ids.bia, skills.cross);
    await past(-7, ids.lucas, skills.cross);
    await past(-7, ids.bia, skills.cross);
    await past(-7, ids.gabi, skills.cross);
    for (let i = 0; i < 3; i += 1) await past(-7, ids.davi, skills.cross);
    for (let i = 0; i < 5; i += 1) await past(-8, ids.caio, skills.cross);
    await past(-7, ids.lucas, skills.bell);
    // No mês da missa, o Davi já está em outra missa, em outra função; e no mesmo horário, na SJO.
    ids.sameTime = await saveMass(users.helena, { community_id: ids.sjo, date: sunday(4, 3), time: '07:00' });
    await put(users.ana, ids.sameTime, ids.davi, [skills.bell]);
  });

  test('eligible first, the home community before the others, then whoever did less', async () => {
    const list = await candidates(users.ana, ids.target, [skills.cross]);
    assert.deepEqual(
      list.map((row) => [row.display_name, row.eligible, row.is_home, row.skill_count, row.month_count]),
      [
        // Atendem a tudo, da Matriz: quem fez menos a função.
        ['Lucas Silva', true, true, 1, 0],
        ['Bia Costa', true, true, 2, 0],
        // Atendem a tudo, de outras comunidades. O que foi há 12 meses não conta para o Caio.
        ['Caio Melo', true, false, 0, 0],
        ['Davi Rocha', true, false, 3, 1],
        // Falta alguma coisa.
        ['Gabi Luz', false, true, 1, 0],
        ['Enzo Dias', false, true, 0, 0],
        ['Nina Reis', false, false, 0, 0],
      ].sort((a, b) => Number(b[1]) - Number(a[1]) || Number(b[2]) - Number(a[2]) || a[3] - b[3] || a[4] - b[4]),
    );
    const reason = Object.fromEntries(list.map((row) => [row.display_name, row]));
    assert.deepEqual(reason['Gabi Luz'].missing_skill_ids, [skills.cross]);
    assert.equal(reason['Enzo Dias'].available, false);
    assert.equal(reason['Nina Reis'].serves_community, false);
    // Aviso de outra missa no mesmo horário (RF-82).
    assert.equal(reason['Davi Rocha'].conflict, 'SJO');
    assert.equal(reason['Caio Melo'].conflict, null);
  });

  test('ties on the function are broken by the number of masses in the month', async () => {
    const extra = await saveMass(users.helena, { community_id: ids.sjo, date: sunday(4, 2), time: '09:00' });
    await put(users.ana, extra, ids.bia, [skills.bell]);
    // Lucas e Bia fizeram Sino uma vez; a Bia já está em uma missa do mês, então vem depois.
    const list = await candidates(users.ana, ids.target, [skills.bell]);
    assert.deepEqual(
      list.slice(0, 3).map((row) => [row.display_name, row.skill_count, row.month_count]),
      [['Gabi Luz', 0, 0], ['Lucas Silva', 1, 0], ['Bia Costa', 1, 1]],
    );
    await remove(users.ana, extra, ids.bia);
  });

  test('cerimoniário functions list only cerimoniários, and who is already in is left out', async () => {
    assert.deepEqual(names(await candidates(users.ana, ids.target, [skills.principal])), ['Davi Rocha']);
    await put(users.ana, ids.target, ids.bia, [skills.cross]);
    assert.ok(!names(await candidates(users.ana, ids.target, [skills.cross])).includes('Bia Costa'));
    // A missa que está sendo montada não entra nas contagens.
    const davi = (await candidates(users.ana, ids.target, [skills.cross])).find((row) => row.display_name === 'Davi Rocha');
    assert.equal(davi.month_count, 1);
  });

  test('the shift follows the time of the mass', async () => {
    const midday = await saveMass(users.helena, { date: sunday(4, 2), time: '11:00' });
    const afternoon = await saveMass(users.helena, { date: sunday(4, 2), time: '15:00' });
    assert.ok((await candidates(users.ana, midday, [skills.bell])).every((row) => !row.available));
    assert.ok((await candidates(users.ana, afternoon, [skills.bell])).some((row) => row.available));
  });
});

describe('ready, reopen and publish', () => {
  const month = () => monthStart(5);

  before(async () => {
    ids.pNsf = await saveMass(users.helena, { date: sunday(5), time: '07:00', title: 'Matriz' });
    ids.pSjo = await saveMass(users.helena, { community_id: ids.sjo, date: sunday(5), time: '09:00' });
    await put(users.lia, ids.pNsf, ids.lucas, [skills.cross]);
  });

  test('the progress shows the state of each community, what is filled and what is missing', async () => {
    const seen = await progress(users.paulo, month());
    assert.equal(seen.published_at, null);
    assert.equal(seen.can_publish, false);
    assert.equal(seen.missing_dates, false);
    assert.deepEqual(
      seen.communities.map((item) => [item.abbreviation, item.status, item.total, item.filled, item.missing.length, item.can_manage]),
      [['NSF', 'IN_PROGRESS', 1, 1, 0, false], ['SJO', 'NOT_STARTED', 1, 0, 1, true]],
    );
    assert.deepEqual(seen.conflicts, []);
  });

  test('the same server in two communities at the same time is a conflict', async () => {
    const clash = await saveMass(users.helena, { community_id: ids.sjo, date: sunday(5), time: '07:00' });
    await put(users.paulo, clash, ids.lucas, [skills.bell]);
    const seen = await progress(users.ana, month());
    assert.deepEqual(seen.conflicts.map((item) => [item.name, item.masses.map((mass) => mass.community)]), [
      ['Lucas Silva', ['NSF', 'SJO']],
    ]);
    // Cancelada, deixa de contar como conflito e como faltante.
    await setCanceled(users.helena, clash, true);
    const after = await progress(users.ana, month());
    assert.deepEqual(after.conflicts, []);
    assert.equal(after.communities[1].total, 1);
  });

  test('publishing needs every community with masses ready, and only coordination or Admin', async () => {
    await assert.rejects(publish(users.ana, month()), /falta marcar como pronta a escala de: N\. Sra\. de Fátima, São José Operário\./);
    await ready(users.lia, ids.nsf, month());
    assert.deepEqual(await monthState(ids.nsf, month()), ['READY', false]);
    await assert.rejects(publish(users.ana, month()), /a escala de: São José Operário\./);
    // Pronta, a escala só muda depois de reaberta.
    await assert.rejects(put(users.lia, ids.pNsf, ids.bia, [skills.bell]), /Reabra o mês/);
    await assert.rejects(put(users.ana, ids.pNsf, ids.bia, [skills.bell]), /Reabra o mês/);
    await assert.rejects(remove(users.lia, ids.pNsf, ids.lucas), /Reabra o mês/);
    await assert.rejects(ready(users.paulo, ids.nsf, month(), false), /não pode mudar/);
    await ready(users.lia, ids.nsf, month(), false);
    assert.deepEqual(await monthState(ids.nsf, month()), ['IN_PROGRESS', false]);
    await put(users.lia, ids.pNsf, ids.bia, [skills.bell]);

    await ready(users.lia, ids.nsf, month());
    // Uma comunidade sem missa no mês não é marcada nem impede a publicação.
    await assert.rejects(ready(users.ana, ids.sma, month()), /Não há missa nesta comunidade/);
    // Pode marcar como pronta com missa sem escala: nem toda missa precisa da pastoral.
    await ready(users.paulo, ids.sjo, month());
    await assert.rejects(publish(users.paulo, month()), /Só o Admin ou a coordenação/);
    await assert.rejects(publish(users.rita, month()), /Só o Admin ou a coordenação/);
  });

  test('before publication the server sees nothing of the month', async () => {
    for (const user of [users.maria, users.davi]) {
      assert.deepEqual(await roster(user, month()), { published_at: null, masses: [], servers: [] });
      assert.deepEqual(await visibleMasses(user, [ids.pNsf, ids.pSjo]), []);
      assert.deepEqual(await upcoming(user), []);
      assert.deepEqual(await as(user, `select id from public.roster_entry`), []);
      assert.deepEqual(await as(user, `select * from public.community_month_roster`), []);
    }
    // A equipe continua vendo as missas.
    for (const user of [users.helena, users.paulo, users.rita]) {
      assert.equal((await visibleMasses(user, [ids.pNsf, ids.pSjo])).length, 2);
    }
    assert.deepEqual(await visibleMasses(users.bento, [ids.pNsf]), []);
  });

  test('published, the server sees the whole month of their ministry, and nothing of the others', async () => {
    await publish(users.ana, month());
    // Publicar de novo não faz nada.
    await publish(users.helena, month());
    const seen = await roster(users.maria, month());
    assert.ok(seen.published_at);
    assert.deepEqual(
      seen.masses.filter((mass) => !mass.canceled).map((mass) => [mass.community_abbreviation, mass.can_edit,
        mass.entries.map((entry) => [entry.name, entry.abbreviation, entry.skills.map((skill) => skill.name)])]),
      [
        ['NSF', false, [['Lucas Silva', 'NSF', ['Cruciferário']], ['Bia Costa', 'NSF', ['Sino']]]],
        ['SJO', false, []],
      ],
    );
    // O que só a equipe usa não vai para o servidor.
    assert.ok(seen.masses.every((mass) => mass.entries.every((entry) => !('registered_skill_ids' in entry))));
    assert.ok((await visibleMasses(users.maria, [ids.pNsf, ids.pSjo])).length === 2);
    assert.equal((await as(users.maria, `select id from public.roster_entry`)).length >= 2, true);
    assert.deepEqual(
      (await upcoming(users.maria)).filter((row) => row.mass_id === ids.pNsf).map((row) => [row.server_name, row.skills]),
      [['Lucas Silva', ['Cruciferário']]],
    );
    // Davi não está escalado em nada deste mês.
    assert.deepEqual(await upcoming(users.davi), []);
    // Os Leitores não foram publicados.
    await assert.rejects(roster(users.maria, month(), 'LECTORS'), /não tem acesso/);
    assert.equal(await editor(users.maria, ids.pNsf), null);
    await assert.rejects(progress(users.maria, month()), /Só a equipe/);
    assert.deepEqual(await visibleMasses(users.fora, [ids.pNsf]), []);
    assert.deepEqual(await visibleMasses(users.bento, [ids.pNsf]), []);
  });

  test('after publication the roster is adjusted without reopening', async () => {
    await assert.rejects(ready(users.lia, ids.nsf, month(), false), /já foi publicada/);
    await put(users.lia, ids.pNsf, ids.davi, [skills.principal]);
    assert.deepEqual(await monthState(ids.nsf, month()), ['READY', false]);
    assert.equal((await upcoming(users.davi)).length, 1);
  });
});

describe('a deactivated community', () => {
  const month = () => monthStart(12);
  const setActive = (active) => as(users.helena, `select public.set_community_active($1, $2)`, [ids.chapel, active]);

  // Sem servidores de origem: só assim uma comunidade pode ser desativada.
  before(async () => {
    ids.chapel = await value(users.helena, `select public.save_community($1, null, 'Capela Antiga', 'CAP')`, [ids.parish]);
  });

  test('neither appears in the progress nor holds the publication, unless it is reactivated', async () => {
    await saveMass(users.helena, { date: sunday(12), time: '07:00' });
    const left = await saveMass(users.helena, { community_id: ids.chapel, date: sunday(12), time: '09:00' });
    await ready(users.lia, ids.nsf, month());
    await assert.rejects(publish(users.ana, month()), /a escala de: Capela Antiga\./);

    await setActive(false);
    assert.deepEqual((await progress(users.ana, month())).communities.map((item) => item.abbreviation), ['NSF']);
    // A missa que ficou continua no mês, para a equipe cancelar se for o caso.
    assert.ok((await roster(users.ana, month())).masses.some((mass) => mass.id === left));

    await setActive(true);
    await assert.rejects(publish(users.ana, month()), /a escala de: Capela Antiga\./);
    await setActive(false);
    await publish(users.ana, month());
    assert.ok((await progress(users.ana, month())).published_at);
  });

  test('a month with masses only there has nothing to publish', async () => {
    await setActive(true);
    await saveMass(users.helena, { community_id: ids.chapel, date: sunday(13), time: '09:00' });
    await setActive(false);
    await assert.rejects(publish(users.ana, monthStart(13)), /Não há missa neste mês para publicar/);
  });
});

describe('an emptied roster does not hold the mass', () => {
  test('after removing everyone, or the group, the mass can be deleted and follows the series again', async () => {
    const mass = await saveMass(users.helena, { date: sunday(3), time: '07:00' });
    await put(users.ana, mass, ids.bia, [skills.bell]);
    await assert.rejects(deleteMass(users.helena, mass), /tem escala/);
    await remove(users.ana, mass, ids.bia);
    const [listed] = await as(users.helena, `select has_roster from public.list_masses(p_mass_id => $1)`, [mass]);
    assert.equal(listed.has_roster, false);
    await setGroup(users.ana, mass, 'Seminaristas');
    await assert.rejects(deleteMass(users.helena, mass), /tem escala/);
    await setGroup(users.ana, mass, null);
    await deleteMass(users.helena, mass);
    assert.equal(await scalar(`select count(*)::int from public.mass where id = $1`, [mass]), 0);
  });
});

describe('a mass that changes after the month was ready or published', () => {
  const month = () => monthStart(6);
  const after = () => monthStart(7);
  const state = () => monthState(ids.nsf, month());

  before(async () => {
    ids.mMain = await saveMass(users.helena, { date: sunday(6), time: '07:00' });
    ids.mOther = await saveMass(users.helena, { community_id: ids.sjo, date: sunday(6), time: '09:00' });
    await put(users.ana, ids.mMain, ids.lucas, [skills.cross]);
    await ready(users.ana, ids.nsf, month());
    await ready(users.ana, ids.sjo, month());
  });

  test('a new mass brings the ready month back to in progress and blocks publishing', async () => {
    ids.mNew = await saveMass(users.helena, { date: sunday(6, 2), time: '07:00' });
    assert.deepEqual(await state(), ['IN_PROGRESS', true]);
    assert.deepEqual(await monthState(ids.sjo, month()), ['READY', false]);
    await assert.rejects(publish(users.ana, month()), /N\. Sra\. de Fátima/);
    await ready(users.ana, ids.nsf, month());
    assert.deepEqual(await state(), ['READY', false]);
  });

  test('canceling keeps the month ready and the people; restoring asks for a new look', async () => {
    await setCanceled(users.helena, ids.mMain, true);
    assert.deepEqual(await state(), ['READY', false]);
    assert.equal((await entries(ids.mMain)).length, 1);
    await setCanceled(users.helena, ids.mMain, false);
    assert.deepEqual(await state(), ['IN_PROGRESS', true]);
    assert.equal((await entries(ids.mMain)).length, 1);
    await ready(users.ana, ids.nsf, month());
  });

  test('title and notes do not reopen; time does, and the people stay', async () => {
    await saveMass(users.helena, { date: sunday(6), time: '07:00', title: 'Outro título', notes: 'Obs.' }, { id: ids.mMain });
    assert.deepEqual(await state(), ['READY', false]);
    await saveMass(users.helena, { date: sunday(6), time: '08:00' }, { id: ids.mMain });
    assert.deepEqual(await state(), ['IN_PROGRESS', true]);
    assert.deepEqual(await entries(ids.mMain), [['Lucas Silva', 'Cruciferário']]);
    await ready(users.ana, ids.nsf, month());
  });

  test('moving to another community reopens the destination and keeps the people', async () => {
    await saveMass(users.helena, { community_id: ids.sjo, date: sunday(6), time: '08:00' }, { id: ids.mMain });
    assert.deepEqual(await monthState(ids.sjo, month()), ['IN_PROGRESS', true]);
    assert.deepEqual(await state(), ['READY', false]);
    assert.equal((await entries(ids.mMain)).length, 1);
    await saveMass(users.helena, { date: sunday(6), time: '08:00' }, { id: ids.mMain });
    await ready(users.ana, ids.nsf, month());
    await ready(users.ana, ids.sjo, month());
  });

  test('published stays published, with the community marked for review, until it is ready again', async () => {
    await publish(users.ana, month());
    await saveMass(users.helena, { date: sunday(6), time: '18:00' }, { id: ids.mMain });
    assert.deepEqual(await state(), ['IN_PROGRESS', true]);
    assert.ok((await roster(users.maria, month())).published_at);
    assert.equal((await upcoming(users.maria)).find((row) => row.mass_id === ids.mMain).local_time, '18:00');
    await put(users.lia, ids.mMain, ids.bia, [skills.bell]);
    await ready(users.lia, ids.nsf, month());
    assert.deepEqual(await state(), ['READY', false]);
    // Cancelada depois de publicada: continua aparecendo, identificada.
    await setCanceled(users.helena, ids.mMain, true);
    assert.equal((await upcoming(users.maria)).find((row) => row.mass_id === ids.mMain).canceled, true);
    assert.deepEqual(await state(), ['READY', false]);
    await setCanceled(users.helena, ids.mMain, false);
  });

  test('a mass moved to a ready month reopens that month', async () => {
    const later = await saveMass(users.helena, { date: sunday(7), time: '07:00' });
    await ready(users.ana, ids.nsf, month());
    await ready(users.ana, ids.nsf, after());
    await saveMass(users.helena, { date: sunday(7, 2), time: '07:00' }, { id: ids.mNew });
    assert.deepEqual(await monthState(ids.nsf, after()), ['IN_PROGRESS', true]);
    assert.deepEqual(await state(), ['READY', false]);
    assert.ok(later);
  });
});

describe('an altar server deactivated after being scheduled', () => {
  const month = () => monthStart(8);

  before(async () => {
    users.sara = await createUser(db, 'sara@exemplo.com', 'Sara Pinto');
    ids.ester = await addServer('Ester Pinto', { can: [skills.bell], birthDate: '2014-03-10' });
    await db.query(
      `insert into public.guardian (altar_server_id, name, phone, user_id, consent_at)
       values ($1, 'Sara Pinto', '19 99999-0000', $2, now())`,
      [ids.ester, users.sara],
    );
    ids.vFuture = await saveMass(users.helena, { date: sunday(8), time: '07:00' });
    await put(users.ana, ids.vFuture, ids.ester, [skills.bell]);
    ids.vPast = await scalar(
      `insert into public.mass (community_id, starts_at) values ($1, now() - interval '40 days') returning id`,
      [ids.nsf],
    );
    const rosterId = await scalar(`insert into public.roster (mass_id, ministry) values ($1, 'ALTAR_SERVERS') returning id`, [ids.vPast]);
    await db.query(`insert into public.roster_entry (roster_id, altar_server_id) values ($1, $2)`, [rosterId, ids.ester]);
    await ready(users.ana, ids.nsf, month());
    await publish(users.ana, month());
  });

  test('deleting the account keeps the history and flags the vacancy in future masses', async () => {
    assert.equal((await upcoming(users.sara)).length, 1);
    await as(users.sara, `select public.delete_own_account()`);
    assert.equal((await entries(ids.vFuture)).length, 1);
    assert.equal((await entries(ids.vPast)).length, 1);

    const [team] = (await roster(users.ana, month())).masses;
    assert.deepEqual([team.entries[0].vacant, team.entries[0].name], [true, 'Ester Pinto']);
    // Os servidores veem a vaga, sem o nome.
    const [family] = (await roster(users.maria, month())).masses;
    assert.deepEqual([family.entries[0].vacant, family.entries[0].name, family.entries[0].server_id], [true, null, null]);
    assert.ok(!(await roster(users.maria, month())).servers.some((server) => server.name === 'Ester Pinto'));

    const [community] = (await progress(users.ana, month())).communities;
    assert.deepEqual([community.filled, community.missing.length, community.vacancies.length], [0, 1, 1]);
    assert.ok(!(await candidates(users.ana, ids.vFuture, [skills.bell])).some((row) => row.display_name === 'Ester Pinto'));

    const pastMonth = await scalar(`select public.month_of(starts_at)::text from public.mass where id = $1`, [ids.vPast]);
    const past = (await roster(users.ana, pastMonth)).masses.find((mass) => mass.id === ids.vPast);
    assert.deepEqual([past.entries[0].vacant, past.entries[0].name], [false, 'Ester Pinto']);
  });

  test('the vacancy can be filled and removed, and a reactivated record returns', async () => {
    await as(users.ana, `select public.set_altar_server_active($1, true)`, [ids.ester]);
    assert.equal((await roster(users.ana, month())).masses[0].entries[0].vacant, false);
    await as(users.ana, `select public.set_altar_server_active($1, false)`, [ids.ester]);
    await put(users.ana, ids.vFuture, ids.bia, [skills.bell]);
    await remove(users.ana, ids.vFuture, ids.ester);
    assert.deepEqual(await entries(ids.vFuture), [['Bia Costa', 'Sino']]);
  });

  test('deleting the account of who published keeps the month published', async () => {
    users.temp = await createUser(db, 'temp@exemplo.com', 'Temporária');
    await db.query(
      `insert into public.membership (user_id, role, ministry, parish_id) values ($1, 'COORDINATOR', 'LECTORS', $2)`,
      [users.temp, ids.parish],
    );
    await put(users.temp, ids.vFuture, ids.lector, [skills.reading], { ministry: 'LECTORS' });
    await ready(users.temp, ids.nsf, month(), true, 'LECTORS');
    await publish(users.temp, month(), 'LECTORS');
    await as(users.temp, `select public.delete_own_account()`);
    const [published] = await rows(
      `select status, published_by from public.parish_month_roster where ministry = 'LECTORS' and month = $1`,
      [month()],
    );
    assert.deepEqual(published, { status: 'PUBLISHED', published_by: null });
    assert.equal((await entries(ids.vFuture, 'LECTORS')).length, 1);
  });
});

describe('Todos de Vestes', () => {
  const month = () => monthStart(9);
  const summoned = async (user) => (await upcoming(user)).filter((row) => row.mass_id === ids.vested);

  before(async () => {
    ids.vested = await saveMass(users.helena, { date: sunday(9), time: '18:00', all_vested: true });
    ids.plain = await saveMass(users.helena, { date: sunday(9), time: '07:00' });
  });

  test('every active server of the ministry is summoned, and excused communities are per ministry', async () => {
    await assert.rejects(excuse(users.ana, ids.plain, ids.sjo), /Só as missas de Todos de Vestes/);
    await assert.rejects(excuse(users.ana, ids.vested, ids.sbe), /não encontrada nesta paróquia/);
    await assert.rejects(excuse(users.paulo, ids.vested, ids.sjo), /não pode montar/);
    await excuse(users.ana, ids.vested, ids.sjo);
    await excuse(users.ana, ids.vested, ids.sjo);
    const flags = async (ministry) =>
      (await editor(users.helena, ids.vested, ministry)).communities.filter((item) => item.excused).map((item) => item.abbreviation);
    assert.deepEqual(await flags('ALTAR_SERVERS'), ['SJO']);
    assert.deepEqual(await flags('LECTORS'), []);

    await ready(users.ana, ids.nsf, month());
    assert.deepEqual(await summoned(users.maria), []);
    await publish(users.ana, month());
    assert.deepEqual(
      (await summoned(users.maria)).map((row) => [row.server_name, row.all_vested, row.skills]),
      [['Lucas Silva', true, []]],
    );
    // Da comunidade dispensada, não é convocado; com função, aparece mesmo assim.
    assert.deepEqual(await summoned(users.davi), []);
    await put(users.ana, ids.vested, ids.davi, [skills.principal]);
    assert.deepEqual((await summoned(users.davi)).map((row) => row.skills), [['Cerimoniário Principal']]);
    await excuse(users.ana, ids.vested, ids.sjo, false);
    await remove(users.ana, ids.vested, ids.davi);
    assert.equal((await summoned(users.davi)).length, 1);
  });
});

describe('recurring dates still to be generated', () => {
  test('a month with missing dates cannot be marked ready or published', async () => {
    const month = monthStart(10);
    const recurrence = await value(users.helena, `select public.save_mass_recurrence(null, $1, true)`, [
      JSON.stringify({ community_id: ids.sma, weekday: 2, time: '19:00', mass_type: 'WEEKDAY', starts_on: today }),
    ]);
    await ready(users.ana, ids.sma, month);
    // Como se o limite da geração ainda não tivesse chegado ao mês.
    await db.query(`delete from public.mass where recurrence_id = $1 and recurrence_date >= $2`, [recurrence, month]);
    await db.query(`update public.mass_recurrence set generated_until = $2::date - 1 where id = $1`, [recurrence, month]);

    assert.equal((await progress(users.ana, month)).missing_dates, true);
    await assert.rejects(publish(users.ana, month), /datas de missas recorrentes para gerar/);
    await assert.rejects(ready(users.ana, ids.sma, month), /datas de missas recorrentes para gerar/);
    // Completar as datas traz o mês de volta para "em andamento".
    await as(users.paulo, `select public.extend_mass_recurrences($1)`, [ids.parish]);
    assert.equal((await progress(users.ana, month)).missing_dates, false);
    assert.deepEqual(await monthState(ids.sma, month), ['IN_PROGRESS', true]);
    await ready(users.ana, ids.sma, month);
    await publish(users.ana, month);
  });

  test('a month beyond the horizon cannot be published while a series covers it', async () => {
    const month = monthStart(14);
    await saveMass(users.helena, { date: addDays(month, 3), time: '07:00' });
    await assert.rejects(publish(users.ana, month), /datas de missas recorrentes para gerar/);
  });
});

describe('deleting the parish', () => {
  test('takes the rosters with it', async () => {
    await db.query(`select public.delete_parish($1)`, [ids.parish]);
    for (const table of ['roster', 'roster_entry', 'roster_entry_skill', 'community_month_roster', 'parish_month_roster',
      'mass_excused_community', 'mass']) {
      assert.equal(await scalar(`select count(*)::int from public.${table}`), 0, table);
    }
  });
});
