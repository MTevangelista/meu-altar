// Testes da ficha do servidor: habilidades, correção dos dados, desativar e reativar (20261227000200_altar_server_profile.sql).
// Rodar com: npm run db:test
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { asUser, createDatabase, createUser } from './pglite.mjs';

let db;
const users = {};
const ids = {};

async function scalar(sql, params = []) {
  const { rows } = await db.query(sql, params);
  return rows[0] ? Object.values(rows[0])[0] : undefined;
}

async function rows(sql, params = []) {
  return (await db.query(sql, params)).rows;
}

const as = (user, sql, params = []) => asUser(db, user, () => rows(sql, params));

const update = (user, server, data) =>
  as(user, `select public.update_altar_server($1, $2)`, [server, JSON.stringify(data)]);
const setSkills = (user, server, skills) => as(user, `select public.set_altar_server_skills($1, $2)`, [server, skills]);
const setActive = (user, server, active) => as(user, `select public.set_altar_server_active($1, $2)`, [server, active]);

const serverRow = async (id) => (await rows(`select * from public.altar_server where id = $1`, [id]))[0];
const guardiansOf = (server) =>
  rows(`select id, name, phone, relationship, user_id, consent_at from public.guardian where altar_server_id = $1 order by name`, [
    server,
  ]);
const skillsOf = async (server) =>
  (
    await rows(
      `select k.name from public.altar_server_skill a join public.skill k on k.id = a.skill_id
       where a.altar_server_id = $1 order by k.sort_order`,
      [server],
    )
  ).map((row) => row.name);
const communitiesOf = async (server) =>
  (await rows(`select community_id from public.altar_server_community where altar_server_id = $1`, [server])).map(
    (row) => row.community_id,
  );

async function addServer({ community, name, ministry = 'ALTAR_SERVERS', role = 'SERVER', birthDate = '2014-03-10', user = null, parish = ids.parish }) {
  return scalar(
    `insert into public.altar_server (parish_id, home_community_id, ministry, full_name, display_name, birth_date, role, user_id)
     values ($1, $2, $3, $4, $4, $5, $6, $7) returning id`,
    [parish, community, ministry, name, birthDate, ministry === 'ALTAR_SERVERS' ? role : null, user],
  );
}

async function addGuardian(server, name, user = null, consented = false) {
  return scalar(
    `insert into public.guardian (altar_server_id, name, phone, relationship, user_id, consent_at)
     values ($1, $2, '19 99999-0000', 'Mãe', $3, case when $4 then now() end) returning id`,
    [server, name, user, consented],
  );
}

before(async () => {
  db = await createDatabase();
  for (const [key, name] of [
    ['ana', 'Ana Souza'], // coordenação dos Coroinhas
    ['paulo', 'Paulo Mendes'], // liderança da SJO
    ['nara', 'Nara Lima'], // liderança da NSF
    ['rita', 'Rita Leitora'], // coordenação dos Leitores
    ['helena', 'Helena Prado'], // Admin
    ['maria', 'Maria Silva'], // responsável por Lucas
    ['davi', 'Davi Rocha'], // servidor adulto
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
       ($1, 'COORDINATOR', 'ALTAR_SERVERS', $6, null),
       ($2, 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $6, $7),
       ($3, 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $6, $8),
       ($4, 'COORDINATOR', 'LECTORS', $6, null),
       ($5, 'PARISH_ADMIN', null, $6, null),
       ($9, 'PARISH_ADMIN', null, $10, null)`,
    [users.ana, users.paulo, users.nara, users.rita, users.helena, ids.parish, ids.sjo, ids.nsf, users.bento, ids.otherParish],
  );

  ids.lucas = await addServer({ community: ids.nsf, name: 'Lucas Silva' });
  ids.mariaRow = await addGuardian(ids.lucas, 'Maria Silva', users.maria, true);
  ids.davi = await addServer({
    community: ids.sjo, name: 'Davi Rocha', role: 'MASTER_OF_CEREMONIES', birthDate: '2000-01-01', user: users.davi,
  });
  ids.pedro = await addServer({ community: ids.sjo, name: 'Pedro Nunes' });
  await addGuardian(ids.pedro, 'Rosa Nunes', null, true);

  const skill = (name) => scalar(`select id from public.skill where name = $1 and parish_id is null`, [name]);
  ids.thurifer = await skill('Turiferário');
  ids.bell = await skill('Sino');
  ids.principal = await skill('Cerimoniário Principal');
  ids.psalm = await skill('Salmista');
  ids.otherParishSkill = await scalar(
    `insert into public.skill (ministry, name, parish_id) values ('ALTAR_SERVERS', 'Porta-bandeira', $1) returning id`,
    [ids.otherParish],
  );
});

// Quem não gerencia o servidor: outra pastoral, outra paróquia, liderança de outra comunidade,
// o próprio responsável e gente de fora.
const outsidersOfLucas = () => [users.rita, users.bento, users.paulo, users.maria, users.fora];

describe('skills (RF-62, RF-66)', () => {
  test('only the team that manages the server sets them', async () => {
    for (const user of outsidersOfLucas()) {
      await assert.rejects(setSkills(user, ids.lucas, [ids.thurifer]), /define as habilidades/);
    }
    assert.deepEqual(await skillsOf(ids.lucas), []);
    assert.equal((await serverRow(ids.lucas)).skills_set_at, null);
  });

  test('saving fills skills_set_at; saving again replaces the set', async () => {
    await setSkills(users.nara, ids.lucas, [ids.thurifer, ids.bell, ids.bell]);
    assert.deepEqual(await skillsOf(ids.lucas), ['Sino', 'Turiferário']);
    assert.ok((await serverRow(ids.lucas)).skills_set_at);
    const assignedBy = await scalar(`select distinct assigned_by from public.altar_server_skill where altar_server_id = $1`, [ids.lucas]);
    assert.equal(assignedBy, users.nara);

    await setSkills(users.helena, ids.lucas, [ids.thurifer]);
    assert.deepEqual(await skillsOf(ids.lucas), ['Turiferário']);

    // Salvar sem nenhuma também é uma decisão: sai da lista de espera.
    await setSkills(users.ana, ids.pedro, []);
    assert.ok((await serverRow(ids.pedro)).skills_set_at);
  });

  test('master-of-ceremonies roles only for that role; nothing is saved when one is refused', async () => {
    await assert.rejects(setSkills(users.ana, ids.lucas, [ids.bell, ids.principal]), /só para cerimoniários/);
    assert.deepEqual(await skillsOf(ids.lucas), ['Turiferário']);
    await setSkills(users.ana, ids.davi, [ids.principal, ids.bell]);
    assert.deepEqual(await skillsOf(ids.davi), ['Cerimoniário Principal', 'Sino']);
  });

  test('skills of another ministry or parish are refused', async () => {
    await assert.rejects(setSkills(users.ana, ids.lucas, [ids.psalm]), /não encontrada/);
    await assert.rejects(setSkills(users.ana, ids.lucas, [ids.otherParishSkill]), /não encontrada/);
  });
});

describe('editing the data (RF-62a, RF-68)', () => {
  test('outsiders cannot edit', async () => {
    for (const user of [users.rita, users.bento, users.paulo, users.fora]) {
      await assert.rejects(update(user, ids.lucas, { phone: '19 90000-0000' }), /Servidor não encontrado/);
    }
    assert.equal((await serverRow(ids.lucas)).phone, null);
  });

  test('the guardian edits the data, the other communities and the availability', async () => {
    await update(users.maria, ids.lucas, {
      full_name: ' Lucas Silva Pereira ',
      display_name: 'Lucas  Pereira',
      birth_date: '2014-04-10',
      phone: '(19) 98888-0000',
      role: 'SERVER',
      guardians: [{ id: ids.mariaRow, name: 'Maria S. Silva', phone: '(19) 97777-0000', relationship: 'Mãe' }],
      other_community_ids: [ids.sjo, ids.nsf, ids.sbe],
      availability: [{ weekday: 0, shift: 'MORNING' }, { weekday: 0, shift: 'MORNING' }, { weekday: 6, shift: 'EVENING' }],
    });
    const server = await serverRow(ids.lucas);
    assert.deepEqual([server.full_name, server.display_name, server.phone], ['Lucas Silva Pereira', 'Lucas Pereira', '(19) 98888-0000']);
    const [guardian] = await guardiansOf(ids.lucas);
    assert.deepEqual([guardian.name, guardian.user_id], ['Maria S. Silva', users.maria]);
    assert.ok(guardian.consent_at);
    // Só SJO: NSF é a origem e SBE é de outra paróquia.
    assert.deepEqual(await communitiesOf(ids.lucas), [ids.sjo]);
    assert.equal(await scalar(`select count(*)::int from public.availability where altar_server_id = $1`, [ids.lucas]), 2);
  });

  test('what is not sent stays as it is', async () => {
    await update(users.nara, ids.lucas, { phone: '' });
    const server = await serverRow(ids.lucas);
    assert.deepEqual([server.phone, server.display_name], [null, 'Lucas Pereira']);
    assert.equal((await guardiansOf(ids.lucas)).length, 1);
    assert.deepEqual(await communitiesOf(ids.lucas), [ids.sjo]);
    assert.equal(await scalar(`select count(*)::int from public.availability where altar_server_id = $1`, [ids.lucas]), 2);
  });

  test('a link to a deactivated community is kept', async () => {
    await db.query(`update public.community set active = false where id = $1`, [ids.sjo]);
    await update(users.maria, ids.lucas, { other_community_ids: [ids.sma] });
    assert.deepEqual((await communitiesOf(ids.lucas)).sort(), [ids.sjo, ids.sma].sort());
    await db.query(`update public.community set active = true where id = $1`, [ids.sjo]);
    await update(users.maria, ids.lucas, { other_community_ids: [] });
    assert.deepEqual(await communitiesOf(ids.lucas), []);
  });

  test('the display name stays unique in the ministry and has first and last name', async () => {
    await assert.rejects(update(users.maria, ids.lucas, { display_name: '  pédro NUNES ' }), /Já existe um servidor/);
    await assert.rejects(update(users.maria, ids.lucas, { display_name: 'Lucas' }), /nome e sobrenome/);
    await assert.rejects(update(users.maria, ids.lucas, { full_name: ' ' }), /nome completo/);
    const conflict = (user, name) =>
      as(user, `select public.find_altar_server_name_conflict($1, $2) as found`, [ids.lucas, name]).then(([row]) => row.found);
    assert.equal(await conflict(users.maria, 'PEDRO  nunes'), 'Pedro Nunes (SJO)');
    assert.equal(await conflict(users.maria, 'Lucas Pereira'), null);
    assert.equal(await conflict(users.fora, 'Pedro Nunes'), null);
  });

  test('only the team changes the role', async () => {
    await assert.rejects(update(users.maria, ids.lucas, { role: 'MASTER_OF_CEREMONIES' }), /corrige o cargo/);
    await assert.rejects(update(users.davi, ids.davi, { role: 'SERVER' }), /corrige o cargo/);
    assert.equal((await serverRow(ids.lucas)).role, 'SERVER');
    await update(users.nara, ids.lucas, { role: 'MASTER_OF_CEREMONIES' });
    await update(users.nara, ids.lucas, { role: 'SERVER' });
    assert.equal((await serverRow(ids.lucas)).role, 'SERVER');
  });

  test('turning a Master of Ceremonies into a Server removes those roles in the same save', async () => {
    await update(users.ana, ids.davi, { role: 'SERVER' });
    assert.deepEqual(await skillsOf(ids.davi), ['Sino']);
    assert.ok((await serverRow(ids.davi)).skills_set_at);

    // Se não sobrar nenhuma habilidade, volta a aguardar.
    await update(users.ana, ids.davi, { role: 'MASTER_OF_CEREMONIES' });
    await setSkills(users.ana, ids.davi, [ids.principal]);
    await update(users.ana, ids.davi, { role: 'SERVER' });
    assert.deepEqual(await skillsOf(ids.davi), []);
    assert.equal((await serverRow(ids.davi)).skills_set_at, null);
  });

  test('a minor keeps at least one guardian, and a failed save changes nothing', async () => {
    const extra = await addGuardian(ids.pedro, 'Zeca Nunes');
    const [rosa] = await guardiansOf(ids.pedro);
    await update(users.ana, ids.pedro, { removed_guardian_ids: [extra] });
    assert.equal((await guardiansOf(ids.pedro)).length, 1);

    const lone = await addServer({ community: ids.sjo, name: 'Caio Melo' });
    const contact = await addGuardian(lone, 'Lia Melo');
    await assert.rejects(update(users.ana, lone, { display_name: 'Caio Santos', removed_guardian_ids: [contact] }), /pelo menos um responsável/);
    assert.equal((await serverRow(lone)).display_name, 'Caio Melo');
    assert.equal((await guardiansOf(lone)).length, 1);

    // Trocar o responsável no mesmo salvamento vale.
    await update(users.ana, lone, {
      removed_guardian_ids: [contact],
      guardians: [{ name: 'Nilo Melo', phone: '(19) 96666-0000', relationship: 'Pai' }],
    });
    const [only] = await guardiansOf(lone);
    assert.deepEqual([only.name, only.user_id, only.consent_at], ['Nilo Melo', null, null]);
    assert.ok(rosa.consent_at);
  });

  test('nobody removes a guardian with an account or who already consented', async () => {
    const [rosa] = await guardiansOf(ids.pedro);
    await assert.rejects(update(users.ana, ids.pedro, { removed_guardian_ids: [rosa.id] }), /não pode ser removido/);
    await addGuardian(ids.lucas, 'João Silva');
    for (const user of [users.ana, users.maria]) {
      await assert.rejects(update(user, ids.lucas, { removed_guardian_ids: [ids.mariaRow] }), /não pode ser removido/);
    }
    // Sem consentimento, mas com conta.
    const adultChild = await addServer({ community: ids.sjo, name: 'Iara Lopes', birthDate: '2000-05-05' });
    const holder = await addGuardian(adultChild, 'Vera Lopes', users.fora);
    await assert.rejects(update(users.ana, adultChild, { removed_guardian_ids: [holder] }), /não pode ser removido/);
    await db.query(`delete from public.altar_server where id = $1`, [adultChild]);
  });

  test('guardians of another server cannot be changed or removed', async () => {
    const [rosa] = await guardiansOf(ids.pedro);
    await assert.rejects(update(users.maria, ids.lucas, { removed_guardian_ids: [rosa.id] }), /Responsável não encontrado/);
    await assert.rejects(
      update(users.maria, ids.lucas, { guardians: [{ id: rosa.id, name: 'Invadido', phone: '1' }] }),
      /Responsável não encontrado/,
    );
    assert.equal((await guardiansOf(ids.pedro))[0].name, 'Rosa Nunes');
  });

  test('an adult with their own account cannot be turned into a minor', async () => {
    await assert.rejects(update(users.ana, ids.davi, { birth_date: '2015-01-01' }), /conta própria/);
    await update(users.davi, ids.davi, { phone: '(19) 95555-0000' });
    assert.equal((await serverRow(ids.davi)).phone, '(19) 95555-0000');
  });

  test('when a correction makes the server a minor, the guardian with an account must consent', async () => {
    const server = await addServer({ community: ids.nsf, name: 'Tito Reis', birthDate: '2000-01-01' });
    const holder = await addGuardian(server, 'Vera Reis', users.fora);
    const consentAt = () => scalar(`select consent_at from public.guardian where id = $1`, [holder]);

    await assert.rejects(update(users.fora, server, { birth_date: '2015-01-01' }), /autorizar/);
    // A equipe corrige a data, mas não consente por ninguém.
    await update(users.ana, server, { birth_date: '2015-01-01', consent: true });
    assert.equal(await consentAt(), null);
    await assert.rejects(update(users.fora, server, { phone: '1' }), /autorizar/);
    await update(users.fora, server, { consent: true });
    const first = await consentAt();
    assert.ok(first);
    await update(users.fora, server, { consent: true });
    assert.deepEqual(await consentAt(), first);
    await db.query(`delete from public.altar_server where id = $1`, [server]);
  });
});

describe('deactivating and reactivating (RF-63)', () => {
  test('only the team that manages the server', async () => {
    for (const user of outsidersOfLucas()) {
      await assert.rejects(setActive(user, ids.lucas, false), /desativa ou reativa/);
    }
    await assert.rejects(setActive(users.davi, ids.davi, false), /desativa ou reativa/);
    assert.equal((await serverRow(ids.lucas)).active, true);
  });

  test('keeps everything, and only the team edits while it is inactive', async () => {
    await setActive(users.nara, ids.lucas, false);
    assert.equal((await serverRow(ids.lucas)).active, false);
    assert.equal((await guardiansOf(ids.lucas)).length, 2);
    assert.deepEqual(await skillsOf(ids.lucas), ['Turiferário']);
    await assert.rejects(update(users.maria, ids.lucas, { phone: '1' }), /desativado/);
    await update(users.ana, ids.lucas, { phone: '(19) 94444-0000' });
    await setActive(users.ana, ids.lucas, true);
    assert.equal((await serverRow(ids.lucas)).active, true);
    const actions = await rows(
      `select action from public.audit_log where entity_id = $1 and action like '%ACTIVATED' order by id`,
      [ids.lucas],
    );
    assert.deepEqual(actions.map((row) => row.action), ['ALTAR_SERVER_DEACTIVATED', 'ALTAR_SERVER_REACTIVATED']);
  });

  test('a deactivated server no longer keeps the parish from being deleted', async () => {
    const other = await addServer({ community: ids.sbe, name: 'Nina Alves', parish: ids.otherParish });
    await addGuardian(other, 'Olga Alves', users.fora, true);
    const isLastPerson = () =>
      as(users.bento, `select public.is_last_person($1) as last`, [ids.otherParish]).then(([row]) => row.last);
    assert.equal(await isLastPerson(), false);
    await setActive(users.bento, other, false);
    assert.equal(await isLastPerson(), true);
    await setActive(users.bento, other, true);
    assert.equal(await isLastPerson(), false);
    await setActive(users.bento, other, false);
    const membership = await scalar(`select id from public.membership where user_id = $1`, [users.bento]);
    await as(users.bento, `select public.end_membership($1, true)`, [membership]);
    assert.equal(await scalar(`select count(*)::int from public.parish where id = $1`, [ids.otherParish]), 0);
  });
});

test('visitors cannot call the new functions', async () => {
  await db.exec(`set role anon`);
  try {
    for (const call of [
      `update_altar_server('${ids.lucas}', '{}')`,
      `set_altar_server_skills('${ids.lucas}', '{}')`,
      `set_altar_server_active('${ids.lucas}', false)`,
      `find_altar_server_name_conflict('${ids.lucas}', 'Lucas Silva')`,
    ]) {
      await assert.rejects(db.query(`select public.${call}`), /permission denied/, call);
    }
  } finally {
    await db.exec(`reset role`);
  }
});
