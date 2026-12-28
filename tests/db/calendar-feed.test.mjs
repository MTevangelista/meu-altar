// Testes do link de assinatura do calendário (20261228000400_calendar_feed.sql).
// Rodar com: npm run db:test
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { asUser, createDatabase, createUser } from './pglite.mjs';

let db;
const users = {};
const ids = {};

async function scalar(sql, params = []) {
  const { rows } = await db.query(sql, params);
  return rows[0] ? Object.values(rows[0])[0] : undefined;
}

const value = async (user, sql, params = []) =>
  Object.values((await asUser(db, user, async () => (await db.query(sql, params)).rows))[0] ?? {})[0];

const createLink = (user) => value(user, `select public.create_calendar_feed()`);
const linkSince = (user) => value(user, `select public.my_calendar_feed()`);
const removeLink = (user) => value(user, `select public.delete_calendar_feed()`);

// Como o aplicativo de calendário: sem login.
async function asVisitor(fn) {
  await db.exec(`set role anon`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
  }
}
const feed = (token) => asVisitor(() => scalar(`select public.get_calendar_feed($1)`, [token]));
const events = async (token) => (await feed(token)).events;

// Missa a "days" dias de hoje, no horário pedido de Brasília. Gravada direto: pode ser no passado.
const addMass = (community, days, { time = '19:00', title = null, allVested = false, canceled = false } = {}) =>
  scalar(
    `insert into public.mass (community_id, starts_at, title, all_vested, canceled)
     values ($1, (public.today_in_brazil() + $2::int + $3::time) at time zone 'America/Sao_Paulo', $4, $5, $6)
     returning id`,
    [community, days, time, title, allVested, canceled],
  );

const publish = (mass, ministry = 'ALTAR_SERVERS') =>
  db.query(
    `insert into public.parish_month_roster (parish_id, ministry, month, status, published_at)
     select c.parish_id, $2, public.month_of(m.starts_at), 'PUBLISHED', now()
     from public.mass m join public.community c on c.id = m.community_id where m.id = $1
     on conflict do nothing`,
    [mass, ministry],
  );

async function assign(mass, server, skills = []) {
  const roster = await scalar(
    `insert into public.roster (mass_id, ministry) values ($1, 'ALTAR_SERVERS')
     on conflict (mass_id, ministry) do update set updated_at = now() returning id`,
    [mass],
  );
  const entry = await scalar(
    `insert into public.roster_entry (roster_id, altar_server_id) values ($1, $2) returning id`,
    [roster, server],
  );
  for (const skill of skills) {
    await db.query(
      `insert into public.roster_entry_skill (roster_entry_id, skill_id) select $1, id from public.skill where name = $2`,
      [entry, skill],
    );
  }
}

const addServer = (name, { community, user = null, parish, active = true } = {}) =>
  scalar(
    `insert into public.altar_server
       (parish_id, home_community_id, ministry, full_name, display_name, birth_date, role, user_id, skills_set_at, active)
     values ($1, $2, 'ALTAR_SERVERS', $3, $3, '1995-01-01', 'SERVER', $4, now(), $5) returning id`,
    [parish ?? ids.parish, community ?? ids.nsf, name, user, active],
  );

const addGuardian = (server, user) =>
  db.query(
    `insert into public.guardian (altar_server_id, name, phone, user_id, consent_at)
     values ($1, 'Responsável Fictício', '00 00000-0000', $2, now())`,
    [server, user],
  );

before(async () => {
  db = await createDatabase();
  for (const [key, name] of [
    ['marta', 'Marta Exemplo'], // serve e é responsável pelo Theo
    ['otavio', 'Otávio Exemplo'], // outro servidor
    ['admin', 'Admin Exemplo'],
    ['nobody', 'Sem Ficha'],
  ]) {
    users[key] = await createUser(db, `${key}@exemplo.com`, name);
  }
  ids.parish = await scalar(
    `insert into public.parish (name, state, city, created_by) values ('Paróquia Fictícia', 'SP', 'Campinas', $1) returning id`,
    [users.admin],
  );
  await db.query(`insert into public.membership (user_id, role, parish_id) values ($1, 'PARISH_ADMIN', $2)`, [
    users.admin,
    ids.parish,
  ]);
  const community = (name, abbreviation) =>
    scalar(`insert into public.community (parish_id, name, abbreviation) values ($1, $2, $3) returning id`, [
      ids.parish,
      name,
      abbreviation,
    ]);
  ids.nsf = await community('N. Sra. de Fátima', 'NSF');
  ids.sjo = await community('São José', 'SJO');

  ids.marta = await addServer('Marta Exemplo', { user: users.marta });
  ids.theo = await addServer('Theo Exemplo');
  ids.otavio = await addServer('Otávio Teste', { user: users.otavio, community: ids.sjo });
  await addGuardian(ids.theo, users.marta);

  // Meses bem separados do atual para "publicado" e "não publicado" não se misturarem.
  ids.mine = await addMass(ids.nsf, 2, { title: 'Missa da Graça' });
  ids.child = await addMass(ids.nsf, 3, { time: '07:00' });
  ids.vested = await addMass(ids.sjo, 4, { title: 'Solenidade', allVested: true });
  ids.canceled = await addMass(ids.nsf, 5, { canceled: true });
  ids.others = await addMass(ids.nsf, 6);
  ids.recent = await addMass(ids.nsf, -30);
  ids.old = await addMass(ids.nsf, -31);
  ids.draft = await addMass(ids.nsf, 75);

  await assign(ids.mine, ids.marta, ['Cruciferário', 'Sino']);
  await assign(ids.mine, ids.otavio, ['Turiferário']);
  await assign(ids.child, ids.theo, ['Sino']);
  await assign(ids.canceled, ids.marta, ['Sino']);
  await assign(ids.others, ids.otavio, ['Sino']);
  await assign(ids.recent, ids.marta, ['Sino']);
  await assign(ids.old, ids.marta, ['Sino']);
  await assign(ids.draft, ids.marta, ['Sino']);
  for (const mass of [ids.mine, ids.child, ids.vested, ids.canceled, ids.others, ids.recent, ids.old]) await publish(mass);
});

describe('calendar feed link', () => {
  test('a 256-bit token, with only its hash stored', async () => {
    assert.equal(await linkSince(users.marta), null);
    const token = await createLink(users.marta);
    assert.match(token, /^[0-9a-f]{64}$/);
    assert.notEqual(await linkSince(users.marta), null);
    const stored = await scalar(`select token_hash from public.calendar_feed where user_id = $1`, [users.marta]);
    assert.equal(stored, createHash('sha256').update(token).digest('hex'));
    // Nada de token na auditoria.
    assert.equal(await scalar(`select count(*)::int from public.audit_log where data::text like $1`, [`%${token}%`]), 0);
    ids.token = token;
  });

  test('own and dependent masses of published months, from 30 days ago on', async () => {
    const list = await events(ids.token);
    const seen = list.map((event) => [event.mass_id, event.server_id]);
    assert.deepEqual(seen, [
      [ids.recent, ids.marta],
      [ids.mine, ids.marta],
      [ids.child, ids.theo],
      // Todos de Vestes: convoca as duas fichas da conta, mesmo sem função.
      [ids.vested, ids.marta],
      [ids.vested, ids.theo],
      [ids.canceled, ids.marta],
    ]);
  });

  test('only the minimum about each mass, and the name only for dependents', async () => {
    const list = await events(ids.token);
    const mine = list.find((event) => event.mass_id === ids.mine);
    assert.deepEqual(Object.keys(mine).sort(), [
      'all_vested', 'canceled', 'community_name', 'mass_id', 'ministry', 'server_id', 'server_name', 'skills',
      'starts_at', 'title',
    ]);
    assert.equal(mine.server_name, null);
    assert.deepEqual(mine.skills, ['Cruciferário', 'Sino']);
    assert.equal(mine.community_name, 'N. Sra. de Fátima');
    assert.equal(list.find((event) => event.mass_id === ids.child).server_name, 'Theo Exemplo');
    assert.equal(list.find((event) => event.mass_id === ids.canceled).canceled, true);
    // Outra pessoa escalada na mesma missa não aparece.
    assert.ok(!JSON.stringify(list).includes('Otávio'));
    assert.ok(!JSON.stringify(list).includes('Turiferário'));
  });

  test('each account sees only its own', async () => {
    const token = await createLink(users.otavio);
    const list = await events(token);
    assert.deepEqual([...new Set(list.map((event) => event.server_id))], [ids.otavio]);
    assert.deepEqual(await events(await createLink(users.nobody)), []);
    // A equipe não recebe a escala dos outros pelo link.
    assert.deepEqual(await events(await createLink(users.admin)), []);
  });

  test('an excused community is not summoned', async () => {
    await db.query(
      `insert into public.mass_excused_community (mass_id, ministry, community_id) values ($1, 'ALTAR_SERVERS', $2)`,
      [ids.vested, ids.nsf],
    );
    assert.ok(!(await events(ids.token)).some((event) => event.mass_id === ids.vested));
    await db.query(`delete from public.mass_excused_community where mass_id = $1`, [ids.vested]);
  });

  test('a deactivated record leaves the calendar', async () => {
    await db.query(`update public.altar_server set active = false where id = $1`, [ids.theo]);
    assert.ok(!(await events(ids.token)).some((event) => event.server_id === ids.theo));
    await db.query(`update public.altar_server set active = true where id = $1`, [ids.theo]);
  });

  test('a wrong, replaced or turned off link answers like one that never existed', async () => {
    assert.equal(await feed('0'.repeat(64)), null);
    assert.equal(await feed(''), null);
    assert.equal(await feed(null), null);

    const next = await createLink(users.marta);
    assert.notEqual(next, ids.token);
    assert.equal(await feed(ids.token), null);
    assert.ok((await events(next)).length > 0);
    assert.equal(await scalar(`select count(*)::int from public.calendar_feed where user_id = $1`, [users.marta]), 1);

    await removeLink(users.marta);
    assert.equal(await feed(next), null);
    assert.equal(await linkSince(users.marta), null);
  });

  test('turning off only affects the caller', async () => {
    const mine = await createLink(users.marta);
    const theirs = await createLink(users.otavio);
    await removeLink(users.marta);
    assert.equal(await feed(mine), null);
    assert.notEqual(await feed(theirs), null);
  });

  test('deleting the account deletes the link', async () => {
    const token = await createLink(users.otavio);
    await asUser(db, users.otavio, () => db.query(`select public.delete_own_account()`));
    assert.equal(await feed(token), null);
    assert.equal(await scalar(`select count(*)::int from public.calendar_feed where user_id = $1`, [users.otavio]), 0);
  });

  test('nobody reads or writes the table, visitors only read a feed', async () => {
    const attempts = [
      `select * from public.calendar_feed`,
      `insert into public.calendar_feed (user_id, token_hash) values ('${users.marta}', 'x')`,
      `update public.calendar_feed set token_hash = 'x'`,
      `delete from public.calendar_feed`,
      `select public.hash_calendar_token('x')`,
    ];
    for (const sql of attempts) {
      await assert.rejects(asUser(db, users.admin, () => db.query(sql)), /permission denied/, sql);
      await assert.rejects(asVisitor(() => db.query(sql)), /permission denied/, sql);
    }
    for (const sql of [
      `select public.create_calendar_feed()`,
      `select public.my_calendar_feed()`,
      `select public.delete_calendar_feed()`,
    ]) {
      await assert.rejects(asVisitor(() => db.query(sql)), /permission denied/, sql);
    }
    await assert.rejects(value(null, `select public.create_calendar_feed()`), /Entre na sua conta/);
    // Logado também pode buscar um feed pelo token (o mesmo que o calendário faz).
    const token = await createLink(users.marta);
    assert.notEqual(await value(users.admin, `select public.get_calendar_feed($1)`, [token]), null);
  });
});
