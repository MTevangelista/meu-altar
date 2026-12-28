// Testes do cadastro direto pela equipe e da remoção de responsável sem conta
// (20261227000300_team_registration_and_guardian_removal.sql). Rodar com: npm run db:test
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

const create = (user, data = {}) =>
  as(user, `select public.create_altar_server($1) as id`, [
    JSON.stringify({
      home_community_id: ids.sjo,
      ministry: 'ALTAR_SERVERS',
      full_name: data.display_name,
      birth_date: '2014-03-10',
      role: 'SERVER',
      ...data,
    }),
  ]).then(([row]) => row.id);
const update = (user, server, data) =>
  as(user, `select public.update_altar_server($1, $2)`, [server, JSON.stringify(data)]);

const serverRow = async (id) => (await rows(`select * from public.altar_server where id = $1`, [id]))[0];
const guardiansOf = (server) =>
  rows(`select id, name, user_id, consent_at from public.guardian where altar_server_id = $1 order by name`, [server]);
const countServers = () => scalar(`select count(*)::int from public.altar_server`);

async function addGuardian(server, name, user = null, consented = false) {
  return scalar(
    `insert into public.guardian (altar_server_id, name, phone, user_id, consent_at)
     values ($1, $2, '19 99999-0000', $3, case when $4 then now() end) returning id`,
    [server, name, user, consented],
  );
}

const guardian = (name, extra = {}) => ({ name, phone: '(19) 99999-0000', relationship: 'Mãe', ...extra });

before(async () => {
  db = await createDatabase();
  for (const [key, name] of [
    ['helena', 'Helena Prado'], // Admin
    ['ana', 'Ana Souza'], // coordenação dos Coroinhas
    ['paulo', 'Paulo Mendes'], // liderança da SJO (Coroinhas)
    ['nara', 'Nara Lima'], // liderança da NSF (Coroinhas)
    ['rita', 'Rita Leitora'], // coordenação dos Leitores
    ['maria', 'Maria Silva'], // responsável com conta
    ['bento', 'Bento Alves'], // Admin de outra paróquia
    ['fora', 'Sem Vínculo'],
  ]) {
    users[key] = await createUser(db, `${key}@exemplo.com`, name);
  }

  const parish = (name, user) =>
    scalar(`insert into public.parish (name, state, city, created_by) values ($1, 'SP', 'Campinas', $2) returning id`, [name, user]);
  ids.parish = await parish('Paróquia N. Sra. de Fátima', users.helena);
  ids.otherParish = await parish('Paróquia São Bento', users.bento);

  const community = (parishId, name, abbreviation, { main = false, active = true } = {}) =>
    scalar(
      `insert into public.community (parish_id, name, abbreviation, is_main_church, active)
       values ($1, $2, $3, $4, $5) returning id`,
      [parishId, name, abbreviation, main, active],
    );
  ids.nsf = await community(ids.parish, 'N. Sra. de Fátima', 'NSF', { main: true });
  ids.sjo = await community(ids.parish, 'São José Operário', 'SJO');
  ids.old = await community(ids.parish, 'Santa Clara', 'SCL', { active: false });
  ids.sbe = await community(ids.otherParish, 'São Bento', 'SBE', { main: true });

  await db.query(
    `insert into public.membership (user_id, role, ministry, parish_id, community_id) values
       ($1, 'PARISH_ADMIN', null, $6, null),
       ($2, 'COORDINATOR', 'ALTAR_SERVERS', $6, null),
       ($3, 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $6, $7),
       ($4, 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $6, $8),
       ($5, 'COORDINATOR', 'LECTORS', $6, null),
       ($9, 'PARISH_ADMIN', null, $10, null)`,
    [users.helena, users.ana, users.paulo, users.nara, users.rita, ids.parish, ids.sjo, ids.nsf, users.bento, ids.otherParish],
  );
});

describe('registering directly by the team', () => {
  test('admin, coordination and the community leader can; the record starts without account or skills', async () => {
    for (const [user, name] of [
      [users.helena, 'Alice Prado'],
      [users.ana, 'Bruno Souza'],
      [users.paulo, 'Caio Mendes'],
    ]) {
      const id = await create(user, {
        display_name: name,
        phone: ' ',
        other_community_ids: [ids.nsf, ids.sjo, ids.old, ids.sbe],
        availability: [{ weekday: 0, shift: 'MORNING' }, { weekday: 0, shift: 'MORNING' }],
      });
      const server = await serverRow(id);
      assert.deepEqual(
        [server.parish_id, server.home_community_id, server.user_id, server.skills_set_at, server.created_by, server.phone],
        [ids.parish, ids.sjo, null, null, user, null],
      );
      // Só NSF: SJO é a origem, SCL está desativada e SBE é de outra paróquia.
      const others = await rows(`select community_id from public.altar_server_community where altar_server_id = $1`, [id]);
      assert.deepEqual(others.map((row) => row.community_id), [ids.nsf]);
      assert.equal(await scalar(`select count(*)::int from public.availability where altar_server_id = $1`, [id]), 1);
      assert.deepEqual(await guardiansOf(id), []);
    }
  });

  test('guardians come in without account and without consent, whatever is sent', async () => {
    const id = await create(users.ana, {
      display_name: 'Duda Reis',
      consent: true,
      user_id: users.ana,
      guardians: [guardian('Vera Reis', { is_account_holder: true, user_id: users.maria, consent_at: '2026-01-01' })],
    });
    const [vera] = await guardiansOf(id);
    assert.deepEqual([vera.name, vera.user_id, vera.consent_at], ['Vera Reis', null, null]);
    assert.equal((await serverRow(id)).user_id, null);

    const [log] = await rows(`select user_id, data from public.audit_log where entity_id = $1`, [id]);
    assert.equal(log.user_id, users.ana);
    assert.deepEqual(log.data, { minor: true, guardians: 1 });
  });

  test('the role is only for altar servers', async () => {
    const id = await create(users.rita, { display_name: 'Elisa Leitora', ministry: 'LECTORS' });
    assert.deepEqual([(await serverRow(id)).ministry, (await serverRow(id)).role], ['LECTORS', null]);
    await assert.rejects(create(users.ana, { display_name: 'Fabio Lima', role: null }), /Escolha o cargo/);
  });

  test('nobody registers outside their reach', async () => {
    const before = await countServers();
    const attempts = [
      // outra pastoral
      [users.rita, {}],
      [users.ana, { ministry: 'LECTORS' }],
      [users.paulo, { ministry: 'LECTORS' }],
      // outra comunidade
      [users.paulo, { home_community_id: ids.nsf }],
      [users.nara, {}],
      // outra paróquia
      [users.bento, {}],
      [users.helena, { home_community_id: ids.sbe }],
      // responsável, visitante com conta e dados que faltam
      [users.maria, {}],
      [users.fora, {}],
      [users.helena, { home_community_id: null }],
      [users.helena, { ministry: null }],
    ];
    for (const [user, data] of attempts) {
      await assert.rejects(create(user, { display_name: 'Gil Souza', ...data }), /não pode cadastrar/);
    }
    await assert.rejects(create(users.helena, { display_name: 'Gil Souza', home_community_id: ids.old }), /desativada/);
    assert.equal(await countServers(), before);
  });

  test('invalid data is refused and nothing is left behind', async () => {
    const before = await countServers();
    await assert.rejects(create(users.ana, { display_name: ' álice  PRADO ' }), /Já existe um servidor/);
    await assert.rejects(create(users.ana, { display_name: 'Heitor' }), /nome e sobrenome/);
    await assert.rejects(create(users.ana, { display_name: 'Heitor Dias', birth_date: '' }), /data de nascimento/);
    await assert.rejects(
      create(users.ana, { display_name: 'Heitor Dias', guardians: [{ name: 'Ivo Dias', phone: ' ' }] }),
      /nome e telefone/,
    );
    assert.equal(await countServers(), before);
  });

  test('the name check answers only to who can register there', async () => {
    const found = (user, community = ids.sjo) =>
      as(user, `select public.find_new_altar_server_name_conflict($1, 'ALTAR_SERVERS', 'ALICE prado') as found`, [
        community,
      ]).then(([row]) => row.found);
    assert.equal(await found(users.paulo), 'Alice Prado (SJO)');
    assert.equal(await found(users.nara, ids.nsf), 'Alice Prado (SJO)');
    for (const user of [users.nara, users.rita, users.bento, users.fora]) assert.equal(await found(user), null);
  });

  test('nobody inserts a server directly, not even the admin', async () => {
    await assert.rejects(
      as(
        users.helena,
        `insert into public.altar_server (parish_id, home_community_id, ministry, full_name, display_name, birth_date, role)
         values ($1, $2, 'ALTAR_SERVERS', 'Jonas Luz', 'Jonas Luz', '2014-01-01', 'SERVER')`,
        [ids.parish, ids.sjo],
      ),
      /permission denied/,
    );
  });

  test('a minor without guardian can be edited later by the team, and gets no consent from it', async () => {
    const id = await create(users.paulo, { display_name: 'Kaio Nunes' });
    await update(users.paulo, id, { phone: '(19) 91111-0000', guardians: [], removed_guardian_ids: [], consent: true });
    assert.equal((await serverRow(id)).phone, '(19) 91111-0000');
    for (const user of [users.nara, users.rita, users.fora]) {
      await assert.rejects(update(user, id, { phone: '1' }), /Servidor não encontrado/);
    }

    await update(users.paulo, id, { guardians: [guardian('Lia Nunes')], consent: true });
    const [lia] = await guardiansOf(id);
    assert.equal(lia.consent_at, null);
    // Depois de informado, o último não sai mais.
    await assert.rejects(update(users.paulo, id, { removed_guardian_ids: [lia.id] }), /pelo menos um responsável/);
  });
});

describe('removing a guardian without account (RN-08, RF-65a)', () => {
  test('one who already consented leaves, and who stays may still owe the consent', async () => {
    const id = await create(users.ana, { display_name: 'Luna Melo' });
    const consented = await addGuardian(id, 'Nilo Melo', null, true);
    const pending = await addGuardian(id, 'Olga Melo');

    // Repetir o id não conta duas vezes na auditoria.
    await update(users.ana, id, { removed_guardian_ids: [consented, consented] });
    assert.deepEqual((await guardiansOf(id)).map((row) => [row.id, row.consent_at]), [[pending, null]]);
    const data = await scalar(
      `select data from public.audit_log where entity_id = $1 and action = 'ALTAR_SERVER_UPDATED'`,
      [id],
    );
    assert.deepEqual(data, { removed_guardians: 1 });
  });

  test('the guardian with an account can remove another one without account', async () => {
    const id = await create(users.ana, { display_name: 'Mel Silva' });
    await addGuardian(id, 'Maria Silva', users.maria, true);
    const other = await addGuardian(id, 'Pablo Silva', null, true);
    await update(users.maria, id, { removed_guardian_ids: [other] });
    assert.deepEqual((await guardiansOf(id)).map((row) => row.name), ['Maria Silva']);
  });

  test('the last guardian of a minor stays, even after consenting', async () => {
    const id = await create(users.ana, { display_name: 'Noah Dias' });
    const only = await addGuardian(id, 'Quim Dias', null, true);
    for (const user of [users.ana, users.helena, users.paulo]) {
      await assert.rejects(update(user, id, { removed_guardian_ids: [only] }), /pelo menos um responsável/);
    }
    assert.equal((await guardiansOf(id)).length, 1);
  });

  test('an adult can be left without emergency contacts', async () => {
    const id = await create(users.ana, {
      display_name: 'Otto Ramos',
      birth_date: '1990-01-01',
      guardians: [guardian('Rui Ramos')],
    });
    const [contact] = await guardiansOf(id);
    await update(users.ana, id, { removed_guardian_ids: [contact.id] });
    assert.deepEqual(await guardiansOf(id), []);
  });
});

// Ligar depois a conta do responsável a um cadastro feito pela equipe ainda não existe: o convite
// sempre cria um cadastro novo, e só o nome na escala impede a repetição.
test('inviting the guardian of a server registered by the team does not reach that record', async () => {
  const existing = await create(users.ana, { display_name: 'Pietro Alves' });
  const [invitation] = await as(
    users.ana,
    `select * from public.create_invitation('fora@exemplo.com', 'ALTAR_SERVER', 'ALTAR_SERVERS', $1, $2)`,
    [ids.parish, ids.sjo],
  );
  const register = (displayName) =>
    as(users.fora, `select public.register_altar_server($1, $2) as id`, [
      invitation.token,
      JSON.stringify({
        full_name: 'Pietro Alves',
        display_name: displayName,
        birth_date: '2014-03-10',
        role: 'SERVER',
        guardians: [guardian('Sara Alves', { is_account_holder: true })],
        consent: true,
      }),
    ]).then(([row]) => row.id);

  await assert.rejects(register('Pietro Alves'), /Já existe um servidor/);
  const duplicate = await register('Pietro Souza');
  assert.notEqual(duplicate, existing);
  assert.deepEqual(await guardiansOf(existing), []);
});

test('visitors cannot call the new functions', async () => {
  await db.exec(`set role anon`);
  try {
    for (const call of [
      `create_altar_server('{}')`,
      `find_new_altar_server_name_conflict('${ids.sjo}', 'ALTAR_SERVERS', 'Alice Prado')`,
    ]) {
      await assert.rejects(db.query(`select public.${call}`), /permission denied/, call);
    }
  } finally {
    await db.exec(`reset role`);
  }
});
