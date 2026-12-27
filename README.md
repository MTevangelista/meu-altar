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
   - **Authentication → URL Configuration**: em *Site URL* coloque o endereço do site e, em *Redirect URLs*, `http://localhost:3000/auth/callback**` e `https://<seu-dominio>/auth/callback**` (o `**` aceita o `?next=` que leva a pessoa de volta ao convite).
   - **Authentication → Sign In / Providers → Email**: deixe *Confirm email* ligado. Assim ninguém cria a conta de um e-mail convidado sem ter acesso a ele.

4. Copie `.env.example` para `.env.local` e preencha com a URL e a chave publicável do projeto. Para os convites saírem por e-mail, crie uma conta no [Resend](https://resend.com) (plano gratuito), verifique o domínio do remetente e preencha `RESEND_API_KEY` e `EMAIL_FROM`. Sem isso, a tela de convites mostra o link para copiar e mandar pelo WhatsApp.

5. Crie a conta Master: cadastre-se uma vez no site (ou em *Authentication → Users → Add user*) e rode no SQL Editor:

   ```sql
   select public.set_master('seu-email@exemplo.com');
   ```

6. Rode o site:

   ```bash
   npm run dev
   ```

## Convites e cadastro

- **Convites** (`/invitations`): o Master convida coordenadores; a coordenação convida coordenadores, lideranças e servidores da pastoral; a liderança convida servidores da sua comunidade. O convite vale 7 dias, é de uso único e só funciona com o e-mail convidado. Reenviar gera um link novo e invalida o anterior.
- **Link do convite** (`/invite/<token>`): a pessoa cria a conta (senha ou Google) ou entra, se o e-mail já tem conta. Coordenação e liderança confirmam os dados e ganham o vínculo; coordenador convidado pelo Master fica sem paróquia até cadastrá-la ou entrar numa que já existe.
- **Cadastro do servidor** (`/invite/<token>/altar-server`): em 3 passos, o responsável (ou o próprio servidor, se for maior de idade) informa os dados, o nome na escala (conferido enquanto digita), onde e quando pode servir e, para menores, a autorização do responsável.
- **Servidores** (`/altar-servers`): a equipe vê os cadastros, com os novos na lista "Aguardando habilidades".
- As regras ficam nas RPCs de `supabase/migrations/*_invitations.sql`; o banco guarda só o hash do token.

## Paróquias

- **Cadastrar** (`/parishes/new`): o coordenador convidado pelo Master informa nome, estado e cidade (lista do IBGE), bairro, diocese (da lista ou digitada à mão, revisada depois pelo Master), forania, a Matriz e as outras comunidades com sigla. Antes de salvar, o sistema mostra paróquias parecidas na mesma cidade. Quem cadastra vira coordenador "Principal" e recebe o código `PAR-XXXXXX`.
- **Entrar pelo código** (`/parishes/join?code=PAR-XXXXXX`): coordenador sem paróquia pede entrada; qualquer coordenador da paróquia (ou o Master) aprova em `/approvals`.
- **Sair e pedir autorização** (`/parishes/request`): quem sai da coordenação fica sem paróquia; para cadastrar uma paróquia nova, precisa que o Master autorize. Cada convite ou autorização vale para um cadastro só.
- **Página da paróquia** (`/parishes/<id>`): código para compartilhar (link e WhatsApp), dados, comunidades (adicionar, editar, desativar; a Matriz não sai) e o botão de sair.
- **Área do Master** (`/master`): resumo, pedidos de nova paróquia, dioceses digitadas (`/master/dioceses`), pastorais sem coordenação e a lista de paróquias. Para indicar coordenador ou criar Admin de Paróquia, os convites do Master têm uma opção por paróquia.
- As regras ficam nas RPCs de `supabase/migrations/*_parishes.sql`.
- A lista de dioceses ainda está vazia: até importá-la (Q23), toda diocese é digitada e passa pela revisão do Master.

## Testes e verificações

```bash
npm run db:test     # aplica as migrations num Postgres em memória (PGlite) e testa regras de acesso, convites e cadastro
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run build       # build de produção
```

## Convenções

- **Código em inglês**: nomes de tabelas, colunas, funções, componentes, variáveis, arquivos e rotas.
- **Português** nos textos que o usuário vê, nas mensagens de erro e nos comentários.
- A correspondência entre os termos do domínio (português) e os nomes no código está em [docs/01-requisitos.md](docs/01-requisitos.md), seção 7.
