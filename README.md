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
   npx supabase login
   npx supabase link --project-ref <ref-do-projeto>
   npx supabase db push --remote
   ```

3. No painel do Supabase:
   - **Authentication → Sign In / Providers → Google**: ative e cole o Client ID e o Secret do Google Cloud.
   - **Authentication → URL Configuration**: em *Site URL* coloque o endereço do site e, em *Redirect URLs*, `http://localhost:3000/auth/callback**` e `https://<seu-dominio>/auth/callback**` (o `**` aceita o `?next=` que leva a pessoa de volta ao convite).
   - **Authentication → Sign In / Providers → Email**: deixe *Confirm email* ligado. **É obrigatório:** o cadastro é aberto e quem entra vê os convites enviados para o seu e-mail; sem a confirmação, qualquer pessoa poderia usar o e-mail de outra e aceitar o convite dela.
   - **E-mail de confirmação personalizado:** o Supabase só deixa editar o texto em projetos gratuitos novos com um servidor de e-mail próprio. Configure em **Authentication → Emails → SMTP Settings** e depois, em **Templates → Confirm signup**, use o assunto "Confirme o seu e-mail no Meu Altar" e cole `supabase/templates/confirmation.html`. O servidor próprio também tira o limite de 2 e-mails por hora do serviço padrão.

4. Copie `.env.example` para `.env.local` e preencha com a URL e a chave publicável do projeto. Para os convites saírem por e-mail, crie uma conta no [Resend](https://resend.com) (plano gratuito), verifique o domínio do remetente e preencha `RESEND_API_KEY` e `EMAIL_FROM`. Sem isso, a tela de convites mostra o link para copiar e mandar pelo WhatsApp.

5. (Opcional) Crie a conta Master, de suporte da plataforma: cadastre-se no site e rode no SQL Editor:

   ```sql
   select public.set_master('seu-email@exemplo.com');
   ```

6. Rode o site:

   ```bash
   npm run dev
   ```

## Contas e paróquias

- **Criar conta** (`/sign-up`): aberto a qualquer pessoa, com e-mail e senha ou Google. Na primeira entrada ela escolhe **Criar minha paróquia** ou **Fui convidado**.
- **Criar paróquia** (`/parishes/new`): nome, estado e cidade (lista do IBGE), a Matriz e as outras comunidades com sigla; bairro, diocese e forania são opcionais. Quem cria vira **Admin de Paróquia** na hora, sem aprovação, e pode também coordenar uma pastoral. Nomes podem se repetir: cada paróquia é uma organização separada, e uma não vê os dados da outra.
- **Página da paróquia** (`/parishes/<id>`): dados, comunidades (adicionar, editar, desativar; a Matriz não sai), equipe (convidar, remover) e pastorais sem coordenação. Qualquer um pode sair. O último Admin precisa convidar outro antes, a não ser que seja a última pessoa: aí a paróquia é apagada, depois de um aviso.
- **Suporte** (`/master`): o Master vê a lista de paróquias e, se pedirem ajuda, convida um Admin ou corrige os dados. Não aprova nada e não vê os cadastros dos servidores.
- As regras ficam nas RPCs de `supabase/migrations/*_parishes.sql`.

## Convites e cadastro de servidores

- **Convites** (`/invitations`): o Admin convida para qualquer papel e pastoral, inclusive outros Admins; a coordenação convida coordenadores, lideranças e servidores da pastoral; a liderança convida servidores da sua comunidade. O convite vale 7 dias, é de uso único e só funciona com o e-mail convidado. Reenviar gera um link novo e invalida o anterior.
- **Link do convite** (`/invite/<token>`): a pessoa cria a conta ou entra, confirma os dados e ganha o vínculo. Quem se cadastrou sem abrir o link encontra o convite no início e em **Fui convidado** (`/invitations/received`).
- **Cadastro do servidor** (`/invite/<token>/altar-server`): em 3 passos, o responsável (ou o próprio servidor, se for maior de idade) informa os dados, o nome na escala (conferido enquanto digita), onde e quando pode servir e, para menores, a autorização do responsável.
- **Servidores** (`/altar-servers`): a equipe vê os cadastros, com os novos na lista "Aguardando habilidades" e os desativados à parte.
- **Cadastro direto** (`/altar-servers/new`): Admin, coordenação e liderança cadastram sem convite, **só maiores de 18 anos**, nas pastorais e comunidades que gerenciam. Menores entram por convite, com a autorização do responsável. Ligar uma conta a esse cadastro depois ainda não existe: um convite criaria outro.
- As regras ficam nas RPCs de `supabase/migrations/*_invitations.sql`; o banco guarda só o hash do token.

## Missas

- **Calendário** (`/masses`, com atalho no início): Admin, coordenação e liderança veem o mês da paróquia toda, por dia, com filtro por comunidade, "Todos de Vestes" em destaque e canceladas identificadas. A liderança só altera a sua comunidade.
- **Missa** (`/masses/new`, `/masses/<id>`): comunidade, data, hora, título, tipo, Todos de Vestes e observação. Já havendo missa na comunidade e horário, a tela avisa e deixa continuar. Cancelar e restaurar pedem confirmação; só a avulsa sem escala é excluída.
- **Recorrentes** (`/masses/recurring`): "toda terça às 19h", com início e fim opcional. Editar ou encerrar muda só as datas futuras que ninguém alterou nem cancelou e que não têm escala.
- **Datas geradas:** até o último dia do mês que está 12 meses à frente, sem cron. Quando o mês vira, a primeira pessoa da equipe que abrir o calendário completa as datas antes de a lista aparecer. Uma tela nova que liste missas precisa fazer o mesmo (`mass_horizon_pending` e `extend_mass_recurrences`).
- As regras ficam nas RPCs de `supabase/migrations/*_masses.sql`; a gravação direta em `mass` e `mass_recurrence` é bloqueada. Datas e horários são os de `America/Sao_Paulo`.

## Escalas

- **Mês** (`/schedule`, com atalho no início): as missas da paróquia por pastoral, com data, hora, título, comunidade, "Todos de Vestes", "Nome (SIGLA)" e funções; filtros por mês, comunidade, pastoral e servidor. A equipe vê os rascunhos; servidores e responsáveis, só os meses publicados.
- **Montar** (`/schedule/<id da missa>`): servidor com uma ou mais funções, ordem, grupo em texto livre e, no Todos de Vestes, as comunidades dispensadas. Os candidatos vêm ordenados por habilidade, comunidade e disponibilidade, depois por quem fez menos a função em 12 meses e está em menos missas no mês; dá para ignorar o filtro.
- **Andamento** (`/schedule/progress`): estado de cada comunidade, missas preenchidas, faltantes e com vaga, conflitos de horário, marcar como pronta, reabrir e publicar.
- **Início:** o servidor e o responsável veem as próximas missas dos meses publicados.
- **PDF e imagem:** em `/schedule`, com o mês publicado. São gerados no servidor (`/api/schedule/pdf` e `/api/schedule/image`), com a sessão de quem pede; a fonte está em `src/assets/fonts/`.
- **Calendário do celular:** "Adicionar ao calendário" baixa uma missa; em `/calendar` a pessoa gera o link de assinatura (`/api/calendar/feed/<token>.ics`), que o aplicativo de calendário busca sem login. O Google Agenda só alcança o link com o site publicado. O app não registra o token, mas os logs de acesso da hospedagem guardam o endereço pedido. As regras ficam nas RPCs de `supabase/migrations/*_calendar_feed.sql`.
- Quem monta é quem gerencia a comunidade; quem publica é a coordenação da pastoral ou o Admin. As regras ficam nas RPCs de `supabase/migrations/*_rosters.sql` (a gravação direta nas tabelas de escala é bloqueada) e estão descritas em [docs/01-requisitos.md](docs/01-requisitos.md), seção 4.9.

## Apagar a conta

- **Tela** (`/account/delete`, com link no rodapé do início): a própria pessoa apaga o login, o perfil, os vínculos e os convites. Os cadastros de servidor continuam na paróquia: sem outro responsável com conta, são desativados; com outro, seguem ativos. A tela diz antes quais são uns e outros, a ficha avisa a equipe que a conta foi apagada, e a equipe pode reativar.
- O único Admin precisa convidar outro antes; a última pessoa apaga a paróquia junto. As regras ficam na RPC `delete_own_account`, que remove o usuário de `auth.users`. A RPC `account_deletion_altar_servers` decide, para a tela e para a exclusão, o que acontece com cada cadastro.

## Ficha do servidor

- **Ficha** (`/altar-servers/<id>`): abre ao tocar no servidor na lista ou, para o responsável e o próprio servidor, no início. Quem não tem acesso vê "não encontrado"; a equipe de outra comunidade só consulta.
- **Habilidades:** Admin, coordenação da pastoral e liderança da comunidade de origem marcam e salvam, o que tira o servidor de "Aguardando habilidades". Funções de cerimoniário só para o cargo Cerimoniário.
- **Editar** (`/altar-servers/<id>/edit`): a mesma equipe e o responsável (ou o próprio servidor) corrigem os dados, as comunidades e a disponibilidade. Só a equipe muda o cargo. Responsável com conta não é removido; sem conta, pode sair, mas um menor não perde o último.
- **Desativar e reativar:** só a equipe. Nada é apagado. Apagar a única conta com acesso também desativa.
- O cadastro só é criado e alterado por RPCs (convite, cadastro direto e ficha): a gravação direta nas tabelas do servidor é bloqueada.

## Testes e verificações

```bash
npm run db:test     # aplica as migrations num Postgres em memória (PGlite) e testa regras de acesso, convites, cadastros, a ficha do servidor, missas, escalas, o link do calendário e a exclusão de conta
npm test            # funções puras: o arquivo .ics e a paginação do PDF e da imagem
npm run typecheck   # TypeScript
npm run lint        # ESLint
npm run build       # build de produção
```

## Convenções

- **Código em inglês**: nomes de tabelas, colunas, funções, componentes, variáveis, arquivos e rotas.
- **Português** nos textos que o usuário vê, nas mensagens de erro e nos comentários.
- A correspondência entre os termos do domínio (português) e os nomes no código está em [docs/01-requisitos.md](docs/01-requisitos.md), seção 7.
