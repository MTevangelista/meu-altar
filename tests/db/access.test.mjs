// Testes das regras de acesso (RLS) e regras de negócio do banco.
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

const insertAltarServer = `
  insert into public.altar_server (parish_id, home_community_id, ministry, full_name, display_name, birth_date, role, user_id)
  values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`;

before(async () => {
  db = await createDatabase();

  // Instalação: o primeiro usuário vira Master.
  users.master = await createUser(db, 'master@exemplo.com', 'Master');
  await db.query(`select public.set_master('master@exemplo.com')`);

  for (const [key, email, name] of [
    ['ana', 'ana@exemplo.com', 'Ana Souza'],
    ['paulo', 'paulo@exemplo.com', 'Paulo Mendes'],
    ['priest', 'padre@exemplo.com', 'Pe. João'],
    ['rita', 'rita@exemplo.com', 'Rita Leitora'],
    ['maria', 'maria@exemplo.com', 'Maria Silva'],
    ['davi', 'davi@exemplo.com', 'Davi Rocha'],
    ['outsider', 'fora@exemplo.com', 'Sem Vínculo'],
  ]) {
    users[key] = await createUser(db, email, name);
  }

  ids.parish = await scalar(
    `insert into public.parish (name, state, city, created_by) values ('Paróquia N. Sra. de Fátima', 'SP', 'Campinas', $1) returning id`,
    [users.ana],
  );
  ids.nsf = await scalar(
    `insert into public.community (parish_id, name, abbreviation, is_main_church) values ($1, 'N. Sra. de Fátima', 'NSF', true) returning id`,
    [ids.parish],
  );
  ids.sjo = await scalar(
    `insert into public.community (parish_id, name, abbreviation) values ($1, 'São José Operário', 'SJO') returning id`,
    [ids.parish],
  );

  await db.query(
    `insert into public.membership (user_id, role, ministry, parish_id, community_id, is_lead) values
       ($1, 'COORDINATOR', 'ALTAR_SERVERS', $5, null, true),
       ($2, 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $5, $6, false),
       ($3, 'PARISH_ADMIN', null, $5, null, false),
       ($4, 'COORDINATOR', 'LECTORS', $5, null, true)`,
    [users.ana, users.paulo, users.priest, users.rita, ids.parish, ids.sjo],
  );

  ids.lucas = await scalar(insertAltarServer, [
    ids.parish, ids.nsf, 'ALTAR_SERVERS', 'Lucas Silva Pereira', 'Lucas Silva', '2014-03-10', 'SERVER', null,
  ]);
  await db.query(
    `insert into public.guardian (altar_server_id, name, phone, relationship, user_id, consent_at)
     values ($1, 'Maria Silva', '19 99999-0000', 'mãe', $2, now())`,
    [ids.lucas, users.maria],
  );
  ids.davi = await scalar(insertAltarServer, [
    ids.parish, ids.sjo, 'ALTAR_SERVERS', 'Davi Rocha', 'Davi Rocha', '2000-01-01', 'MASTER_OF_CEREMONIES', users.davi,
  ]);

  ids.mainChurchMass = await scalar(
    `insert into public.mass (community_id, starts_at, title) values ($1, '2027-01-10 10:00-03', '2º Domingo') returning id`,
    [ids.nsf],
  );
  ids.mainChurchRoster = await scalar(
    `insert into public.roster (mass_id, ministry) values ($1, 'ALTAR_SERVERS') returning id`,
    [ids.mainChurchMass],
  );
  await db.query(`insert into public.roster_entry (roster_id, altar_server_id) values ($1, $2)`, [ids.mainChurchRoster, ids.lucas]);

  ids.thurifer = await scalar(`select id from public.skill where name = 'Turiferário'`);
  ids.mainMasterOfCeremonies = await scalar(`select id from public.skill where name = 'Cerimoniário Principal'`);
});

describe('sign-up and Master', () => {
  test('creates the profile automatically with name and email', async () => {
    const profile = (await rows(`select name, email, is_master from public.profile where id = $1`, [users.ana]))[0];
    assert.deepEqual(profile, { name: 'Ana Souza', email: 'ana@exemplo.com', is_master: false });
  });

  test('a regular user cannot become Master', async () => {
    await assert.rejects(
      asUser(db, users.outsider, () => db.query(`update public.profile set is_master = true where id = $1`, [users.outsider])),
      /permission denied/,
    );
    await assert.rejects(
      asUser(db, users.outsider, () => db.query(`select public.set_master('fora@exemplo.com')`)),
      /permission denied/,
    );
  });

  test('a user edits their own name but not someone else’s', async () => {
    await asUser(db, users.outsider, async () => {
      await db.query(`update public.profile set name = 'Novo Nome' where id = $1`, [users.outsider]);
      const result = await db.query(`update public.profile set name = 'Invadido' where id = $1`, [users.ana]);
      assert.equal(result.affectedRows, 0);
    });
    assert.equal(await scalar(`select name from public.profile where id = $1`, [users.ana]), 'Ana Souza');
  });
});

describe('parish', () => {
  test('a parish is visible only to its members and the Master', async () => {
    const visibleTo = async (user) =>
      (await asUser(db, user, () => rows(`select id from public.parish where id = $1`, [ids.parish]))).length;
    assert.equal(await visibleTo(users.outsider), 0);
    for (const member of [users.ana, users.paulo, users.priest, users.maria, users.davi, users.master]) {
      assert.equal(await visibleTo(member), 1);
    }
    await db.exec(`set role anon`);
    await assert.rejects(db.query(`select * from public.parish`), /permission denied/);
    await db.exec(`reset role`);
  });

  test('duplicate community abbreviation in the parish is rejected', async () => {
    await assert.rejects(
      db.query(`insert into public.community (parish_id, name, abbreviation) values ($1, 'Outra', 'SJO')`, [ids.parish]),
      /duplicate key/,
    );
  });

  test('community leader cannot edit the parish; coordinator and admin can', async () => {
    const asLeader = await asUser(db, users.paulo, () =>
      db.query(`update public.parish set neighborhood = 'Centro' where id = $1`, [ids.parish]),
    );
    assert.equal(asLeader.affectedRows, 0);
    const asCoordinator = await asUser(db, users.ana, () =>
      db.query(`update public.parish set neighborhood = 'Centro' where id = $1`, [ids.parish]),
    );
    assert.equal(asCoordinator.affectedRows, 1);
    const asAdmin = await asUser(db, users.priest, () =>
      db.query(`update public.parish set neighborhood = 'Centro' where id = $1`, [ids.parish]),
    );
    assert.equal(asAdmin.affectedRows, 1);
  });
});

describe('altar servers', () => {
  test('guardian sees the child’s data; outsiders see nothing', async () => {
    const asGuardian = await asUser(db, users.maria, () => rows(`select birth_date from public.altar_server where id = $1`, [ids.lucas]));
    assert.equal(asGuardian.length, 1);
    const asOutsider = await asUser(db, users.outsider, () => rows(`select id from public.altar_server_public`));
    assert.equal(asOutsider.length, 0);
  });

  test('another altar server sees only the colleague’s display name, not the birth date', async () => {
    const full = await asUser(db, users.davi, () => rows(`select id from public.altar_server where id = $1`, [ids.lucas]));
    assert.equal(full.length, 0);
    const publicView = await asUser(db, users.davi, () =>
      rows(`select display_name, community_abbreviation from public.altar_server_public where id = $1`, [ids.lucas]),
    );
    assert.deepEqual(publicView, [{ display_name: 'Lucas Silva', community_abbreviation: 'NSF' }]);
  });

  test('coordinator of another ministry cannot see full altar server data', async () => {
    const result = await asUser(db, users.rita, () => rows(`select id from public.altar_server where id = $1`, [ids.lucas]));
    assert.equal(result.length, 0);
  });

  test('community leader registers altar servers only in their own community, and only through the RPC', async () => {
    const register = (community, name) =>
      db.query(`select public.create_altar_server($1)`, [
        JSON.stringify({
          home_community_id: community, ministry: 'ALTAR_SERVERS', full_name: name, display_name: name,
          birth_date: '1995-05-05', role: 'SERVER',
        }),
      ]);
    await asUser(db, users.paulo, async () => {
      await register(ids.sjo, 'Pedro Nunes');
      await assert.rejects(register(ids.nsf, 'Ana Costa'), /não pode cadastrar/);
      await assert.rejects(
        db.query(insertAltarServer, [
          ids.parish, ids.sjo, 'ALTAR_SERVERS', 'Bia Costa', 'Bia Costa', '2013-05-05', 'SERVER', null,
        ]),
        /permission denied/,
      );
    });
  });

  test('display name needs first and last name and is unique (ignoring accents and case)', async () => {
    const insert = (displayName) =>
      db.query(insertAltarServer, [
        ids.parish, ids.nsf, 'ALTAR_SERVERS', 'Nome Completo', displayName, '2012-01-01', 'SERVER', null,
      ]);
    await assert.rejects(insert('Lucas'), /check constraint/);
    await assert.rejects(insert('  lúcas   SILVA '), /altar_server_display_name_idx/);
  });

  test('nobody writes altar server data directly; everything goes through the RPCs', async () => {
    const attempts = [
      `update public.altar_server set role = 'MASTER_OF_CEREMONIES'`,
      `update public.altar_server set active = false`,
      `update public.guardian set user_id = null`,
      `delete from public.guardian`,
      `insert into public.guardian (altar_server_id, name, phone) values ('${ids.lucas}', 'Outra Pessoa', '19 90000-0000')`,
      `delete from public.availability`,
      `delete from public.altar_server_community`,
      `insert into public.altar_server_skill (altar_server_id, skill_id) values ('${ids.lucas}', '${ids.thurifer}')`,
    ];
    for (const user of [users.maria, users.ana]) {
      for (const sql of attempts) {
        await assert.rejects(asUser(db, user, () => db.query(sql)), /permission denied/, sql);
      }
    }
  });

  test('skills: guardian cannot assign; coordinator can', async () => {
    const assign = (user) =>
      asUser(db, user, () => db.query(`select public.set_altar_server_skills($1, $2)`, [ids.lucas, [ids.thurifer]]));
    await assert.rejects(assign(users.maria), /define as habilidades/);
    await assign(users.ana);
  });

  test('master-of-ceremonies skills only for the Master of Ceremonies role', async () => {
    const assign = (user, server) =>
      asUser(db, user, () =>
        db.query(`select public.set_altar_server_skills($1, $2)`, [server, [ids.mainMasterOfCeremonies]]),
      );
    await assert.rejects(assign(users.ana, ids.lucas), /só para cerimoniários/);
    await assign(users.paulo, ids.davi);
  });
});

describe('rosters', () => {
  test('altar server cannot see the roster before publication; ministry team sees the draft', async () => {
    const asGuardian = await asUser(db, users.maria, () => rows(`select id from public.roster_entry`));
    assert.equal(asGuardian.length, 0);
    const asLeader = await asUser(db, users.paulo, () => rows(`select id from public.roster_entry`));
    assert.equal(asLeader.length, 1);
  });

  test('once published, the altar server sees the month roster', async () => {
    await db.query(
      `insert into public.parish_month_roster (parish_id, ministry, month, status, published_at) values ($1, 'ALTAR_SERVERS', '2027-01-01', 'PUBLISHED', now())`,
      [ids.parish],
    );
    const asGuardian = await asUser(db, users.maria, () => rows(`select id from public.roster_entry`));
    assert.equal(asGuardian.length, 1);
  });

  test('leader of another community cannot edit the main church roster', async () => {
    await assert.rejects(
      asUser(db, users.paulo, () =>
        db.query(`select public.set_roster_group($1, 'ALTAR_SERVERS', null, 'Seminaristas')`, [ids.mainChurchMass]),
      ),
      /não pode montar a escala/,
    );
  });

  test('altar server from another ministry cannot join the altar servers roster', async () => {
    const lector = await scalar(insertAltarServer, [
      ids.parish, ids.nsf, 'LECTORS', 'Clara Dias', 'Clara Dias', '1990-01-01', null, null,
    ]);
    await assert.rejects(
      db.query(`insert into public.roster_entry (roster_id, altar_server_id) values ($1, $2)`, [ids.mainChurchRoster, lector]),
      /mesma pastoral e paróquia/,
    );
  });

  test('the same altar server cannot appear twice in a roster', async () => {
    await assert.rejects(
      db.query(`insert into public.roster_entry (roster_id, altar_server_id) values ($1, $2)`, [ids.mainChurchRoster, ids.lucas]),
      /roster_entry_altar_server_idx/,
    );
  });
});

// Projetos novos do Supabase não liberam tabelas e funções para a API sozinhos: sem GRANT, tudo dá "permission denied".
describe('API privileges', () => {
  test('signed-in users have exactly the table operations that have a policy', async () => {
    const mismatches = await rows(`
      select c.relname, op.name
      from pg_class c
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) as op(name)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and exists (
          select 1 from pg_policies p
          where p.schemaname = 'public' and p.tablename = c.relname and p.cmd in (op.name, 'ALL')
        ) is distinct from (
          has_table_privilege('authenticated', c.oid, op.name)
          or (op.name = 'UPDATE' and has_any_column_privilege('authenticated', c.oid, 'UPDATE'))
        )`);
    assert.deepEqual(mismatches, []);
  });

  test('visitors have no access to tables or views', async () => {
    const exposed = await rows(`
      select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind in ('r', 'v')
        and has_table_privilege('anon', oid, 'SELECT, INSERT, UPDATE, DELETE')`);
    assert.deepEqual(exposed, []);
  });

  test('signed-in users can execute every function used by policies and views', async () => {
    const missing = await rows(`
      select p.proname from pg_proc p
      where p.pronamespace = 'public'::regnamespace
        and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
        and (
          exists (select 1 from pg_policies where concat(qual, with_check) ~ ('\\m' || p.proname || '\\('))
          or exists (select 1 from pg_views where schemaname = 'public' and definition ~ ('\\m' || p.proname || '\\('))
        )`);
    assert.deepEqual(missing, []);
  });
});
