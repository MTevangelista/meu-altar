// Testes da exclusão da própria conta (20261227000400_adult_registration_and_account_deletion.sql e
// 20261228000100_deactivate_altar_servers_on_account_deletion.sql).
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
const remove = (user, parishes = []) => as(user, `select public.delete_own_account($1)`, [parishes]);
const impact = (user) => as(user, `select parish_id, impact from public.account_deletion_impact()`);
const exists = async (user) => (await scalar(`select count(*)::int from public.profile where id = $1`, [user])) === 1;
const count = (table, where, params) => scalar(`select count(*)::int from public.${table} where ${where}`, params);

before(async () => {
  db = await createDatabase();
  for (const [key, name] of [
    ['helena', 'Helena Prado'], // Admin
    ['ana', 'Ana Souza'], // coordenação
    ['maria', 'Maria Silva'], // responsável por Lucas
    ['davi', 'Davi Rocha'], // servidor adulto
    ['bento', 'Bento Alves'], // sozinho em outra paróquia
    ['master', 'Suporte'],
    ['fora', 'Sem Vínculo'],
  ]) {
    users[key] = await createUser(db, `${key}@exemplo.com`, name);
  }
  await db.query(`update public.profile set is_master = true where id = $1`, [users.master]);

  const createParish = async (user, name) =>
    (
      await as(user, `select public.create_parish($1) as id`, [
        JSON.stringify({ name, state: 'sp', city: 'Campinas', main_church: { name, abbreviation: 'abc' } }),
      ])
    )[0].id;
  ids.parish = await createParish(users.helena, 'Paróquia N. Sra. de Fátima');
  ids.otherParish = await createParish(users.bento, 'Paróquia São Bento');
  ids.community = await scalar(`select id from public.community where parish_id = $1`, [ids.parish]);

  await db.query(
    `insert into public.membership (user_id, role, ministry, parish_id, created_by)
     values ($1, 'COORDINATOR', 'ALTAR_SERVERS', $2, $3)`,
    [users.ana, ids.parish, users.helena],
  );

  const addServer = (name, birthDate, user = null, createdBy = null) =>
    scalar(
      `insert into public.altar_server
         (parish_id, home_community_id, ministry, full_name, display_name, birth_date, role, user_id, created_by)
       values ($1, $2, 'ALTAR_SERVERS', $3, $3, $4, 'SERVER', $5, $6) returning id`,
      [ids.parish, ids.community, name, birthDate, user, createdBy],
    );
  ids.lucas = await addServer('Lucas Silva', '2014-03-10', null, users.maria);
  ids.davi = await addServer('Davi Rocha', '2000-01-01', users.davi, users.davi);
  await db.query(
    `insert into public.guardian (altar_server_id, name, phone, user_id, consent_at)
     values ($1, 'Maria Silva', '19 99999-0000', $2, now())`,
    [ids.lucas, users.maria],
  );
});

describe('deleting my own account', () => {
  test('every reference to an account says what happens when it is deleted', async () => {
    const blocking = await rows(
      `select conrelid::regclass::text as table_name, conname from pg_constraint
       where contype = 'f' and confrelid = 'public.profile'::regclass and confdeltype not in ('c', 'n')`,
    );
    assert.deepEqual(blocking, []);
  });

  test('the only Admin of a parish with other people cannot leave it like that', async () => {
    assert.deepEqual(await impact(users.helena), [{ parish_id: ids.parish, impact: 'NEEDS_ADMIN' }]);
    await assert.rejects(remove(users.helena, [ids.parish]), /pelo menos um Admin/);
    assert.ok(await exists(users.helena));
  });

  test('a guardian leaves; the child record stays, deactivated, with the name as contact and no access', async () => {
    await remove(users.maria);
    assert.equal(await exists(users.maria), false);
    assert.equal(await scalar(`select count(*)::int from auth.users where id = $1`, [users.maria]), 0);
    const [guardian] = await rows(`select name, user_id, consent_at from public.guardian where altar_server_id = $1`, [ids.lucas]);
    assert.deepEqual([guardian.name, guardian.user_id], ['Maria Silva', null]);
    assert.ok(guardian.consent_at);
    assert.equal(
      await count('altar_server', 'id = $1 and created_by is null and not active and account_deleted_at is not null', [ids.lucas]),
      1,
    );
  });

  test('an adult server leaves; the record stays, deactivated, without the account', async () => {
    await remove(users.davi);
    assert.equal(
      await count('altar_server', 'id = $1 and user_id is null and not active and account_deleted_at is not null', [ids.davi]),
      1,
    );
  });

  test('a team member leaves with the memberships and the invitations, and the e-mail disappears', async () => {
    await as(users.helena, `select * from public.create_invitation('fora@exemplo.com', 'COORDINATOR', 'LECTORS', $1)`, [ids.parish]);
    await as(users.ana, `select * from public.create_invitation('outro@exemplo.com', 'ALTAR_SERVER', 'ALTAR_SERVERS', $1, $2)`, [
      ids.parish,
      ids.community,
    ]);
    await remove(users.fora);
    assert.equal(await count('invitation', 'email = $1', ['fora@exemplo.com']), 0);
    assert.equal(await count('audit_log', `data ->> 'email' = $1`, ['fora@exemplo.com']), 0);

    await remove(users.ana);
    assert.equal(await count('membership', 'user_id = $1', [users.ana]), 0);
    assert.equal(await count('invitation', 'email = $1', ['outro@exemplo.com']), 0);
    assert.equal(await count('audit_log', `action = 'ACCOUNT_DELETED' and user_id is null`, []), 4);
  });

  test('the last person must confirm, and the parish goes too', async () => {
    assert.deepEqual(await impact(users.bento), [{ parish_id: ids.otherParish, impact: 'DELETES_PARISH' }]);
    await assert.rejects(remove(users.bento), /apagada junto/);
    await assert.rejects(remove(users.bento, [ids.parish]), /apagada junto/);
    assert.ok(await exists(users.bento));
    await remove(users.bento, [ids.otherParish]);
    assert.equal(await exists(users.bento), false);
    assert.equal(await count('parish', 'id = $1', [ids.otherParish]), 0);
    assert.equal(await count('parish', 'id = $1', [ids.parish]), 1);
  });

  test('the Master account and visitors cannot', async () => {
    await assert.rejects(remove(users.master), /Master/);
    assert.ok(await exists(users.master));
    await db.exec(`set role anon`);
    try {
      for (const call of [`delete_own_account()`, `account_deletion_impact()`, `account_deletion_altar_servers()`]) {
        await assert.rejects(db.query(`select public.${call}`), /permission denied/, call);
      }
    } finally {
      await db.exec(`reset role`);
    }
  });
});

describe('altar server records when an account is deleted', () => {
  const setActive = (user, server, active) => as(user, `select public.set_altar_server_active($1, $2)`, [server, active]);
  const preview = async (user) =>
    (await as(user, `select display_name, is_self, active, keeps_access from public.account_deletion_altar_servers()`)).map(
      (row) => [row.display_name, row.is_self, row.active, row.keeps_access],
    );
  const state = async (server) => {
    const [row] = await rows(`select active, account_deleted_at from public.altar_server where id = $1`, [server]);
    return { active: row.active, accountDeleted: row.account_deleted_at !== null };
  };
  const deactivations = (server) =>
    rows(`select user_id, data from public.audit_log where action = 'ALTAR_SERVER_DEACTIVATED' and entity_id = $1`, [server]);

  async function addUser(key, name) {
    users[key] = await createUser(db, `${key}@exemplo.com`, name);
    return users[key];
  }

  async function addServer(name, { birthDate = '2014-03-10', user = null, guardians = [], parish = ids.home } = {}) {
    const community = await scalar(`select id from public.community where parish_id = $1 and is_main_church`, [parish]);
    const server = await scalar(
      `insert into public.altar_server
         (parish_id, home_community_id, ministry, full_name, display_name, birth_date, role, user_id)
       values ($1, $2, 'ALTAR_SERVERS', $3, $3, $4, 'SERVER', $5) returning id`,
      [parish, community, name, birthDate, user],
    );
    // Só o primeiro responsável pode vir de um convite; os demais são gravados aqui direto.
    for (const guardian of guardians) {
      await db.query(
        `insert into public.guardian (altar_server_id, name, phone, user_id, consent_at)
         values ($1, $2, '19 99999-0000', $3, case when $3::uuid is not null then now() end)`,
        [server, guardian ? 'Responsável com conta' : 'Contato sem conta', guardian],
      );
    }
    return server;
  }

  async function createParish(user, name) {
    const [{ id }] = await as(user, `select public.create_parish($1) as id`, [
      JSON.stringify({ name, state: 'sp', city: 'Campinas', main_church: { name, abbreviation: 'abc' } }),
    ]);
    return id;
  }

  before(async () => {
    await addUser('clara', 'Clara Dias'); // Admin
    ids.home = await createParish(users.clara, 'Paróquia Santa Clara');
    for (const [key, name] of [
      ['rosa', 'Rosa Melo'], // responsável única por dois
      ['joana', 'Joana Reis'], // divide um dependente com Pedro
      ['pedro', 'Pedro Reis'],
      ['sara', 'Sara Pinto'], // o outro responsável não tem conta
    ]) {
      await addUser(key, name);
    }
    ids.caio = await addServer('Caio Melo', { guardians: [users.rosa] });
    ids.bia = await addServer('Bia Melo', { guardians: [users.rosa] });
    ids.old = await addServer('Nina Melo', { guardians: [users.rosa] });
    await setActive(users.clara, ids.old, false);
    ids.tiago = await addServer('Tiago Reis', { guardians: [users.joana, users.pedro] });
    ids.ester = await addServer('Ester Pinto', { guardians: [users.sara, null] });
  });

  test('the preview lists each record of the account and what happens to it', async () => {
    assert.deepEqual(await preview(users.rosa), [
      ['Bia Melo', false, true, false],
      ['Caio Melo', false, true, false],
      ['Nina Melo', false, false, false],
    ]);
    assert.deepEqual(await preview(users.joana), [['Tiago Reis', false, true, true]]);
    assert.deepEqual(await preview(users.sara), [['Ester Pinto', false, true, false]]);
    assert.deepEqual(await preview(users.clara), []);
  });

  test('the only guardian of more than one dependent: all are deactivated and audited without personal data', async () => {
    await remove(users.rosa);
    for (const server of [ids.caio, ids.bia]) {
      assert.deepEqual(await state(server), { active: false, accountDeleted: true });
      assert.deepEqual(await deactivations(server), [{ user_id: null, data: { reason: 'ACCOUNT_DELETED' } }]);
    }
    // Já estava desativado: guarda só o motivo, sem registrar outra desativação.
    assert.deepEqual(await state(ids.old), { active: false, accountDeleted: true });
    assert.equal((await deactivations(ids.old)).length, 1);
    assert.equal(await count('guardian', 'altar_server_id = $1 and user_id is null and consent_at is not null', [ids.caio]), 1);
  });

  test('with two guardians with an account, the record stays active until the second one leaves', async () => {
    await remove(users.joana);
    assert.deepEqual(await state(ids.tiago), { active: true, accountDeleted: false });
    assert.deepEqual(await preview(users.pedro), [['Tiago Reis', false, true, false]]);
    await remove(users.pedro);
    assert.deepEqual(await state(ids.tiago), { active: false, accountDeleted: true });
  });

  test('a second guardian without an account does not keep the record active', async () => {
    await remove(users.sara);
    assert.deepEqual(await state(ids.ester), { active: false, accountDeleted: true });
    assert.equal(await count('guardian', 'altar_server_id = $1', [ids.ester]), 2);
  });

  test('the team reactivates, even a minor, and the reason stays on the record', async () => {
    await setActive(users.clara, ids.caio, true);
    assert.deepEqual(await state(ids.caio), { active: true, accountDeleted: true });
  });

  test('a guardian cannot change the status, by any route', async () => {
    await addUser('vera', 'Vera Cunha');
    ids.iris = await addServer('Íris Cunha', { guardians: [users.vera] });
    await assert.rejects(setActive(users.vera, ids.iris, false), /coordenação/);
    for (const change of [`active = false`, `account_deleted_at = now()`]) {
      await assert.rejects(as(users.vera, `update public.altar_server set ${change} where id = $1`, [ids.iris]), /permission denied/);
    }
    await setActive(users.clara, ids.iris, false);
    await assert.rejects(setActive(users.vera, ids.iris, true), /coordenação/);
    await assert.rejects(
      as(users.vera, `select public.update_altar_server($1, '{"phone": "19 98888-0000"}')`, [ids.iris]),
      /desativado/,
    );
    assert.deepEqual(await state(ids.iris), { active: false, accountDeleted: false });
  });

  test('the only Admin who is also a guardian is stopped, and nothing changes', async () => {
    ids.own = await addServer('Davi Dias', { guardians: [users.clara] });
    await assert.rejects(remove(users.clara, [ids.home]), /pelo menos um Admin/);
    assert.ok(await exists(users.clara));
    assert.deepEqual(await state(ids.own), { active: true, accountDeleted: false });
    assert.equal((await deactivations(ids.own)).length, 0);
  });

  test('the last person takes the parish along; records elsewhere are only deactivated', async () => {
    await addUser('lia', 'Lia Torres');
    const own = await createParish(users.lia, 'Paróquia Santa Lia');
    const there = await addServer('Lia Torres', { birthDate: '1990-05-05', user: users.lia, parish: own });
    const here = await addServer('Noa Torres', { guardians: [users.lia] });
    // O da paróquia que vai ser apagada não aparece como "será desativado".
    assert.deepEqual(await preview(users.lia), [['Noa Torres', false, true, false]]);
    await assert.rejects(remove(users.lia), /apagada junto/);
    assert.deepEqual(await state(here), { active: true, accountDeleted: false });
    await remove(users.lia, [own]);
    assert.equal(await count('altar_server', 'id = $1', [there]), 0);
    assert.deepEqual(await state(here), { active: false, accountDeleted: true });
  });
});
