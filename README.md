# Meu Altar

Aplicação web mobile-first para gerenciar os Servidores do Altar (Coroinhas e Cerimoniários, Leitores, Ministros e Pascom) de uma paróquia e montar as escalas das missas.

## Planejamento

- [Requisitos](docs/01-requisitos.md)
- [Dúvidas em aberto e sugestões](docs/02-duvidas-e-sugestoes.md)
- [Roadmap](docs/03-roadmap.md)

## Tecnologia

- **Next.js 16** (App Router, TypeScript, Tailwind CSS) — código em `src/`.
- **Supabase** (Postgres, Auth e Row Level Security) — banco em `supabase/migrations/`.
- Quem decide o que cada pessoa vê e altera são as **políticas RLS do banco** (`supabase/migrations/*_access.sql`); a interface só esconde o que a pessoa não pode usar.

## Como rodar

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Crie um projeto no [Supabase](https://supabase.com) (plano gratuito) e aplique as migrations:

   ```bash
   npx supabase link --project-ref <ref-do-projeto>
   npx supabase db push
   ```

3. No painel do Supabase:
   - **Authentication → Hooks → Before User Created**: escolha a função `public.before_user_created_hook`. Ela só deixa criar conta quem tem convite (enquanto não existe Master, o cadastro fica livre para a instalação).
   - **Authentication → Sign In / Providers → Google**: ative e cole o Client ID e o Secret do Google Cloud.
   - **Authentication → URL Configuration**: em *Site URL* coloque o endereço do site e, em *Redirect URLs*, `http://localhost:3000/auth/callback` e `https://<seu-dominio>/auth/callback`.

4. Copie `.env.example` para `.env.local` e preencha com a URL e a chave publicável do projeto.

5. Crie a conta Master: cadastre-se uma vez no site (ou em *Authentication → Users → Add user*) e rode no SQL Editor:

   ```sql
   select public.set_master('seu-email@exemplo.com');
   ```

6. Rode o site:

   ```bash
   npm run dev
   ```

## Testes e verificações

```bash
npm run db:test     # aplica as migrations num Postgres em memória (PGlite) e testa as regras de acesso
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run build       # build de produção
```

## Convenções

- **Código em inglês**: nomes de tabelas, colunas, funções, componentes, variáveis, arquivos e rotas.
- **Português** nos textos que o usuário vê, nas mensagens de erro e nos comentários.
- A correspondência entre os termos do domínio (português) e os nomes no código está em [docs/01-requisitos.md](docs/01-requisitos.md), seção 7.
