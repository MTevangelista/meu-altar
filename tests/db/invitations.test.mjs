// Testes dos convites e do cadastro do servidor (RPCs de 20261206000400_invitations.sql).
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

async function invite(userId, email, role, ministry, parishId, communityId = null) {
  return asUser(db, userId, async () => {
    const { rows: result } = await db.query(`select * from public.create_invitation($1, $2, $3, $4, $5)`, [
      email, role, ministry, parishId, communityId,
    ]);
    return result[0];
  });
}

function minorData(overrides = {}) {
  return {
    is_self: false,
    full_name: 'Pedro Henrique Lopes',
    display_name: 'Pedro Lopes',
    birth_date: '2015-05-20',
    role: 'SERVER',
    other_community_ids: [],
    availability: [{ weekday: 0, shift: 'MORNING' }, { weekday: 3, shift: 'EVENING' }],
    guardians: [{ name: 'Carla Lopes', phone: '19 98888-0000', relationship: 'mãe', is_account_holder: true }],
    consent: true,
    ...overrides,
  };
}

before(async () => {
  db = await createDatabase();

  users.master = await createUser(db, 'master@exemplo.com', 'Master');
  await db.query(`select public.set_master('master@exemplo.com')`);
  users.ana = await createUser(db, 'ana@exemplo.com', 'Ana Souza');
  users.paulo = await createUser(db, 'paulo@exemplo.com', 'Paulo Mendes');
  users.helena = await createUser(db, 'helena@exemplo.com', 'Helena Prado');

  ids.parish = await scalar(
    `insert into public.parish (name, state, city, created_by) values ('Paróquia N. Sra. de Fátima', 'SP', 'Campinas', $1) returning id`,
    [users.ana],
  );
  ids.otherParish = await scalar(
    `insert into public.parish (name, state, city, created_by) values ('Paróquia São Bento', 'SP', 'Campinas', $1) returning id`,
    [users.master],
  );
  ids.nsf = await scalar(
    `insert into public.community (parish_id, name, abbreviation, is_main_church) values ($1, 'N. Sra. de Fátima', 'NSF', true) returning id`,
    [ids.parish],
  );
  ids.sjo = await scalar(
    `insert into public.community (parish_id, name, abbreviation) values ($1, 'São José Operário', 'SJO') returning id`,
    [ids.parish],
  );
  ids.sma = await scalar(
    `insert into public.community (parish_id, name, abbreviation) values ($1, 'São Miguel Arcanjo', 'SMA') returning id`,
    [ids.parish],
  );
  ids.otherCommunity = await scalar(
    `insert into public.community (parish_id, name, abbreviation, is_main_church) values ($1, 'São Bento', 'SBE', true) returning id`,
    [ids.otherParish],
  );

  await db.query(
    `insert into public.membership (user_id, role, ministry, parish_id, community_id, is_lead) values
       ($1, 'COORDINATOR', 'ALTAR_SERVERS', $3, null, true),
       ($2, 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $3, $4, false),
       ($5, 'PARISH_ADMIN', null, $3, null, false)`,
    [users.ana, users.paulo, ids.parish, ids.sjo, users.helena],
  );
});

describe('creating invitations', () => {
  test('the admin invites a coordinator of any ministry; only the hash of the token is stored', async () => {
    const created = await invite(users.helena, ' Bia@Exemplo.com ', 'COORDINATOR', 'LECTORS', ids.parish);
    assert.match(created.token, /^[0-9a-f]{64}$/);
    const stored = await rows(`select email, token_hash from public.invitation where id = $1`, [created.id]);
    assert.equal(stored[0].email, 'bia@exemplo.com');
    assert.notEqual(stored[0].token_hash, created.token);
    ids.biaToken = created.token;
  });

  test('community leader invites altar servers only in their own community, and no coordinators', async () => {
    await assert.rejects(
      invite(users.paulo, 'x@exemplo.com', 'ALTAR_SERVER', 'ALTAR_SERVERS', ids.parish, ids.nsf),
      /não pode convidar/,
    );
    await assert.rejects(
      invite(users.paulo, 'x@exemplo.com', 'COORDINATOR', 'ALTAR_SERVERS', ids.parish),
      /não pode convidar/,
    );
    const created = await invite(users.paulo, 'carla@exemplo.com', 'ALTAR_SERVER', 'ALTAR_SERVERS', ids.parish, ids.sjo);
    assert.ok(created.id);
    ids.carlaToken = created.token;
  });

  test('coordinator cannot invite to another ministry or use a community from another parish', async () => {
    await assert.rejects(
      invite(users.ana, 'x@exemplo.com', 'COMMUNITY_LEADER', 'LECTORS', ids.parish, ids.nsf),
      /não pode convidar/,
    );
    await assert.rejects(
      invite(users.ana, 'x@exemplo.com', 'ALTAR_SERVER', 'ALTAR_SERVERS', ids.parish, ids.otherCommunity),
      /não pertence à paróquia/,
    );
  });

  test('admins invite leaders, altar servers and other admins, but only in their own parish', async () => {
    assert.ok((await invite(users.helena, 'lider@exemplo.com', 'COMMUNITY_LEADER', 'MINISTERS', ids.parish, ids.nsf)).id);
    assert.ok((await invite(users.helena, 'leitor@exemplo.com', 'ALTAR_SERVER', 'LECTORS', ids.parish, ids.sma)).id);
    assert.ok((await invite(users.helena, 'padre@exemplo.com', 'PARISH_ADMIN', null, ids.parish)).id);
    await assert.rejects(invite(users.helena, 'x@exemplo.com', 'PARISH_ADMIN', null, ids.otherParish), /não pode convidar/);
    await assert.rejects(invite(users.helena, 'x@exemplo.com', 'COORDINATOR', 'LECTORS', ids.otherParish), /não pode convidar/);
  });

  test('coordinators do not invite admins; the Master only invites admins, as support', async () => {
    await assert.rejects(invite(users.ana, 'y@exemplo.com', 'PARISH_ADMIN', null, ids.parish), /não pode convidar/);
    await assert.rejects(invite(users.master, 'y@exemplo.com', 'COORDINATOR', 'LECTORS', ids.parish), /não pode convidar/);
    assert.ok((await invite(users.master, 'suporte@exemplo.com', 'PARISH_ADMIN', null, ids.otherParish)).id);
  });

  test('a second pending invitation for the same email and role is rejected', async () => {
    await assert.rejects(
      invite(users.paulo, 'carla@exemplo.com', 'ALTAR_SERVER', 'ALTAR_SERVERS', ids.parish, ids.sjo),
      /Reenviar/,
    );
  });

  test('invalid email and people who already have the role are rejected', async () => {
    await assert.rejects(invite(users.ana, 'sem-arroba', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', ids.parish, ids.nsf), /e-mail válido/);
    await assert.rejects(
      invite(users.ana, 'paulo@exemplo.com', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', ids.parish, ids.sjo),
      /já tem esse papel/,
    );
  });

  test('users cannot insert invitations directly, bypassing the RPC', async () => {
    await assert.rejects(
      asUser(db, users.ana, () =>
        db.query(
          `insert into public.invitation (email, role, ministry, parish_id, community_id, invited_by, token_hash)
           values ('y@exemplo.com', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $1, $2, $3, 'abc')`,
          [ids.parish, ids.nsf, users.ana],
        ),
      ),
    );
  });
});

describe('opening and accepting', () => {
  test('anonymous visitors read the invitation by token; a wrong token returns nothing', async () => {
    await db.exec(`set role anon`);
    try {
      const found = (await db.query(`select * from public.get_invitation($1)`, [ids.carlaToken])).rows;
      assert.equal(found.length, 1);
      assert.equal(found[0].state, 'PENDING');
      assert.equal(found[0].inviter_name, 'Paulo Mendes');
      assert.equal(found[0].community_abbreviation, 'SJO');
      assert.deepEqual([found[0].parish_city, found[0].parish_state], ['Campinas', 'SP']);
      assert.equal(found[0].has_account, false);
      assert.deepEqual(found[0].communities.map((c) => c.abbreviation), ['NSF', 'SJO', 'SMA']);
      assert.equal((await db.query(`select * from public.get_invitation('nada')`)).rows.length, 0);
    } finally {
      await db.exec(`reset role`);
    }
  });

  test('anonymous visitors cannot accept or create invitations', async () => {
    await db.exec(`set role anon`);
    try {
      await assert.rejects(db.query(`select public.accept_invitation($1)`, [ids.biaToken]), /permission denied/);
      await assert.rejects(
        db.query(`select * from public.create_invitation('z@exemplo.com', 'COORDINATOR', 'LECTORS', $1)`, [ids.parish]),
        /permission denied/,
      );
    } finally {
      await db.exec(`reset role`);
    }
  });

  test('the first coordinator of a ministry becomes lead; the next one does not', async () => {
    users.bia = await createUser(db, 'bia@exemplo.com', 'Bia Lima');
    const first = await asUser(db, users.bia, () => scalar(`select public.accept_invitation($1)`, [ids.biaToken]));
    const created = await invite(users.bia, 'caio@exemplo.com', 'COORDINATOR', 'LECTORS', ids.parish);
    users.caio = await createUser(db, 'caio@exemplo.com', 'Caio Reis');
    const second = await asUser(db, users.caio, () => scalar(`select public.accept_invitation($1)`, [created.token]));
    const leads = await rows(`select id, is_lead, created_by from public.membership where id in ($1, $2)`, [first, second]);
    assert.deepEqual(leads.find((row) => row.id === first), { id: first, is_lead: true, created_by: users.helena });
    assert.deepEqual(leads.find((row) => row.id === second), { id: second, is_lead: false, created_by: users.bia });
  });

  test('an invitation is used only once', async () => {
    await assert.rejects(
      asUser(db, users.bia, () => db.query(`select public.accept_invitation($1)`, [ids.biaToken])),
      /já foi usado/,
    );
  });

  test('leader invitation creates the membership; the account must have the invited email', async () => {
    const created = await invite(users.ana, 'gabriel@exemplo.com', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', ids.parish, ids.sma);
    users.gabriel = await createUser(db, 'gabriel@exemplo.com', 'Gabriel Nunes');
    await assert.rejects(
      asUser(db, users.paulo, () => db.query(`select public.accept_invitation($1)`, [created.token])),
      /é para gabriel@exemplo.com/,
    );
    const membershipId = await asUser(db, users.gabriel, () => scalar(`select public.accept_invitation($1)`, [created.token]));
    const membership = await rows(`select role, ministry, community_id, created_by from public.membership where id = $1`, [membershipId]);
    assert.deepEqual(membership, [
      { role: 'COMMUNITY_LEADER', ministry: 'ALTAR_SERVERS', community_id: ids.sma, created_by: users.ana },
    ]);
  });

  test('an existing account only gains a new membership (RF-08)', async () => {
    const created = await invite(users.ana, 'paulo@exemplo.com', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', ids.parish, ids.nsf);
    const found = await rows(`select has_account from public.get_invitation($1)`, [created.token]);
    assert.equal(found[0].has_account, true);
    await asUser(db, users.paulo, () => db.query(`select public.accept_invitation($1)`, [created.token]));
    const count = await scalar(
      `select count(*)::int from public.membership where user_id = $1 and status = 'ACTIVE'`,
      [users.paulo],
    );
    assert.equal(count, 2);
  });

  test('expired invitation: cannot be accepted, and resending issues a new link', async () => {
    const created = await invite(users.ana, 'lia@exemplo.com', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', ids.parish, ids.nsf);
    await db.query(`update public.invitation set expires_at = now() - interval '1 day' where id = $1`, [created.id]);
    assert.equal((await rows(`select state from public.get_invitation($1)`, [created.token]))[0].state, 'EXPIRED');

    const newToken = await asUser(db, users.ana, () => scalar(`select public.renew_invitation($1)`, [created.id]));
    assert.notEqual(newToken, created.token);
    assert.equal((await rows(`select * from public.get_invitation($1)`, [created.token])).length, 0);
    assert.equal((await rows(`select state from public.get_invitation($1)`, [newToken]))[0].state, 'PENDING');
  });

  test('canceled invitation cannot be accepted; only who can manage it cancels', async () => {
    const created = await invite(users.ana, 'rui@exemplo.com', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', ids.parish, ids.nsf);
    await assert.rejects(
      asUser(db, users.paulo, () => db.query(`select public.cancel_invitation($1)`, [created.id])),
      /não encontrado/,
    );
    await asUser(db, users.ana, () => db.query(`select public.cancel_invitation($1)`, [created.id]));
    assert.equal((await rows(`select state from public.get_invitation($1)`, [created.token]))[0].state, 'CANCELED');
    users.rui = await createUser(db, 'rui@exemplo.com', 'Rui');
    await assert.rejects(
      asUser(db, users.rui, () => db.query(`select public.accept_invitation($1)`, [created.token])),
      /cancelado/,
    );
  });

  test('who left the team cannot resend the invitations they sent', async () => {
    const created = await invite(users.caio, 'nina@exemplo.com', 'COORDINATOR', 'LECTORS', ids.parish);
    await db.query(`update public.membership set status = 'ENDED', ended_at = now() where user_id = $1`, [users.caio]);
    await assert.rejects(
      asUser(db, users.caio, () => db.query(`select public.renew_invitation($1)`, [created.id])),
      /não encontrado/,
    );
    ids.ninaInvitation = created.id;
    ids.ninaToken = created.token;
  });

  test('"Fui convidado": the invited person finds and opens the invitation without the link', async () => {
    users.nina = await createUser(db, 'Nina@exemplo.com', 'Nina Alves');
    const mine = await asUser(db, users.nina, () => rows(`select * from public.my_pending_invitations()`));
    assert.deepEqual(
      mine.map((row) => [row.id, row.role, row.ministry, row.parish_city, row.parish_state]),
      [[ids.ninaInvitation, 'COORDINATOR', 'LECTORS', 'Campinas', 'SP']],
    );
    assert.equal((await asUser(db, users.paulo, () => rows(`select * from public.my_pending_invitations()`))).length, 0);
    await assert.rejects(
      asUser(db, users.paulo, () => db.query(`select public.open_my_invitation($1)`, [ids.ninaInvitation])),
      /não encontrado/,
    );

    const token = await asUser(db, users.nina, () => scalar(`select public.open_my_invitation($1)`, [ids.ninaInvitation]));
    assert.equal((await rows(`select * from public.get_invitation($1)`, [ids.ninaToken])).length, 0);
    assert.ok(await asUser(db, users.nina, () => scalar(`select public.accept_invitation($1)`, [token])));
    assert.equal((await asUser(db, users.nina, () => rows(`select * from public.my_pending_invitations()`))).length, 0);
    await assert.rejects(
      asUser(db, users.nina, () => db.query(`select public.open_my_invitation($1)`, [ids.ninaInvitation])),
      /não encontrado ou expirado/,
    );
  });

  test('expired and canceled invitations do not show up in "Fui convidado"', async () => {
    users.olga = await createUser(db, 'olga@exemplo.com', 'Olga Dias');
    const expired = await invite(users.ana, 'olga@exemplo.com', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', ids.parish, ids.nsf);
    const canceled = await invite(users.ana, 'olga@exemplo.com', 'COMMUNITY_LEADER', 'ALTAR_SERVERS', ids.parish, ids.sma);
    await db.query(`update public.invitation set expires_at = now() - interval '1 day' where id = $1`, [expired.id]);
    await asUser(db, users.ana, () => db.query(`select public.cancel_invitation($1)`, [canceled.id]));
    assert.equal((await asUser(db, users.olga, () => rows(`select * from public.my_pending_invitations()`))).length, 0);
    for (const { id } of [expired, canceled]) {
      await assert.rejects(
        asUser(db, users.olga, () => db.query(`select public.open_my_invitation($1)`, [id])),
        /não encontrado ou expirado/,
      );
    }
  });

  test('altar server invitations go through the registration, not the plain accept', async () => {
    users.carla = await createUser(db, 'carla@exemplo.com', '');
    await assert.rejects(
      asUser(db, users.carla, () => db.query(`select public.accept_invitation($1)`, [ids.carlaToken])),
      /cadastro do servidor/,
    );
  });

  test('actions are recorded in the audit log', async () => {
    const actions = (await rows(`select distinct action from public.audit_log order by action`)).map((r) => r.action);
    for (const action of ['INVITATION_ACCEPTED', 'INVITATION_CANCELED', 'INVITATION_CREATED', 'INVITATION_RENEWED']) {
      assert.ok(actions.includes(action), action);
    }
  });
});

describe('altar server registration', () => {
  const register = (userId, token, data) =>
    asUser(db, userId, () => scalar(`select public.register_altar_server($1, $2)`, [token, JSON.stringify(data)]));

  test('a minor cannot register with their own account, nor without consent or guardian', async () => {
    await assert.rejects(
      register(users.carla, ids.carlaToken, minorData({ is_self: true, guardians: [] })),
      /cadastrado pelo responsável/,
    );
    await assert.rejects(register(users.carla, ids.carlaToken, minorData({ consent: false })), /autorizar/);
    await assert.rejects(register(users.carla, ids.carlaToken, minorData({ guardians: [] })), /seus dados como responsável/);
    await assert.rejects(register(users.carla, ids.carlaToken, minorData({ role: null })), /cargo/);
  });

  test('guardian registers a minor: server, guardian with login, communities and availability', async () => {
    const serverId = await register(
      users.carla,
      ids.carlaToken,
      minorData({ other_community_ids: [ids.nsf, ids.sjo, ids.otherCommunity, ids.nsf] }),
    );
    const server = await rows(
      `select home_community_id, display_name, role, user_id, created_by, skills_set_at from public.altar_server where id = $1`,
      [serverId],
    );
    assert.deepEqual(server, [
      { home_community_id: ids.sjo, display_name: 'Pedro Lopes', role: 'SERVER', user_id: null, created_by: users.carla, skills_set_at: null },
    ]);
    const guardians = await rows(`select name, user_id, consent_at is not null as consented from public.guardian where altar_server_id = $1`, [serverId]);
    assert.deepEqual(guardians, [{ name: 'Carla Lopes', user_id: users.carla, consented: true }]);
    // Só NSF: SJO é a origem e SBE é de outra paróquia.
    const communities = await rows(`select community_id from public.altar_server_community where altar_server_id = $1`, [serverId]);
    assert.deepEqual(communities, [{ community_id: ids.nsf }]);
    assert.equal(await scalar(`select count(*)::int from public.availability where altar_server_id = $1`, [serverId]), 2);
    // O perfil sem nome ganha o nome do responsável; o convite fica aceito.
    assert.equal(await scalar(`select name from public.profile where id = $1`, [users.carla]), 'Carla Lopes');
    assert.equal(await scalar(`select status from public.invitation where token_hash = public.hash_invitation_token($1)`, [ids.carlaToken]), 'ACCEPTED');
    // A responsável já enxerga o dependente pelas políticas RLS.
    const visible = await asUser(db, users.carla, () => rows(`select id from public.altar_server`));
    assert.deepEqual(visible, [{ id: serverId }]);
    ids.pedro = serverId;
  });

  test('display name conflicts are detected while typing and block the registration', async () => {
    const created = await invite(users.ana, 'carla@exemplo.com', 'ALTAR_SERVER', 'ALTAR_SERVERS', ids.parish, ids.nsf);
    const conflict = await asUser(db, users.carla, () =>
      scalar(`select public.find_display_name_conflict($1, $2)`, [created.token, '  pédro   LOPES ']),
    );
    assert.equal(conflict, 'Pedro Lopes (SJO)');
    const free = await asUser(db, users.carla, () =>
      scalar(`select public.find_display_name_conflict($1, $2)`, [created.token, 'Ana Lopes']),
    );
    assert.equal(free, null);
    // Outra pessoa logada não consulta pelo token alheio.
    const other = await asUser(db, users.paulo, () =>
      scalar(`select public.find_display_name_conflict($1, $2)`, [created.token, 'Pedro Lopes']),
    );
    assert.equal(other, null);

    await assert.rejects(
      register(users.carla, created.token, minorData({ full_name: 'Pedro Lopes Neto' })),
      /Já existe um servidor com esse nome/,
    );
    // Segundo filho com outro nome: a mesma conta passa a cuidar dos dois (RF-61).
    await register(users.carla, created.token, minorData({ full_name: 'Ana Clara Lopes', display_name: 'Ana Lopes', birth_date: '2017-02-01' }));
    const dependents = await asUser(db, users.carla, () => rows(`select display_name from public.altar_server order by display_name`));
    assert.deepEqual(dependents.map((d) => d.display_name), ['Ana Lopes', 'Pedro Lopes']);
  });

  test('an adult registers themselves, with an optional emergency contact', async () => {
    const created = await invite(users.paulo, 'joao@exemplo.com', 'ALTAR_SERVER', 'ALTAR_SERVERS', ids.parish, ids.sjo);
    users.joao = await createUser(db, 'joao@exemplo.com', 'João Batista');
    const serverId = await register(users.joao, created.token, {
      is_self: true,
      full_name: 'João Batista Ramos',
      display_name: 'João Ramos',
      birth_date: '1999-08-15',
      phone: '19 97777-0000',
      role: 'MASTER_OF_CEREMONIES',
      guardians: [],
    });
    const server = await rows(`select user_id, role, phone from public.altar_server where id = $1`, [serverId]);
    assert.deepEqual(server, [{ user_id: users.joao, role: 'MASTER_OF_CEREMONIES', phone: '19 97777-0000' }]);
    assert.equal(await scalar(`select count(*)::int from public.guardian where altar_server_id = $1`, [serverId]), 0);
  });

  test('the community leader sees the new server waiting for skills', async () => {
    const waiting = await asUser(db, users.paulo, () =>
      rows(`select display_name from public.altar_server where skills_set_at is null and home_community_id = $1 order by display_name`, [ids.sjo]),
    );
    assert.deepEqual(waiting.map((w) => w.display_name), ['João Ramos', 'Pedro Lopes']);
  });
});
