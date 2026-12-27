// Testes do cadastro da paróquia, dos pedidos e da área do Master (20261206000500_parishes.sql).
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

// Master convida para coordenar a pastoral sem paróquia e a pessoa aceita.
async function inviteCoordinator(email, name, ministry) {
  const userId = await createUser(db, email, name);
  const { token } = (await as(users.master, `select * from public.create_invitation($1, 'COORDINATOR', $2)`, [email, ministry]))[0];
  await as(userId, `select public.accept_invitation($1)`, [token]);
  return userId;
}

function parishData(overrides = {}) {
  return {
    ministry: 'LECTORS',
    name: 'Paróquia Nossa Senhora de Fátima',
    state: 'sp',
    city: 'Campinas',
    city_ibge_code: 3509502,
    neighborhood: ' Jardim  Proença ',
    diocese_name: 'Arquidiocese de Campinas',
    main_church: { name: 'N. Sra. de Fátima', abbreviation: 'nsf' },
    communities: [
      { name: 'São José Operário', abbreviation: 'SJO' },
      { name: 'São Miguel Arcanjo', abbreviation: 'SMA', address: 'Rua A, 10' },
    ],
    ...overrides,
  };
}

const createParish = (user, data) => as(user, `select * from public.create_parish($1)`, [JSON.stringify(data)]);
const parishlessOf = async (user) => as(user, `select * from public.my_parishless_ministries()`);

before(async () => {
  db = await createDatabase();
  users.master = await createUser(db, 'master@exemplo.com', 'Master');
  await db.query(`select public.set_master('master@exemplo.com')`);
  users.eva = await createUser(db, 'eva@exemplo.com', 'Eva Lima');

  // Paróquia que já existe na cidade, cadastrada direto no banco.
  ids.existingParish = await scalar(
    `insert into public.parish (name, state, city) values ('Paróquia N. Sra. de Fátima', 'SP', 'Campinas') returning id`,
  );
  await db.query(
    `insert into public.community (parish_id, name, abbreviation, is_main_church) values ($1, 'Matriz', 'MAT', true)`,
    [ids.existingParish],
  );

  users.bia = await inviteCoordinator('bia@exemplo.com', 'Bia Castro', 'LECTORS');
  users.gabi = await inviteCoordinator('gabi@exemplo.com', 'Gabi Reis', 'ALTAR_SERVERS');
  users.fabio = await inviteCoordinator('fabio@exemplo.com', 'Fábio Nunes', 'MINISTERS');
});

describe('creating a parish', () => {
  test('a coordinator invited by the Master sees that they can create a parish', async () => {
    const result = await parishlessOf(users.bia);
    assert.deepEqual(result.map((row) => [row.ministry, row.can_create]), [['LECTORS', true]]);
    assert.deepEqual(await parishlessOf(users.eva), []);
  });

  test('people who are not parishless coordinators cannot create a parish', async () => {
    await assert.rejects(createParish(users.eva, parishData()), /Só coordenadores convidados pelo Master/);
    await assert.rejects(createParish(users.bia, parishData({ ministry: 'MINISTERS' })), /Só coordenadores convidados/);
    await assert.rejects(createParish(users.bia, parishData({ ministry: '' })), /Informe a pastoral/);
  });

  test('similar parishes in the same city are found before creating', async () => {
    const similar = await as(users.bia, `select * from public.find_similar_parishes($1, 'SP', 'campinas')`, [
      'Paróquia Nossa Senhora de Fátima',
    ]);
    assert.deepEqual(similar.map((row) => row.id), [ids.existingParish]);

    const otherCity = await as(users.bia, `select * from public.find_similar_parishes($1, 'SP', 'Valinhos')`, [
      'Paróquia Nossa Senhora de Fátima',
    ]);
    assert.equal(otherCity.length, 0);

    const otherName = await as(users.bia, `select * from public.find_similar_parishes($1, 'SP', 'Campinas')`, [
      'Paróquia São Bento',
    ]);
    assert.equal(otherName.length, 0);
  });

  test('invalid data is rejected without saving anything', async () => {
    await assert.rejects(createParish(users.bia, parishData({ state: 'XX' })), /Escolha o estado/);
    await assert.rejects(createParish(users.bia, parishData({ name: '   ' })), /nome da paróquia/);
    await assert.rejects(
      createParish(users.bia, parishData({ communities: [{ name: 'Nossa Senhora', abbreviation: 'NSF' }] })),
      /sigla NSF está repetida/,
    );
    await assert.rejects(
      createParish(users.bia, parishData({ communities: [{ name: 'São Jõao', abbreviation: 'SJÃ' }] })),
      /de 2 a 4 letras/,
    );
    await assert.rejects(createParish(users.bia, parishData({ diocese_name: '' })), /Informe a diocese/);
    assert.equal(await scalar(`select count(*)::int from public.parish`), 1);
    assert.equal(await scalar(`select count(*)::int from public.diocese`), 0);
  });

  test('creates the parish with its main church, communities, code and a lead coordinator', async () => {
    const [created] = await createParish(users.bia, parishData());
    assert.match(created.code, /^PAR-[2-9A-HJKMNP-Z]{6}$/);
    ids.parish = created.id;
    ids.code = created.code;

    const [parish] = await rows(`select state, neighborhood, created_by, diocese_id from public.parish where id = $1`, [created.id]);
    assert.equal(parish.state, 'SP');
    assert.equal(parish.neighborhood, 'Jardim Proença');
    assert.equal(parish.created_by, users.bia);

    const communities = await rows(
      `select abbreviation, is_main_church, address from public.community where parish_id = $1 order by abbreviation`,
      [created.id],
    );
    assert.deepEqual(communities.map((c) => [c.abbreviation, c.is_main_church]), [
      ['NSF', true], ['SJO', false], ['SMA', false],
    ]);

    const [membership] = await rows(`select role, ministry, is_lead from public.membership where user_id = $1`, [users.bia]);
    assert.deepEqual(membership, { role: 'COORDINATOR', ministry: 'LECTORS', is_lead: true });

    const [diocese] = await rows(`select name, reviewed, created_by from public.diocese where id = $1`, [parish.diocese_id]);
    assert.deepEqual(diocese, { name: 'Arquidiocese de Campinas', reviewed: false, created_by: users.bia });

    assert.equal(await scalar(`select count(*)::int from public.audit_log where action = 'PARISH_CREATED'`), 1);
    assert.deepEqual(await parishlessOf(users.bia), []);
  });

  test('the invitation is used up: the same coordinator cannot create a second parish', async () => {
    await assert.rejects(createParish(users.bia, parishData({ name: 'Paróquia Outra' })), /já coordena essa pastoral/);
  });

  test('a typed diocese is reused by name and found by whoever typed it', async () => {
    const found = await as(users.bia, `select name, reviewed from public.search_dioceses('campinas')`);
    assert.deepEqual(found, [{ name: 'Arquidiocese de Campinas', reviewed: false }]);
    // Quem não digitou não vê a diocese ainda não revisada.
    assert.equal((await as(users.eva, `select * from public.search_dioceses('campinas')`)).length, 0);
  });
});

describe('joining a parish by code', () => {
  test('anyone logged in finds the parish by code, with or without the prefix', async () => {
    const [found] = await as(users.eva, `select * from public.find_parish_by_code($1)`, [
      ` ${ids.code.slice(4).toLowerCase()} `,
    ]);
    assert.equal(found.id, ids.parish);
    assert.equal(Number(found.community_count), 3);
    assert.deepEqual(found.coordinated_ministries, '{LECTORS}');
    assert.equal(found.diocese_name, 'Arquidiocese de Campinas');
  });

  test('only parishless coordinators can ask to join, one pending request per ministry', async () => {
    await assert.rejects(
      as(users.eva, `select public.request_to_join_parish($1, 'ALTAR_SERVERS')`, [ids.code]),
      /Só coordenadores convidados/,
    );
    await assert.rejects(
      as(users.gabi, `select public.request_to_join_parish('PAR-AAAAAA', 'ALTAR_SERVERS')`),
      /Não encontramos paróquia/,
    );
    [{ request_to_join_parish: ids.gabiRequest }] = await as(
      users.gabi,
      `select public.request_to_join_parish($1, 'ALTAR_SERVERS')`,
      [ids.code],
    );
    assert.ok(ids.gabiRequest);
    const existingCode = await scalar(`select code from public.parish where id = $1`, [ids.existingParish]);
    await assert.rejects(
      as(users.gabi, `select public.request_to_join_parish($1, 'ALTAR_SERVERS')`, [existingCode]),
      /pedido de entrada pendente/,
    );
    const [status] = await parishlessOf(users.gabi);
    assert.equal(status.join_parish_code, ids.code);
  });

  test('people outside the parish coordination cannot see or decide the request', async () => {
    assert.equal((await as(users.eva, `select * from public.pending_join_requests()`)).length, 0);
    await assert.rejects(
      as(users.eva, `select public.decide_join_request($1, true)`, [ids.gabiRequest]),
      /Só a coordenação da paróquia/,
    );
  });

  test('a coordinator of any ministry in the parish approves; the first one becomes lead', async () => {
    const pending = await as(users.bia, `select requester_name, ministry from public.pending_join_requests()`);
    assert.deepEqual(pending, [{ requester_name: 'Gabi Reis', ministry: 'ALTAR_SERVERS' }]);

    await as(users.bia, `select public.decide_join_request($1, true)`, [ids.gabiRequest]);
    const [membership] = await rows(
      `select id, role, ministry, parish_id, is_lead, created_by from public.membership where user_id = $1`,
      [users.gabi],
    );
    assert.equal(membership.parish_id, ids.parish);
    assert.equal(membership.is_lead, true);
    assert.equal(membership.created_by, users.bia);
    ids.gabiMembership = membership.id;

    await assert.rejects(
      as(users.bia, `select public.decide_join_request($1, false)`, [ids.gabiRequest]),
      /já decidido/,
    );
    assert.deepEqual(await parishlessOf(users.gabi), []);
  });

  test('the requester can cancel a pending request', async () => {
    const [{ request_to_join_parish: id }] = await as(
      users.fabio,
      `select public.request_to_join_parish($1, 'MINISTERS')`,
      [ids.code],
    );
    await assert.rejects(as(users.eva, `select public.cancel_join_request($1)`, [id]), /não encontrado/);
    await as(users.fabio, `select public.cancel_join_request($1)`, [id]);
    assert.equal(await scalar(`select status from public.join_request where id = $1`, [id]), 'CANCELED');
  });
});

describe('leaving and asking the Master for a new parish', () => {
  test('a coordinator leaves; the ministry shows up for the Master as without coordination', async () => {
    await as(users.gabi, `select public.leave_membership($1)`, [ids.gabiMembership]);
    assert.equal(await scalar(`select status from public.membership where id = $1`, [ids.gabiMembership]), 'ENDED');

    const without = await as(users.master, `select parish_id, ministry from public.ministries_without_coordinator()`);
    assert.deepEqual(without, [{ parish_id: ids.parish, ministry: 'ALTAR_SERVERS' }]);
    assert.equal((await as(users.bia, `select * from public.ministries_without_coordinator()`)).length, 0);
  });

  test('after leaving, creating a parish needs the Master authorization', async () => {
    const [status] = await parishlessOf(users.gabi);
    assert.equal(status.can_create, false);
    await assert.rejects(
      createParish(users.gabi, parishData({ ministry: 'ALTAR_SERVERS', name: 'Paróquia São Bento' })),
      /peça autorização ao Master/,
    );
  });

  test('the coordinator asks for a new parish; only the Master decides', async () => {
    await assert.rejects(
      as(users.fabio, `select public.request_new_parish('MINISTERS', 'Paróquia X', 'SP', 'Itu')`),
      /Você já pode cadastrar/,
    );
    const [{ request_new_parish: id }] = await as(
      users.gabi,
      `select public.request_new_parish('ALTAR_SERVERS', 'Paróquia São Bento', 'sp', 'Itu', 'Vou coordenar lá.')`,
    );
    await assert.rejects(
      as(users.gabi, `select public.request_new_parish('ALTAR_SERVERS', 'Outra', 'SP', 'Itu')`),
      /aguardando o Master/,
    );
    await assert.rejects(as(users.bia, `select public.decide_new_parish_request($1, true)`, [id]), /Só o Master/);
    await as(users.master, `select public.decide_new_parish_request($1, true)`, [id]);
    ids.newParishRequest = id;

    const [status] = await parishlessOf(users.gabi);
    assert.equal(status.can_create, true);
    assert.equal(status.new_parish_request_status, 'APPROVED');
  });

  test('the approval is used once', async () => {
    const [created] = await createParish(
      users.gabi,
      parishData({ ministry: 'ALTAR_SERVERS', name: 'Paróquia São Bento', city: 'Itu', diocese_name: 'Diocese de Jundiaí', communities: [] }),
    );
    assert.equal(await scalar(`select parish_id from public.new_parish_request where id = $1`, [ids.newParishRequest]), created.id);

    const [membership] = await rows(
      `select id from public.membership where user_id = $1 and status = 'ACTIVE'`,
      [users.gabi],
    );
    await as(users.gabi, `select public.leave_membership($1)`, [membership.id]);
    const [status] = await parishlessOf(users.gabi);
    assert.equal(status.can_create, false);
  });

  test('a parish admin cannot leave alone; a community leader can', async () => {
    const adminMembership = await scalar(
      `insert into public.membership (user_id, role, parish_id) values ($1, 'PARISH_ADMIN', $2) returning id`,
      [users.eva, ids.parish],
    );
    await assert.rejects(as(users.eva, `select public.leave_membership($1)`, [adminMembership]), /só é removido pelo Master/);

    const sjo = await scalar(`select id from public.community where parish_id = $1 and abbreviation = 'SJO'`, [ids.parish]);
    const leaderMembership = await scalar(
      `insert into public.membership (user_id, role, ministry, parish_id, community_id)
       values ($1, 'COMMUNITY_LEADER', 'LECTORS', $2, $3) returning id`,
      [users.eva, ids.parish, sjo],
    );
    await as(users.eva, `select public.leave_membership($1)`, [leaderMembership]);
    assert.equal(await scalar(`select status from public.membership where id = $1`, [leaderMembership]), 'ENDED');
  });
});

describe('editing the parish and its communities', () => {
  test('the coordination adds and edits communities; abbreviations stay unique', async () => {
    await assert.rejects(
      as(users.eva, `select public.save_community($1, null, 'Santa Rita', 'SRI')`, [ids.parish]),
      /Só a coordenação/,
    );
    await assert.rejects(
      as(users.bia, `select public.save_community($1, null, 'São João', 'sjo')`, [ids.parish]),
      /sigla SJO já é usada/,
    );
    const [{ save_community: id }] = await as(
      users.bia,
      `select public.save_community($1, null, ' Santa  Rita ', 'sri', 'Rua B, 5')`,
      [ids.parish],
    );
    ids.sri = id;
    await as(users.bia, `select public.save_community($1, $2, 'Santa Rita de Cássia', 'SRC')`, [ids.parish, id]);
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

  test('the coordination edits parish data, but not the code', async () => {
    await as(users.bia, `select public.update_parish($1, $2)`, [
      ids.parish,
      JSON.stringify({ name: 'Paróquia N. S. de Fátima', state: 'SP', city: 'Campinas', diocese_name: 'Arquidiocese de Campinas', deanery: 'Forania Sul' }),
    ]);
    const [parish] = await rows(`select name, deanery, code from public.parish where id = $1`, [ids.parish]);
    assert.deepEqual(parish, { name: 'Paróquia N. S. de Fátima', deanery: 'Forania Sul', code: ids.code });
    await assert.rejects(
      as(users.eva, `select public.update_parish($1, $2)`, [ids.parish, JSON.stringify({ name: 'X', state: 'SP', city: 'Y' })]),
      /Só a coordenação/,
    );
  });
});

describe('Master area', () => {
  test('overview counts and parish list are for the Master only', async () => {
    const [overview] = await as(users.master, `select * from public.master_overview()`);
    assert.equal(Number(overview.parishes), 3);
    assert.equal(Number(overview.unreviewed_dioceses), 2);
    await assert.rejects(as(users.bia, `select * from public.master_overview()`), /Só o Master/);

    const parishes = await as(users.master, `select name, community_count from public.master_parishes()`);
    assert.equal(parishes.length, 3);
    assert.equal((await as(users.bia, `select * from public.master_parishes()`)).length, 0);
  });

  test('the Master reviews a typed diocese or merges it into another', async () => {
    const campinas = await scalar(`select id from public.diocese where name = 'Arquidiocese de Campinas'`);
    const jundiai = await scalar(`select id from public.diocese where name = 'Diocese de Jundiaí'`);
    await assert.rejects(as(users.bia, `select public.review_diocese($1, 'X')`, [campinas]), /Só o Master/);
    await assert.rejects(
      as(users.master, `select public.review_diocese($1, 'diocese de jundiai')`, [campinas]),
      /Já existe uma diocese/,
    );
    await as(users.master, `select public.review_diocese($1, 'Arquidiocese de Campinas', 'sp')`, [campinas]);
    assert.deepEqual(
      (await rows(`select reviewed, state from public.diocese where id = $1`, [campinas]))[0],
      { reviewed: true, state: 'SP' },
    );
    // Agora revisada, aparece para todos.
    assert.equal((await as(users.eva, `select * from public.search_dioceses('Campinas')`)).length, 1);

    await as(users.master, `select public.merge_diocese($1, $2)`, [jundiai, campinas]);
    assert.equal(await scalar(`select count(*)::int from public.diocese`), 1);
    assert.equal(
      await scalar(`select count(*)::int from public.parish where diocese_id = $1`, [campinas]),
      2,
    );
  });
});
