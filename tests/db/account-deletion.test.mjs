// Testes da exclusão da própria conta (20261227000400_adult_registration_and_account_deletion.sql).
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

  test('a guardian leaves; the child record stays with the name as contact and no access', async () => {
    await remove(users.maria);
    assert.equal(await exists(users.maria), false);
    assert.equal(await scalar(`select count(*)::int from auth.users where id = $1`, [users.maria]), 0);
    const [guardian] = await rows(`select name, user_id, consent_at from public.guardian where altar_server_id = $1`, [ids.lucas]);
    assert.deepEqual([guardian.name, guardian.user_id], ['Maria Silva', null]);
    assert.ok(guardian.consent_at);
    assert.equal(await count('altar_server', 'id = $1 and created_by is null and active', [ids.lucas]), 1);
  });

  test('an adult server leaves; the record stays without the account', async () => {
    await remove(users.davi);
    assert.equal(await count('altar_server', 'id = $1 and user_id is null and active', [ids.davi]), 1);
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
      for (const call of [`delete_own_account()`, `account_deletion_impact()`]) {
        await assert.rejects(db.query(`select public.${call}`), /permission denied/, call);
      }
    } finally {
      await db.exec(`reset role`);
    }
  });
});
