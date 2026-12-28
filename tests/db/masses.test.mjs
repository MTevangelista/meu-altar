// Testes das missas avulsas e recorrentes (20261228000200_masses.sql).
// Rodar com: npm run db:test
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { asUser, createDatabase, createUser } from './pglite.mjs';

let db;
const users = {};
const ids = {};
let today;
let horizon;

async function scalar(sql, params = []) {
  const { rows } = await db.query(sql, params);
  return rows[0] ? Object.values(rows[0])[0] : undefined;
}

async function rows(sql, params = []) {
  return (await db.query(sql, params)).rows;
}

const as = (user, sql, params = []) => asUser(db, user, () => rows(sql, params));
const call = async (user, sql, params) => (await as(user, sql, params))[0];

// Datas "AAAA-MM-DD" sempre relativas a hoje, porque o banco não aceita cadastro no passado.
const addDays = (date, days) => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();
// Primeira data com o dia da semana pedido, a partir de "from".
const next = (weekday, from = addDays(today, 7)) => addDays(from, (weekday - weekdayOf(from) + 7) % 7);

const saveMass = async (user, data, { id = null, allow = false } = {}) =>
  (
    await call(user, `select public.save_mass($1, $2, $3) as id`, [
      id,
      JSON.stringify({ community_id: ids.nsf, mass_type: 'SUNDAY', ...data }),
      allow,
    ])
  ).id;
const saveRecurrence = async (user, data, { id = null, allow = false } = {}) =>
  (
    await call(user, `select public.save_mass_recurrence($1, $2, $3) as id`, [
      id,
      JSON.stringify({ community_id: ids.nsf, mass_type: 'WEEKDAY', starts_on: today, ...data }),
      allow,
    ])
  ).id;
const setCanceled = (user, mass, canceled) => as(user, `select public.set_mass_canceled($1, $2)`, [mass, canceled]);
const deleteMass = (user, mass) => as(user, `select public.delete_mass($1)`, [mass]);
const endRecurrence = (user, recurrence, date) =>
  as(user, `select public.end_mass_recurrence($1, $2)`, [recurrence, date]);
const extend = (user, parish = ids.parish) => as(user, `select public.extend_mass_recurrences($1)`, [parish]);
const pending = async (user, parish = ids.parish) =>
  (await call(user, `select public.mass_horizon_pending($1) as pending`, [parish])).pending;

const local = `to_char(starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI')`;
const massRow = async (id) =>
  (
    await rows(
      `select *, ${local} as local, recurrence_date::text as original from public.mass where id = $1`,
      [id],
    )
  )[0];
const occurrences = (recurrence) =>
  rows(
    `select id, ${local} as local, recurrence_date::text as original, title, canceled, edited
     from public.mass where recurrence_id = $1 order by recurrence_date`,
    [recurrence],
  );
const addRoster = (mass) => db.query(`insert into public.roster (mass_id, ministry) values ($1, 'LECTORS')`, [mass]);
// Volta o relógio da geração: apaga o que estiver depois de "date", como se o limite ainda não tivesse chegado lá.
const rewindHorizon = async (recurrence, date) => {
  await db.query(`delete from public.mass where recurrence_id = $1 and recurrence_date > $2 and not edited and not canceled`, [
    recurrence,
    date,
  ]);
  await db.query(`update public.mass_recurrence set generated_until = $2 where id = $1`, [recurrence, date]);
};

before(async () => {
  db = await createDatabase();
  today = await scalar(`select (now() at time zone 'America/Sao_Paulo')::date::text`);
  horizon = await scalar(`select public.mass_horizon()::text`);

  for (const [key, name] of [
    ['helena', 'Helena Prado'], // Admin
    ['ana', 'Ana Souza'], // coordenação dos Coroinhas
    ['rita', 'Rita Leitora'], // coordenação dos Leitores
    ['paulo', 'Paulo Mendes'], // liderança da SJO
    ['davi', 'Davi Rocha'], // servidor adulto
    ['maria', 'Maria Silva'], // responsável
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
       ($1, 'PARISH_ADMIN', null, $5, null),
       ($2, 'COORDINATOR', 'ALTAR_SERVERS', $5, null),
       ($3, 'COORDINATOR', 'LECTORS', $5, null),
       ($4, 'COMMUNITY_LEADER', 'ALTAR_SERVERS', $5, $6),
       ($7, 'PARISH_ADMIN', null, $8, null)`,
    [users.helena, users.ana, users.rita, users.paulo, ids.parish, ids.sjo, users.bento, ids.otherParish],
  );

  const server = await scalar(
    `insert into public.altar_server (parish_id, home_community_id, ministry, full_name, display_name, birth_date, role, user_id)
     values ($1, $2, 'ALTAR_SERVERS', 'Davi Rocha', 'Davi Rocha', '2000-01-01', 'SERVER', $3) returning id`,
    [ids.parish, ids.sjo, users.davi],
  );
  await db.query(`insert into public.guardian (altar_server_id, name, phone, user_id) values ($1, 'Maria Silva', '19 99999-0000', $2)`, [
    server,
    users.maria,
  ]);
});

describe('who can manage masses', () => {
  test('admin and any coordinator register masses in any community; the leader only in their own', async () => {
    const date = next(0);
    await saveMass(users.helena, { date, time: '07:00' });
    await saveMass(users.ana, { date, time: '09:00' });
    await saveMass(users.rita, { community_id: ids.sjo, date, time: '09:00' });
    ids.leaderMass = await saveMass(users.paulo, { community_id: ids.sjo, date, time: '11:00' });
    ids.mainMass = await saveMass(users.helena, { date, time: '18:00', title: '2º Domingo' });

    await assert.rejects(saveMass(users.paulo, { date, time: '12:00' }), /não pode cadastrar missas nessa comunidade/);
    await assert.rejects(saveRecurrence(users.paulo, { weekday: 2, time: '19:00' }), /não pode cadastrar missas/);
    // Nem mexer na missa de outra comunidade, nem trazê-la para a sua.
    await assert.rejects(
      saveMass(users.paulo, { community_id: ids.sjo, date, time: '18:00' }, { id: ids.mainMass }),
      /que você não gerencia/,
    );
    await assert.rejects(
      saveMass(users.paulo, { date, time: '11:00' }, { id: ids.leaderMass }),
      /não pode cadastrar missas nessa comunidade/,
    );
    await assert.rejects(setCanceled(users.paulo, ids.mainMass, true), /que você não gerencia/);
    await assert.rejects(deleteMass(users.paulo, ids.mainMass), /que você não gerencia/);
  });

  test('another parish, altar servers, guardians and accounts without a role are refused', async () => {
    const recurrence = await saveRecurrence(users.helena, { weekday: 1, time: '06:00' });
    const date = next(0);
    for (const user of [users.bento, users.davi, users.maria, users.fora]) {
      await assert.rejects(saveMass(user, { date, time: '13:00' }), /não pode cadastrar missas/);
      await assert.rejects(saveMass(user, { date, time: '18:00' }, { id: ids.mainMass }), /que você não gerencia/);
      await assert.rejects(setCanceled(user, ids.mainMass, true), /que você não gerencia/);
      await assert.rejects(deleteMass(user, ids.mainMass), /que você não gerencia/);
      await assert.rejects(saveRecurrence(user, { weekday: 1, time: '05:00' }), /não pode cadastrar missas/);
      await assert.rejects(saveRecurrence(user, { weekday: 1, time: '06:00' }, { id: recurrence }), /que você não gerencia/);
      await assert.rejects(endRecurrence(user, recurrence, today), /que você não gerencia/);
      await assert.rejects(extend(user), /Só a equipe da paróquia/);
      assert.equal(await pending(user), false);
      assert.deepEqual(await as(user, `select id from public.list_masses($1)`, [ids.parish]), []);
    }
    // Uma missa não passa para outra paróquia.
    await assert.rejects(
      saveMass(users.bento, { community_id: ids.sbe, date, time: '18:00' }, { id: ids.mainMass }),
      /que você não gerencia/,
    );
    await endRecurrence(users.helena, recurrence, addDays(today, -1));
  });

  test('visitors cannot call anything', async () => {
    const calls = [
      `select public.save_mass(null, '{}')`,
      `select public.set_mass_canceled('${ids.mainMass}', true)`,
      `select public.delete_mass('${ids.mainMass}')`,
      `select public.save_mass_recurrence(null, '{}')`,
      `select public.end_mass_recurrence('${ids.mainMass}', null)`,
      `select public.extend_mass_recurrences('${ids.parish}')`,
      `select public.mass_horizon_pending('${ids.parish}')`,
      `select * from public.list_masses()`,
      `select * from public.mass`,
    ];
    await db.exec(`set role anon`);
    try {
      for (const sql of calls) await assert.rejects(db.query(sql), /permission denied/, sql);
    } finally {
      await db.exec(`reset role`);
    }
  });

  test('the whole team sees the whole parish', async () => {
    for (const user of [users.helena, users.ana, users.rita, users.paulo]) {
      const list = await as(user, `select id from public.list_masses(p_mass_id => $1)`, [ids.mainMass]);
      assert.equal(list.length, 1);
    }
    const other = await as(users.bento, `select id from public.list_masses()`);
    assert.deepEqual(other, []);
  });

  test('nobody writes masses directly, and the internal functions are closed', async () => {
    const attempts = [
      `insert into public.mass (community_id, starts_at) values ('${ids.nsf}', now())`,
      `update public.mass set canceled = true`,
      `delete from public.mass`,
      `insert into public.mass_recurrence (community_id, weekday, start_time) values ('${ids.nsf}', 1, '10:00')`,
      `update public.mass_recurrence set ends_on = current_date`,
      `delete from public.mass_recurrence`,
      `select public.generate_recurrence_masses('${ids.nsf}')`,
      `select public.apply_mass_recurrence('${ids.nsf}')`,
      `select public.mass_has_roster('${ids.mainMass}')`,
    ];
    for (const user of [users.helena, users.paulo]) {
      for (const sql of attempts) {
        await assert.rejects(asUser(db, user, () => db.query(sql)), /permission denied/, sql);
      }
    }
  });
});

describe('single mass', () => {
  test('a repeated mass is refused with a hint, and saved when confirmed', async () => {
    const date = next(3);
    const data = { date, time: '19:30', title: 'Missa da Graça' };
    const first = await saveMass(users.helena, data);
    await assert.rejects(saveMass(users.ana, data), (error) => {
      assert.match(error.message, /Já existe missa na comunidade N\. Sra\. de Fátima em .* às 19:30 \(Missa da Graça\)\./);
      assert.equal(error.hint, 'DUPLICATE_MASS');
      assert.equal(error.code, 'P0001');
      return true;
    });
    const second = await saveMass(users.ana, data, { allow: true });
    assert.notEqual(first, second);
    // Corrigir sem mudar o horário não avisa de novo.
    await saveMass(users.ana, { ...data, notes: 'Com procissão' }, { id: second });
    // Outra comunidade no mesmo horário não é repetição; missa cancelada também não conta.
    await saveMass(users.ana, { ...data, community_id: ids.sma });
    await setCanceled(users.helena, first, true);
    await setCanceled(users.helena, second, true);
    const third = await saveMass(users.ana, data);
    // Mover uma missa para cima de outra também avisa.
    const other = await saveMass(users.ana, { date, time: '20:30' });
    await assert.rejects(saveMass(users.ana, data, { id: other }), /Já existe missa/);
    assert.ok(third);
  });

  test('new dates must be from today on, and old masses can still be corrected', async () => {
    await assert.rejects(saveMass(users.helena, { date: addDays(today, -1), time: '10:00' }), /já passou/);
    await assert.rejects(saveMass(users.helena, { date: addDays(today, 800), time: '10:00' }), /próximos dois anos/);
    await assert.rejects(saveMass(users.helena, { date: '', time: '10:00' }), /Informe a data e o horário/);
    const mass = await scalar(
      `insert into public.mass (community_id, starts_at, title) values ($1, ($2::date + time '10:00') at time zone 'America/Sao_Paulo', 'Antiga') returning id`,
      [ids.nsf, addDays(today, -10)],
    );
    await saveMass(users.helena, { date: addDays(today, -10), time: '10:00', title: 'Antiga corrigida' }, { id: mass });
    assert.equal((await massRow(mass)).title, 'Antiga corrigida');
    await assert.rejects(saveMass(users.helena, { date: addDays(today, -9), time: '10:00' }, { id: mass }), /já passou/);
  });

  test('cancel, restore and delete', async () => {
    const mass = await saveMass(users.helena, { date: next(4), time: '15:00' });
    await setCanceled(users.helena, mass, true);
    assert.equal((await massRow(mass)).canceled, true);
    await setCanceled(users.helena, mass, false);
    assert.equal((await massRow(mass)).canceled, false);
    await deleteMass(users.helena, mass);
    assert.equal(await massRow(mass), undefined);
  });

  test('a mass with a roster is never deleted, even a ministry roster the person cannot see', async () => {
    const mass = await saveMass(users.paulo, { community_id: ids.sjo, date: next(4), time: '16:00' });
    await addRoster(mass);
    const [listed] = await as(users.paulo, `select has_roster from public.list_masses(p_mass_id => $1)`, [mass]);
    assert.equal(listed.has_roster, true);
    await assert.rejects(deleteMass(users.paulo, mass), /tem escala e não pode ser excluída/);
    await setCanceled(users.paulo, mass, true);
    assert.equal((await massRow(mass)).canceled, true);
  });

  test('the month follows the Brazilian time zone', async () => {
    // Último dia de um mês futuro, à noite: em UTC já é o mês seguinte.
    const firstOfNext = await scalar(
      `select (date_trunc('month', $1::date) + interval '3 months')::date::text`,
      [today],
    );
    const lastDay = addDays(firstOfNext, -1);
    const mass = await saveMass(users.helena, { date: lastDay, time: '22:00' });
    const listed = async (month) =>
      (await as(users.helena, `select id, local_date, local_time from public.list_masses($1, $2)`, [ids.parish, month])).find(
        (row) => row.id === mass,
      );
    const monthStart = `${lastDay.slice(0, 7)}-01`;
    assert.deepEqual(await listed(monthStart), { id: mass, local_date: lastDay, local_time: '22:00' });
    assert.equal(await listed(firstOfNext), undefined);
  });

  test('the audit log keeps no title or notes', async () => {
    await saveMass(users.helena, { date: next(5), time: '14:00', title: '7º dia de Fulano', notes: 'Família de Beltrano' });
    const leaked = await rows(`select id from public.audit_log where data::text ~* 'fulano|beltrano'`);
    assert.deepEqual(leaked, []);
  });
});

describe('recurring masses', () => {
  test('generates every week up to the horizon, only once', async () => {
    const first = next(2, today);
    ids.tuesdaysStart = first;
    ids.tuesdays = await saveRecurrence(users.helena, { weekday: 2, time: '19:00', title: 'Missa da Graça', starts_on: first });
    const generated = await occurrences(ids.tuesdays);
    // Hoje só entra se o horário ainda não passou.
    assert.ok(generated[0].original === first || first === today);
    assert.ok(generated.length >= 52);
    assert.ok(generated.every((mass) => weekdayOf(mass.original) === 2 && mass.local === `${mass.original} 19:00`));
    assert.ok(generated.at(-1).original <= horizon && addDays(generated.at(-1).original, 7) > horizon);
    assert.equal(new Set(generated.map((mass) => mass.original)).size, generated.length);

    assert.equal(await pending(users.paulo), false);
    await extend(users.paulo);
    await extend(users.helena);
    assert.deepEqual(await occurrences(ids.tuesdays), generated);
  });

  test('completes the dates as the horizon moves forward', async () => {
    const before = await occurrences(ids.tuesdays);
    await rewindHorizon(ids.tuesdays, before[20].original);
    assert.equal((await occurrences(ids.tuesdays)).length, 21);
    assert.equal(await pending(users.paulo), true);
    // Outra paróquia não completa nem vê.
    assert.equal(await pending(users.bento), false);
    await extend(users.paulo);
    assert.deepEqual(
      (await occurrences(ids.tuesdays)).map((mass) => mass.local),
      before.map((mass) => mass.local),
    );
    assert.equal(await pending(users.paulo), false);
  });

  test('a date whose time or day was changed, or canceled, is not generated again', async () => {
    const [, second, third, fourth] = await occurrences(ids.tuesdays);
    await saveMass(users.helena, { date: second.original, time: '20:00', title: 'Missa da Graça' }, { id: second.id });
    await saveMass(users.helena, { date: addDays(third.original, 1), time: '19:00', title: 'Missa da Graça' }, { id: third.id });
    await setCanceled(users.helena, fourth.id, true);
    const before = await occurrences(ids.tuesdays);

    await db.query(`update public.mass_recurrence set generated_until = null where id = $1`, [ids.tuesdays]);
    await extend(users.helena);
    assert.deepEqual(await occurrences(ids.tuesdays), before);
    await assert.rejects(deleteMass(users.helena, fourth.id), /não é excluída/);
  });

  test('saving a date without changing anything keeps it with the series', async () => {
    const mass = (await occurrences(ids.tuesdays))[10];
    await saveMass(users.helena, { date: mass.original, time: '19:00', title: 'Missa da Graça', mass_type: 'WEEKDAY' }, { id: mass.id });
    assert.equal((await massRow(mass.id)).edited, false);
  });

  test('editing the series changes only untouched future dates without roster', async () => {
    const all = await occurrences(ids.tuesdays);
    const [, changed, moved, canceled, rostered, plain] = all;
    await addRoster(rostered.id);
    const pastDate = addDays(all[0].original, -14);
    const past = await scalar(
      `insert into public.mass (community_id, recurrence_id, recurrence_date, starts_at, title)
       values ($1, $2, $3, ($3::date + time '19:00') at time zone 'America/Sao_Paulo', 'Missa da Graça') returning id`,
      [ids.nsf, ids.tuesdays, pastDate],
    );
    const kept = [past, changed.id, moved.id, canceled.id, rostered.id];
    const before = await Promise.all(kept.map(massRow));

    await saveRecurrence(
      users.helena,
      { weekday: 2, time: '18:30', title: 'Missa da Misericórdia', starts_on: all[0].original },
      { id: ids.tuesdays },
    );
    assert.deepEqual(await Promise.all(kept.map(massRow)), before);
    const updated = await massRow(plain.id);
    assert.equal(updated.local, `${plain.original} 18:30`);
    assert.equal(updated.title, 'Missa da Misericórdia');
  });

  test('a restored date catches up with the series', async () => {
    const canceled = (await occurrences(ids.tuesdays)).find((mass) => mass.canceled);
    assert.equal(canceled.local, `${canceled.original} 19:00`);
    await setCanceled(users.helena, canceled.id, false);
    const restored = await massRow(canceled.id);
    assert.equal(restored.local, `${canceled.original} 18:30`);
    assert.equal(restored.title, 'Missa da Misericórdia');
    assert.equal(restored.edited, false);
  });

  test('changing the weekday swaps the untouched dates and keeps the others', async () => {
    const before = await occurrences(ids.tuesdays);
    const canceled = before[8];
    await setCanceled(users.helena, canceled.id, true);
    const rostered = new Set(
      (await rows(`select mass_id from public.roster`)).map((row) => row.mass_id),
    );
    const kept = before.filter(
      (mass) => mass.original > today && (mass.edited || mass.id === canceled.id || rostered.has(mass.id)),
    );
    assert.equal(kept.length, 4);
    await saveRecurrence(
      users.helena,
      { weekday: 3, time: '18:30', title: 'Missa da Misericórdia', starts_on: ids.tuesdaysStart },
      { id: ids.tuesdays },
    );
    const after = await occurrences(ids.tuesdays);
    const tuesdays = after.filter((mass) => weekdayOf(mass.original) === 2 && mass.original > today);
    assert.deepEqual(
      tuesdays.map((mass) => mass.id),
      kept.map((mass) => mass.id),
    );
    assert.ok(after.filter((mass) => weekdayOf(mass.original) === 3).length >= 50);
    // Restaurada depois da mudança de dia, a terça fica como estava.
    await setCanceled(users.helena, canceled.id, false);
    const restored = await massRow(canceled.id);
    assert.equal(restored.original, canceled.original);
    assert.equal(restored.edited, true);
  });

  test('ending removes only untouched future dates without roster', async () => {
    const recurrence = await saveRecurrence(users.paulo, { community_id: ids.sjo, weekday: 4, time: '19:00' });
    const all = await occurrences(recurrence);
    const [, lastKept, plain, changed, canceled, rostered] = all;
    await saveMass(users.paulo, { community_id: ids.sjo, date: changed.original, time: '20:00' }, { id: changed.id });
    await setCanceled(users.paulo, canceled.id, true);
    await addRoster(rostered.id);
    const pastDate = addDays(all[0].original, -14);
    const past = await scalar(
      `insert into public.mass (community_id, recurrence_id, recurrence_date, starts_at)
       values ($1, $2, $3, ($3::date + time '19:00') at time zone 'America/Sao_Paulo') returning id`,
      [ids.sjo, recurrence, pastDate],
    );
    const pastRow = await massRow(past);

    await assert.rejects(endRecurrence(users.paulo, recurrence, addDays(today, -2)), /não pode estar no passado/);
    await endRecurrence(users.paulo, recurrence, lastKept.original);
    const after = await occurrences(recurrence);
    assert.deepEqual(
      after.map((mass) => mass.id),
      [past, all[0].id, lastKept.id, changed.id, canceled.id, rostered.id],
    );
    assert.deepEqual(await massRow(past), pastRow);
    assert.equal(await massRow(plain.id), undefined);
    await assert.rejects(endRecurrence(users.paulo, recurrence, horizon), /adiar o fim/);

    // Sem data passada gravada, não sobra nada a completar; adiar o fim pela edição traz as datas de volta.
    await db.query(`update public.mass_recurrence set generated_until = null where id = $1`, [recurrence]);
    await extend(users.paulo);
    assert.equal((await occurrences(recurrence)).length, 6);
    await saveRecurrence(users.paulo, { community_id: ids.sjo, weekday: 4, time: '19:00' }, { id: recurrence });
    assert.ok((await occurrences(recurrence)).length >= 52);
    assert.equal((await massRow(changed.id)).local, `${changed.original} 20:00`);
    assert.equal((await massRow(canceled.id)).canceled, true);
  });

  test('start and end limit the dates', async () => {
    const startsOn = next(5, addDays(today, 30));
    const endsOn = addDays(startsOn, 28);
    const recurrence = await saveRecurrence(users.ana, { weekday: 5, time: '12:00', starts_on: startsOn, ends_on: endsOn });
    assert.deepEqual(
      (await occurrences(recurrence)).map((mass) => mass.original),
      [0, 7, 14, 21, 28].map((days) => addDays(startsOn, days)),
    );
    await extend(users.ana);
    assert.equal((await occurrences(recurrence)).length, 5);
    assert.equal(await pending(users.ana), false);

    await assert.rejects(
      saveRecurrence(users.ana, { weekday: 5, time: '12:30', starts_on: startsOn, ends_on: addDays(startsOn, -1) }),
      /fim não pode ser antes/,
    );
    await assert.rejects(
      saveRecurrence(users.ana, { weekday: 5, time: '12:30', starts_on: addDays(today, -1) }),
      /já passou/,
    );
    // Um início além do limite não gera nada ainda.
    const later = await saveRecurrence(users.ana, { weekday: 5, time: '12:45', starts_on: addDays(horizon, 10) });
    assert.equal((await occurrences(later)).length, 0);
    assert.equal(await pending(users.ana), false);
  });

  test('dates near midnight keep the Brazilian day across months', async () => {
    const recurrence = await saveRecurrence(users.helena, { weekday: 6, time: '23:30' });
    const generated = await occurrences(recurrence);
    assert.ok(generated.every((mass) => weekdayOf(mass.original) === 6 && mass.local === `${mass.original} 23:30`));
    await db.query(`update public.mass_recurrence set generated_until = null where id = $1`, [recurrence]);
    await extend(users.helena);
    assert.equal((await occurrences(recurrence)).length, generated.length);
    await endRecurrence(users.helena, recurrence, addDays(today, -1));
    assert.equal((await occurrences(recurrence)).length, 0);
  });

  test('warns about masses already at that time', async () => {
    const date = next(1, addDays(today, 14));
    await saveMass(users.helena, { date, time: '08:00' });
    await assert.rejects(saveRecurrence(users.helena, { weekday: 1, time: '08:00' }), (error) => {
      assert.match(error.message, /Já existe missa na comunidade .* nesse horário em 1 das datas/);
      assert.equal(error.hint, 'DUPLICATE_MASS');
      return true;
    });
    const recurrence = await saveRecurrence(users.helena, { weekday: 1, time: '08:00' }, { allow: true });
    assert.equal((await occurrences(recurrence)).filter((mass) => mass.original === date).length, 1);
    // Outra recorrência igual, mesmo sem datas em comum ainda geradas.
    await assert.rejects(
      saveRecurrence(users.helena, { weekday: 1, time: '08:00', starts_on: addDays(horizon, 7) }),
      /Já existe uma missa recorrente/,
    );
    // E uma missa avulsa além do limite, onde a recorrência ainda vai chegar.
    await assert.rejects(saveMass(users.helena, { date: next(1, addDays(horizon, 7)), time: '08:00' }), /Já existe missa/);
    // Editar só o título não avisa de novo.
    await saveRecurrence(users.helena, { weekday: 1, time: '08:00', title: 'Laudes' }, { id: recurrence });
  });

  test('a deactivated community gets no new masses, but the old ones can be canceled and ended', async () => {
    const recurrence = await saveRecurrence(users.helena, { community_id: ids.sma, weekday: 0, time: '10:00' });
    const [first, second] = await occurrences(recurrence);
    await rewindHorizon(recurrence, second.original);
    await as(users.helena, `select public.set_community_active($1, false)`, [ids.sma]);

    await assert.rejects(saveMass(users.helena, { community_id: ids.sma, date: next(0), time: '07:00' }), /desativada/);
    await assert.rejects(saveRecurrence(users.helena, { community_id: ids.sma, weekday: 0, time: '17:00' }), /desativada/);
    assert.equal(await pending(users.helena), false);
    await extend(users.helena);
    assert.equal((await occurrences(recurrence)).length, 2);

    await setCanceled(users.helena, first.id, true);
    await assert.rejects(setCanceled(users.helena, first.id, false), /desativada/);
    await endRecurrence(users.helena, recurrence, addDays(today, -1));
    assert.deepEqual(
      (await occurrences(recurrence)).map((mass) => mass.id),
      [first.id],
    );
  });
});

describe('deleting the parish or the account', () => {
  test('a deleted account leaves the masses without author', async () => {
    const mass = await saveMass(users.rita, { date: next(2), time: '05:00' });
    const recurrence = await saveRecurrence(users.rita, { weekday: 2, time: '05:30' });
    await as(users.rita, `select public.delete_own_account()`);
    assert.equal((await massRow(mass)).created_by, null);
    assert.equal(await scalar(`select created_by from public.mass_recurrence where id = $1`, [recurrence]), null);
  });

  test('the last person takes the masses and recurrences with the parish', async () => {
    const data = { community_id: ids.sbe, weekday: 0, time: '10:00' };
    const recurrence = await saveRecurrence(users.bento, data);
    const [first] = await occurrences(recurrence);
    await setCanceled(users.bento, first.id, true);
    await addRoster(first.id);
    await as(users.bento, `select public.delete_own_account($1)`, [[ids.otherParish]]);
    assert.equal(await scalar(`select count(*)::int from public.mass where community_id = $1`, [ids.sbe]), 0);
    assert.equal(await scalar(`select count(*)::int from public.mass_recurrence where community_id = $1`, [ids.sbe]), 0);
  });
});
