// Testes do cadastro da paróquia, da equipe e do suporte do Master (20261206000500_parishes.sql).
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

function parishData(overrides = {}) {
  return {
    name: 'Paróquia São José',
    state: 'sp',
    city: 'Campinas',
    city_ibge_code: 3509502,
    main_church: { name: 'São José', abbreviation: 'sjs' },
    ...overrides,
  };
}

async function createParish(user, data) {
  const [row] = await as(user, `select public.create_parish($1) as id`, [JSON.stringify(data)]);
  return row.id;
}

async function inviteAndAccept(inviter, user, email, role, ministry, communityId = null) {
  const [{ token }] = await as(inviter, `select * from public.create_invitation($1, $2, $3, $4, $5)`, [
    email, role, ministry, ids.parish, communityId,
  ]);
  const [row] = await as(user, `select public.accept_invitation($1) as id`, [token]);
  return row.id;
}

const endMembership = (user, membershipId) => as(user, `select public.end_membership($1)`, [membershipId]);
const statusOf = (membershipId) => scalar(`select status from public.membership where id = $1`, [membershipId]);

before(async () => {
  db = await createDatabase();
  users.master = await createUser(db, 'master@exemplo.com', 'Master');
  await db.query(`select public.set_master('master@exemplo.com')`);
  for (const [key, name] of [
    ['bia', 'Bia Castro'], ['gabi', 'Gabi Reis'], ['fabio', 'Fábio Nunes'], ['eva', 'Eva Lima'], ['hugo', 'Hugo Melo'],
  ]) {
    users[key] = await createUser(db, `${key}@exemplo.com`, name);
  }
});

describe('creating a parish', () => {
  test('anonymous visitors cannot create a parish', async () => {
    await db.exec(`set role anon`);
    try {
      await assert.rejects(db.query(`select public.create_parish('{}')`), /permission denied/);
    } finally {
      await db.exec(`reset role`);
    }
  });

  test('invalid data is rejected without saving anything', async () => {
    const rejects = (overrides, message) => assert.rejects(createParish(users.bia, parishData(overrides)), message);
    await rejects({ state: 'XX' }, /Escolha o estado/);
    await rejects({ city: ' ' }, /Escolha a cidade/);
    await rejects({ name: '   ' }, /nome da paróquia/);
    await rejects({ name: 'a'.repeat(121) }, /muito longo/);
    await rejects({ diocese: 'a'.repeat(121) }, /até 120 letras/);
    await rejects({ main_church: null }, /Informe a Matriz/);
    await rejects({ communities: [{ name: 'São João', abbreviation: 'SJS' }] }, /sigla SJS está repetida/);
    await rejects({ communities: [{ name: 'São Jõao', abbreviation: 'SJÃ' }] }, /de 2 a 4 letras/);
    assert.equal(await scalar(`select count(*)::int from public.parish`), 0);
    assert.equal(await scalar(`select count(*)::int from public.membership`), 0);
  });

  test('anyone with an account creates a parish and becomes its admin', async () => {
    ids.parish = await createParish(
      users.bia,
      parishData({
        neighborhood: ' Jardim  Proença ',
        diocese: 'Arquidiocese de Campinas',
        communities: [
          { name: 'São João', abbreviation: 'SJO' },
          { name: 'São Miguel Arcanjo', abbreviation: 'SMA', address: 'Rua A, 10' },
        ],
      }),
    );
    const [parish] = await rows(
      `select name, state, city, neighborhood, diocese, deanery, created_by from public.parish where id = $1`,
      [ids.parish],
    );
    assert.deepEqual(parish, {
      name: 'Paróquia São José',
      state: 'SP',
      city: 'Campinas',
      neighborhood: 'Jardim Proença',
      diocese: 'Arquidiocese de Campinas',
      deanery: null,
      created_by: users.bia,
    });
    const communities = await rows(
      `select abbreviation, is_main_church from public.community where parish_id = $1 order by abbreviation`,
      [ids.parish],
    );
    assert.deepEqual(communities.map((c) => [c.abbreviation, c.is_main_church]), [['SJO', false], ['SJS', true], ['SMA', false]]);
    const memberships = await rows(`select role, ministry from public.membership where user_id = $1`, [users.bia]);
    assert.deepEqual(memberships, [{ role: 'PARISH_ADMIN', ministry: null }]);
    assert.equal(await scalar(`select count(*)::int from public.audit_log where action = 'PARISH_CREATED'`), 1);
  });

  test('another person creates a parish with the same name, and also coordinates a ministry', async () => {
    ids.otherParish = await createParish(users.hugo, parishData({ ministry: 'LECTORS' }));
    assert.notEqual(ids.otherParish, ids.parish);
    const memberships = await rows(
      `select role, ministry, is_lead from public.membership where user_id = $1 order by role`,
      [users.hugo],
    );
    assert.deepEqual(memberships, [
      { role: 'PARISH_ADMIN', ministry: null, is_lead: false },
      { role: 'COORDINATOR', ministry: 'LECTORS', is_lead: true },
    ]);
  });

  test('the same person can coordinate the same ministry in two parishes', async () => {
    const second = await createParish(users.hugo, parishData({ name: 'Paróquia São Bento', city: 'Itu', ministry: 'LECTORS' }));
    assert.equal(
      await scalar(`select count(*)::int from public.membership where user_id = $1 and role = 'COORDINATOR'`, [users.hugo]),
      2,
    );
    ids.thirdParish = second;
  });

  test('parishes are isolated: an admin sees and edits nothing from another parish', async () => {
    assert.deepEqual(await as(users.bia, `select id from public.parish`), [{ id: ids.parish }]);
    const seen = await as(users.bia, `select distinct parish_id from public.community`);
    assert.deepEqual(seen, [{ parish_id: ids.parish }]);
    assert.equal((await as(users.bia, `select id from public.membership where parish_id = $1`, [ids.otherParish])).length, 0);
    await assert.rejects(
      as(users.bia, `select public.update_parish($1, $2)`, [ids.otherParish, JSON.stringify(parishData())]),
      /Só quem administra/,
    );
    await assert.rejects(
      as(users.bia, `select public.save_community($1, null, 'Santa Rita', 'SRI')`, [ids.otherParish]),
      /Só quem administra/,
    );
    const theirs = await scalar(`select id from public.membership where parish_id = $1 and role = 'COORDINATOR'`, [ids.otherParish]);
    await assert.rejects(endMembership(users.bia, theirs), /não encontrado/);
  });
});

describe('editing the parish and its communities', () => {
  test('admin and coordinators add and edit communities; abbreviations stay unique', async () => {
    ids.gabi = await inviteAndAccept(users.bia, users.gabi, 'gabi@exemplo.com', 'COORDINATOR', 'ALTAR_SERVERS');
    await assert.rejects(
      as(users.eva, `select public.save_community($1, null, 'Santa Rita', 'SRI')`, [ids.parish]),
      /Só quem administra/,
    );
    await assert.rejects(
      as(users.bia, `select public.save_community($1, null, 'São Jorge', 'sjo')`, [ids.parish]),
      /sigla SJO já é usada/,
    );
    const [{ save_community: id }] = await as(
      users.bia,
      `select public.save_community($1, null, ' Santa  Rita ', 'sri', 'Rua B, 5')`,
      [ids.parish],
    );
    ids.sri = id;
    await as(users.gabi, `select public.save_community($1, $2, 'Santa Rita de Cássia', 'SRC')`, [ids.parish, id]);
    const [community] = await rows(`select name, abbreviation, address from public.community where id = $1`, [id]);
    assert.deepEqual(community, { name: 'Santa Rita de Cássia', abbreviation: 'SRC', address: null });
  });

  test('the main church cannot be deactivated; other communities can, and come back', async () => {
    const main = await scalar(`select id from public.community where parish_id = $1 and is_main_church`, [ids.parish]);
    await assert.rejects(as(users.bia, `select public.set_community_active($1, false)`, [main]), /Matriz não pode/);
    await as(users.bia, `select public.set_community_active($1, false)`, [ids.sri]);
    assert.equal(await scalar(`select active from public.community where id = $1`, [ids.sri]), false);
    await as(users.bia, `select public.set_community_active($1, true)`, [ids.sri]);
    assert.equal(await scalar(`select active from public.community where id = $1`, [ids.sri]), true);
  });

  test('admin, coordinators and the Master edit parish data', async () => {
    for (const user of [users.bia, users.gabi, users.master]) {
      await as(user, `select public.update_parish($1, $2)`, [
        ids.parish,
        JSON.stringify(parishData({ name: 'Paróquia São José Esposo', deanery: 'Forania Sul' })),
      ]);
    }
    const [parish] = await rows(`select name, diocese, deanery from public.parish where id = $1`, [ids.parish]);
    assert.deepEqual(parish, { name: 'Paróquia São José Esposo', diocese: null, deanery: 'Forania Sul' });
    await assert.rejects(
      as(users.eva, `select public.update_parish($1, $2)`, [ids.parish, JSON.stringify(parishData())]),
      /Só quem administra/,
    );
  });
});

describe('leaving and removing people', () => {
  test('a coordinator removes people from their ministry only', async () => {
    const sjo = await scalar(`select id from public.community where parish_id = $1 and abbreviation = 'SJO'`, [ids.parish]);
    const leader = await inviteAndAccept(users.gabi, users.eva, 'eva@exemplo.com', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', sjo);
    const lector = await inviteAndAccept(users.bia, users.fabio, 'fabio@exemplo.com', 'COORDINATOR', 'LECTORS');
    const admin = await scalar(`select id from public.membership where user_id = $1 and role = 'PARISH_ADMIN'`, [users.bia]);

    await assert.rejects(endMembership(users.gabi, lector), /não encontrado/);
    await assert.rejects(endMembership(users.gabi, admin), /não encontrado/);
    await assert.rejects(endMembership(users.eva, ids.gabi), /não encontrado/);
    await endMembership(users.gabi, leader);
    assert.equal(await statusOf(leader), 'ENDED');

    // O Admin remove qualquer pessoa.
    await endMembership(users.bia, lector);
    assert.equal(await statusOf(lector), 'ENDED');
    ids.admin = admin;
  });

  test('when the last coordinator leaves, the ministry shows up for the admin', async () => {
    await endMembership(users.gabi, ids.gabi);
    const missing = await as(users.bia, `select * from public.ministries_without_coordinator($1)`, [ids.parish]);
    assert.deepEqual(missing.map((row) => Object.values(row)[0]), ['ALTAR_SERVERS', 'LECTORS']);
    assert.equal((await as(users.hugo, `select * from public.ministries_without_coordinator($1)`, [ids.parish])).length, 0);
    assert.equal((await as(users.gabi, `select id from public.parish`)).length, 0);
  });

  test('the last person needs to confirm; after inviting another admin, they just leave', async () => {
    await assert.rejects(endMembership(users.bia, ids.admin), /última pessoa/);
    const second = await inviteAndAccept(users.bia, users.eva, 'eva@exemplo.com', 'PARISH_ADMIN', null);
    await endMembership(users.eva, ids.admin);
    assert.equal(await statusOf(ids.admin), 'ENDED');
    await assert.rejects(endMembership(users.eva, second), /última pessoa/);
  });

  test('who left can create another parish without asking anyone', async () => {
    assert.ok(await createParish(users.bia, parishData({ name: 'Paróquia Santa Luzia' })));
  });

  test('memberships cannot be changed directly, bypassing the RPC', async () => {
    await assert.rejects(
      as(users.eva, `update public.membership set role = 'PARISH_ADMIN', ministry = null where user_id = $1`, [users.eva]),
      /permission denied for table membership/,
    );
    await assert.rejects(
      as(users.gabi, `insert into public.membership (user_id, role, parish_id) values ($1, 'PARISH_ADMIN', $2)`, [users.gabi, ids.parish]),
      /permission denied for table membership/,
    );
  });
});

describe('Master support', () => {
  test('only the Master lists all parishes, with who administers each one', async () => {
    const parishes = await as(users.master, `select * from public.master_parishes()`);
    assert.equal(parishes.length, 4);
    const first = parishes.find((parish) => parish.id === ids.parish);
    assert.equal(first.admins, 'Eva Lima');
    assert.equal(Number(first.community_count), 4);
    assert.equal(Number(first.altar_server_count), 0);
    assert.equal((await as(users.eva, `select * from public.master_parishes()`)).length, 0);
  });

  test('the Master does not end memberships', async () => {
    const admin = await scalar(`select id from public.membership where parish_id = $1 and role = 'PARISH_ADMIN'`, [ids.thirdParish]);
    await assert.rejects(endMembership(users.master, admin), /não encontrado/);
  });
});

describe('deleting the parish when the last person leaves', () => {
  const people = {};
  const parishOf = {};

  const adminMembership = (user, parishId) =>
    scalar(`select id from public.membership where user_id = $1 and parish_id = $2 and role = 'PARISH_ADMIN'`, [user, parishId]);
  const isLastPerson = (user, parishId) =>
    as(user, `select public.is_last_person($1) as last`, [parishId]).then(([row]) => row.last);
  const leaveAndDelete = (user, membershipId) => as(user, `select public.end_membership($1, true)`, [membershipId]);
  const exists = async (parishId) => (await scalar(`select count(*)::int from public.parish where id = $1`, [parishId])) === 1;

  // Cadastra um servidor direto no banco, ligado à conta de um responsável (ou a nenhuma).
  async function addAltarServer(parishId, name, guardianUser) {
    const community = await scalar(`select id from public.community where parish_id = $1 and is_main_church`, [parishId]);
    const server = await scalar(
      `insert into public.altar_server (parish_id, home_community_id, ministry, full_name, display_name, birth_date)
       values ($1, $2, 'LECTORS', $3, $3, '2012-03-04') returning id`,
      [parishId, community, name],
    );
    await db.query(`insert into public.guardian (altar_server_id, name, phone, user_id) values ($1, 'Responsável Teste', '19999990000', $2)`, [
      server, guardianUser,
    ]);
    return server;
  }

  before(async () => {
    people.rita = await createUser(db, 'rita@exemplo.com', 'Rita Alves');
    people.saulo = await createUser(db, 'saulo@exemplo.com', 'Saulo Reis');
    parishOf.rita = await createParish(people.rita, parishData({ name: 'Paróquia Santa Rita' }));
    parishOf.other = await createParish(people.saulo, parishData({ name: 'Paróquia São Paulo' }));
  });

  test('the parish stays while there is someone else on the team', async () => {
    const [{ token }] = await as(people.rita, `select * from public.create_invitation('saulo@exemplo.com', 'COORDINATOR', 'LECTORS', $1, null)`, [parishOf.rita]);
    const [{ id }] = await as(people.saulo, `select public.accept_invitation($1) as id`, [token]);
    assert.equal(await isLastPerson(people.rita, parishOf.rita), false);
    await assert.rejects(leaveAndDelete(people.rita, await adminMembership(people.rita, parishOf.rita)), /pelo menos um Admin/);
    // Quem não é Admin e não é o último só sai, mesmo pedindo para apagar.
    await leaveAndDelete(people.saulo, id);
    assert.equal(await exists(parishOf.rita), true);
  });

  test('the parish stays while there is an altar server from another family', async () => {
    const server = await addAltarServer(parishOf.rita, 'Davi Reis', people.saulo);
    assert.equal(await isLastPerson(people.rita, parishOf.rita), false);
    await assert.rejects(leaveAndDelete(people.rita, await adminMembership(people.rita, parishOf.rita)), /pelo menos um Admin/);
    await db.query(`delete from public.altar_server where id = $1`, [server]);

    // Sem conta ligada, o servidor também é de outra família.
    const unlinked = await addAltarServer(parishOf.rita, 'Caio Melo', null);
    assert.equal(await isLastPerson(people.rita, parishOf.rita), false);
    await db.query(`delete from public.altar_server where id = $1`, [unlinked]);
  });

  test('outsiders are never the last person and cannot call delete_parish', async () => {
    assert.equal(await isLastPerson(people.saulo, parishOf.rita), false);
    await assert.rejects(as(people.rita, `select public.delete_parish($1)`, [parishOf.rita]), /permission denied/);
  });

  test('the last person must confirm, and then everything from that parish is gone', async () => {
    const parishId = parishOf.rita;
    const main = await scalar(`select id from public.community where parish_id = $1 and is_main_church`, [parishId]);
    const systemSkills = await scalar(`select count(*)::int from public.skill where parish_id is null`);
    const skill = await scalar(`insert into public.skill (ministry, name, parish_id) values ('LECTORS', 'Comentarista da casa', $1) returning id`, [parishId]);
    const server = await addAltarServer(parishId, 'Bento Alves', people.rita);
    await as(people.rita, `select * from public.create_invitation('tito@exemplo.com', 'COORDINATOR', 'LECTORS', $1, null)`, [parishId]);

    await db.query(`insert into public.altar_server_skill (altar_server_id, skill_id) values ($1, $2)`, [server, skill]);

    // Uma linha em cada tabela da paróquia, inclusive as das próximas fases.
    const recurrence = await scalar(`insert into public.mass_recurrence (community_id, weekday, start_time) values ($1, 2, '19:00') returning id`, [main]);
    const mass = await scalar(`insert into public.mass (community_id, recurrence_id, recurrence_date, starts_at) values ($1, $2, current_date, now()) returning id`, [main, recurrence]);
    const roster = await scalar(`insert into public.roster (mass_id, ministry) values ($1, 'LECTORS') returning id`, [mass]);
    const entry = await scalar(`insert into public.roster_entry (roster_id) values ($1) returning id`, [roster]);
    await db.query(`insert into public.roster_entry_skill values ($1, $2)`, [entry, skill]);
    await db.query(`insert into public.mass_excused_community (mass_id, community_id, ministry) values ($1, $2, 'LECTORS')`, [mass, main]);
    await db.query(`insert into public.attendance (mass_id, altar_server_id) values ($1, $2)`, [mass, server]);
    await db.query(`insert into public.swap_request (roster_entry_id, requested_by, suggested_substitute_id) values ($1, $2, $3)`, [entry, people.rita, server]);
    await db.query(`insert into public.community_month_roster (community_id, ministry, month) values ($1, 'LECTORS', '2027-01-01')`, [main]);
    await db.query(`insert into public.parish_month_roster (parish_id, ministry, month) values ($1, 'LECTORS', '2027-01-01')`, [parishId]);

    const others = await scalar(`select count(*)::int from public.parish where id <> $1`, [parishId]);
    const admin = await adminMembership(people.rita, parishId);
    assert.equal(await isLastPerson(people.rita, parishId), true);
    await assert.rejects(endMembership(people.rita, admin), /última pessoa/);
    assert.equal(await exists(parishId), true);

    await leaveAndDelete(people.rita, admin);
    assert.equal(await exists(parishId), false);
    assert.equal(await scalar(`select count(*)::int from public.parish`), others);
    assert.equal(await exists(parishOf.other), true);
    for (const table of ['mass_recurrence', 'mass', 'roster', 'roster_entry', 'roster_entry_skill', 'mass_excused_community',
      'attendance', 'swap_request', 'community_month_roster', 'parish_month_roster']) {
      assert.equal(await scalar(`select count(*)::int from public.${table}`), 0, table);
    }
    assert.equal(await scalar(`select count(*)::int from public.altar_server where id = $1`, [server]), 0);
    assert.equal(await scalar(`select count(*)::int from public.guardian where altar_server_id = $1`, [server]), 0);
    assert.equal(
      await scalar(`select user_id from public.audit_log where action = 'PARISH_DELETED' and entity_id = $1`, [parishId]),
      people.rita,
    );
    assert.equal(await scalar(`select count(*)::int from public.skill where id = $1`, [skill]), 0);
    assert.equal(await scalar(`select count(*)::int from public.skill where parish_id is null`), systemSkills);
    // A conta continua e pode criar outra paróquia.
    assert.ok(await createParish(people.rita, parishData({ name: 'Paróquia Santa Clara' })));
  });

  test('an admin who also coordinates can stop coordinating without deleting the parish', async () => {
    const parishId = parishOf.other;
    const id = await scalar(
      `insert into public.membership (user_id, role, ministry, parish_id) values ($1, 'COORDINATOR', 'LECTORS', $2) returning id`,
      [people.saulo, parishId],
    );
    await endMembership(people.saulo, id);
    assert.equal(await statusOf(id), 'ENDED');
    assert.equal(await exists(parishId), true);
  });

  test('delete_parish covers every table linked to a parish', async () => {
    // Uma tabela nova que apareça aqui precisa entrar em delete_parish (e no teste acima).
    const linked = await rows(`
      with recursive linked as (
        select 'public.parish'::regclass::oid as id
        union
        select c.conrelid from pg_constraint c join linked l on c.confrelid = l.id where c.contype = 'f'
      )
      select id::regclass::text as name from linked order by 1`);
    assert.deepEqual(linked.map((row) => row.name.replace('public.', '')).sort(), [
      'altar_server', 'altar_server_community', 'altar_server_skill', 'attendance', 'audit_log', 'availability', 'community',
      'community_month_roster', 'guardian', 'invitation', 'mass', 'mass_excused_community', 'mass_recurrence', 'membership',
      'parish', 'parish_month_roster', 'roster', 'roster_entry', 'roster_entry_skill', 'skill', 'swap_request',
    ]);
  });
});
