// Sobe um Postgres em memória (PGlite) com um esquema "auth" mínimo, parecido com o do Supabase,
// e aplica as migrations de supabase/migrations em ordem. Usado pelos testes do banco.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const SUPABASE_ENVIRONMENT = `
  create schema extensions;
  create schema auth;
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public, extensions, auth to anon, authenticated, service_role;
  -- As extensões do Supabase seguem liberadas; por isso esta vem antes da restrição abaixo.
  create extension unaccent with schema extensions;

  -- Projetos novos do Supabase não liberam mais tabelas e funções para a API sozinhos: cada migration
  -- precisa do próprio GRANT (https://github.com/orgs/supabase/discussions/45329). O PUBLIC também perde
  -- o EXECUTE aqui para o teste acusar qualquer função que dependa do padrão.
  alter default privileges revoke execute on functions from public;

  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );

  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
`;

export async function createDatabase() {
  const db = await PGlite.create({ extensions: { unaccent } });
  await db.exec(SUPABASE_ENVIRONMENT);

  const migrationsDir = path.join(rootDir, 'supabase/migrations');
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = await readFile(path.join(migrationsDir, file), 'utf8');
    try {
      await db.exec(sql);
    } catch (error) {
      error.message = `${file}: ${error.message}`;
      throw error;
    }
  }
  return db;
}

// Cria um usuário em auth.users (o trigger do sistema cria o perfil) e devolve o id.
export async function createUser(db, email, name = email.split('@')[0]) {
  const { rows } = await db.query(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [email, JSON.stringify({ full_name: name })],
  );
  return rows[0].id;
}

// Executa fn como um usuário logado (papel authenticated, com auth.uid() = id).
export async function asUser(db, id, fn) {
  await db.exec(`set role authenticated`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [id ?? '']);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}
