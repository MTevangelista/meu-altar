# Dúvidas em aberto e sugestões

Cada dúvida traz uma **recomendação** para destravar o desenvolvimento. Quando decidir, anote a resposta em "Decisão" e atualize o [documento de requisitos](01-requisitos.md).

---

## A. Contas, papéis e vínculos

### Q1
**Uma pessoa pode ter mais de um papel/pastoral?**
Ex.: o coordenador dos coroinhas que também é liderança de uma comunidade (você já citou), ou alguém que é Leitor **e** Ministro.

- **Recomendação:** sim. Uma conta por pessoa (por e-mail) e vários **vínculos** (papel + pastoral + paróquia + comunidade). Assim ninguém precisa de dois e-mails, e o "Tipo" deixa de ser um campo fixo da conta.
- **Decisão:** ✅ Sim, vários vínculos por conta.

### Q2
**Como os coordenadores das outras pastorais entram numa paróquia que já existe?**
O coordenador dos Coroinhas cadastra a Paróquia São José. Depois o Master cria o coordenador dos Leitores da mesma paróquia. Ele não pode cadastrar a paróquia de novo (duplicaria). Como ele se vincula?

- Opção A: o Master, ao convidar, já escolhe a paróquia (se ela existir).
- Opção B: o coordenador busca a paróquia pelo código e **pede para entrar**; um coordenador ou admin dela aprova.
- Opção C: um coordenador já vinculado convida o coordenador principal de outra pastoral.
- **Recomendação:** A + B. O Master informa a paróquia quando já souber; se não, o coordenador busca e pede para entrar.
- **Decisão:** ✅ Opção B — pedido de entrada pelo código; um coordenador já vinculado aprova.
- **Revisto em 27/12/2026:** ✅ sem código nem pedido de entrada: o Admin da paróquia convida o coordenador (Q33).

### Q3
**Qual a diferença de permissões entre Coordenador Principal e Sub-coordenador?**

- **Recomendação:** o sub-coordenador faz tudo do dia a dia (servidores, lideranças, missas, escalas), mas **não** remove outros coordenadores, não edita dados da paróquia e não pode excluir nada estrutural. O Principal pode **transferir** o título de Principal para um sub-coordenador antes de sair.
- **Decisão:** ✅ Mesmas permissões. "Principal" é só um título.

### Q4
**O que acontece quando o último coordenador de uma pastoral sai da paróquia?**

- **Recomendação:** só permitir a saída do Coordenador Principal se ele transferir o papel antes; se não houver ninguém, a pastoral fica "sem coordenação" e o Master/Admin da paróquia é avisado e pode convidar um novo.
- **Decisão:** ⏳ Assumido provisoriamente: pode sair, a pastoral fica sem coordenação e o Master é avisado (sem exigir transferência, já que todos têm as mesmas permissões). Confirmar.
- **Revisto em 27/12/2026:** ✅ pode sair; a pastoral aparece "sem coordenação" para o **Admin da paróquia**, não mais para o Master.

### Q5
**Um coordenador que saiu da paróquia pode cadastrar uma paróquia nova?**
Pelo texto, ele só pode esperar outro coordenador convidá-lo. Mas e se ele for para uma paróquia que ainda não está no sistema?

- **Recomendação:** sim, pode cadastrar uma nova (com a checagem de duplicidade), ou pedir para entrar numa existente (Q2-B).
- **Decisão:** ✅ Pode pedir entrada numa paróquia existente, mas **só cadastra paróquia nova com autorização do Master** (pedido de nova paróquia).
- **Revisto em 27/12/2026:** ✅ qualquer pessoa cria paróquia, sem autorização (Q33).

### Q6
**O Admin de Paróquia é ligado a qual paróquia, e por quem?**
O Master cria a conta, mas quem diz de qual paróquia ele é? Padres são transferidos com frequência; seminaristas mudam de paróquia de pastoral.

- **Recomendação:** o Master informa a paróquia no convite; um coordenador principal também pode convidar Admins para a sua paróquia (o Master não vira gargalo). Admin pode ter mais de uma paróquia (ex.: padre que atende duas).
- **Decisão:** ✅ Só o Master cria e vincula Admins (pode haver mais de uma paróquia por Admin).
- **Revisto em 27/12/2026:** ✅ quem cria a paróquia é Admin e convida outros Admins (Q34).

### Q7
**O Admin cria/edita escalas ou só visualiza?**
No início você disse que o Admin "visualiza" e faz CRUD de missas; no final, que Admins também criam escalas.

- **Recomendação:** Admin pode criar/editar, mas o padrão da tela dele é "visualizar". Na prática quem monta é a coordenação.
- **Decisão:** ✅ Pode editar. Também pode publicar a escala paroquial.

### Q8
**O Master vai ser só você ou pode haver mais de um? Ele será um gargalo?**
Se o app crescer para outras paróquias, todo coordenador principal novo depende do Master.

- **Recomendação:** permitir vários Masters. No futuro, um formulário público "Quero usar o Meu Altar na minha paróquia" que cai numa fila de aprovação do Master.
- **Decisão:** ⏳ Assumido: pode haver mais de um Master. Formulário público fica para a fase 3.
- **Revisto em 27/12/2026:** ✅ o Master deixa de ser gargalo: não aprova mais nada, só dá suporte (Q35).

---

## B. Convites e cadastro

### Q9
**Os campos que quem convida já definiu devem ser editáveis pelo convidado?**
O Master já define que é "Coordenador dos Coroinhas", e o coordenador já define a comunidade da liderança. Se o formulário deixar o convidado escolher o Tipo, ele pode se cadastrar numa pastoral diferente.

- **Recomendação:** pastoral, comunidade, paróquia e e-mail vêm do convite e ficam **travados**.
- **Decisão:** ⏳ Assumido: travados.

### Q10
**Login com Google: o e-mail do Google precisa ser o mesmo do convite?**

- **Recomendação:** sim, por segurança (quem recebeu o link é dono daquele e-mail). Se for diferente, mostrar aviso e pedir para entrar com o e-mail certo ou usar senha.
- **Decisão:** ⏳ Assumido: precisa ser o mesmo e-mail.

### Q11
**Quanto tempo o convite vale?**

- **Recomendação:** 7 dias, com reenvio e cancelamento pela tela de "Convites pendentes".
- **Decisão:** ⏳ Assumido: 7 dias.

---

## C. Servidores

### Q12
**Quem tem login: o servidor ou o responsável?**
Coroinhas costumam ter 7–14 anos. Crianças menores de 13 normalmente não têm conta Google própria, e pela LGPD dados de crianças precisam de consentimento de um responsável.

- **Recomendação:** o convite pode ir para o responsável **ou** para o próprio servidor. O responsável tem conta e pode gerenciar **vários dependentes** (irmãos). Servidor adulto (ministro, leitor) tem a própria conta e não precisa de responsável.
- **Decisão:** ✅ Responsável ou o próprio servidor; responsável gerencia vários dependentes.

### Q13
**Responsável é obrigatório para todos?**
Ministros Extraordinários da Comunhão são adultos — exigir "responsável" para eles não faz sentido.

- **Recomendação:** obrigatório só para menores de 18 anos. Para adultos, campo opcional de "contato de emergência".
- **Decisão:** ✅ Obrigatório só para menores de 18.

### Q14
**O que é "Paróquia de Origem" no cadastro do servidor?**
O convite já vem de uma paróquia/comunidade. É a paróquia onde ele serve, ou a paróquia de onde ele veio (ex.: ele foi coroinha em outra paróquia antes)?

- **Recomendação:** se for "onde serve", vem do convite e some do formulário. Se for "de onde veio", vira campo opcional de texto.
- **Decisão:** ✅ O campo passa a se chamar **Comunidade de Origem** (onde o servidor participa). Novos campos: **outras comunidades onde pode servir** e **disponibilidade semanal** (domingo a sábado × Manhã / Meio-dia / Noite), usada para sugerir servidores na hora de montar a escala.

### Q15
**O servidor fica ligado à paróquia toda ou a uma comunidade?**
O convite cita "de qual comunidade", mas o formulário não tem o campo comunidade.

- **Recomendação:** comunidade principal (vem do convite), mas ele pode ser escalado em missas de outras comunidades da mesma paróquia.
- **Decisão:** ✅ Comunidade de origem + lista de outras comunidades onde pode servir.

### Q16
**Quais são as habilidades de Leitores, Ministros e Pascom? A paróquia pode criar habilidades próprias?**
Você listou só as de Coroinhas. Deixei sugestões no [documento de requisitos](01-requisitos.md#47-servidores-do-altar).

- **Recomendação:** lista padrão por pastoral + o coordenador pode adicionar habilidades extras para a paróquia dele.
- **Decisão:** ✅ Padrão + extras. A escala de dezembro acrescentou às dos coroinhas: Cerimoniário Principal, Aux. Ambão, Aux. Credência e Aux. Coroinhas.

### Q17
**Cerimoniário é uma habilidade ou um "nível" do coroinha?**

- **Recomendação:** tratar como habilidade (função "Cerimoniário" na escala), o que é mais simples.
- **Decisão:** ✅ Habilidade — a escala real usa "Cerimoniário Principal" como função.

---

## D. Missas e escalas

### Q18
**Quem cadastra as missas "oficiais" da paróquia?**
Se Admin, coordenadores e lideranças podem criar missas, a mesma missa pode ser criada duas vezes (uma pelo coordenador dos coroinhas, outra pelo dos leitores).

- **Recomendação:** a missa é **uma só** para todas as pastorais; ao criar, o sistema avisa se já existe missa na mesma comunidade e horário. Cada pastoral só adiciona a **sua escala** a ela.
- **Decisão:** ✅ Uma missa para todas as pastorais; cada uma monta a sua escala nela. Confirmada pelo usuário em 28/12/2026. O cadastro de missas e a escala foram construídos assim.

### Q19
**Missas recorrentes entram no MVP?**
Sem isso, alguém precisa cadastrar cada domingo manualmente.

- **Recomendação:** sim, no MVP — é o que mais economiza tempo.
- **Decisão:** ⏳ Assumido: sim. A escala real tem padrões fixos (Missa da Graça toda terça 19h, Devoção a São José toda quarta 19h, domingos 7h/18h na Matriz). Confirmar. As recorrentes entraram no cadastro de missas (28/12/2026).

### Q20
**O servidor pode ver a escala completa ou só a dele?**

- **Recomendação:** vê a escala completa das missas em que está escalado (para saber com quem vai servir) e a lista "Minhas próximas missas".
- **Decisão:** ✅ Vê a escala completa do mês **e os meses anteriores**. Também vê um **resumo** de quantas vezes serviu em cada função, para equilibrar a escala (evitar que alguém seja sempre Cerimoniário Principal). Ver RF-90 a RF-92.

### Q21
**O servidor confirma presença / informa indisponibilidade / pede troca?**
Isso é o que mais dá trabalho para coordenação no WhatsApp hoje.

- **Recomendação:** fase 2. No MVP, apenas visualizar.
- **Decisão:** ✅ Tudo no MVP: atualizar disponibilidade, **confirmar presença nas missas Todos de Vestes**, avisar que não pode ir e pedir troca (aprovada pela liderança). Ver RF-94 a RF-96.

### Q22
**Como os servidores serão avisados?**
E-mail é pouco lido por jovens; WhatsApp é o canal real, mas a API oficial tem custo.

- **Recomendação:** MVP: exportar a escala como imagem/PDF para o coordenador postar no grupo + link de "adicionar ao calendário". Fase 2: notificações push do PWA. Fase 3: avaliar WhatsApp.
- **Decisão:** ✅ MVP: PDF/imagem para o WhatsApp + **e-mail ao publicar** + **adicionar ao calendário**. Push na fase 2.

---

## E. Paróquia

### Q23
**Dioceses: buscar no site da CNBB ou ter uma base própria?**
"Raspar" o site da CNBB é frágil (qualquer mudança no site quebra a busca) e depende do site estar no ar.

- **Recomendação:** importar a lista de dioceses **uma vez** para o banco (seed), organizada por regional, e permitir digitação manual quando não encontrar (revisada pelo Master). Uma tarefa técnica separada verifica qual a melhor fonte.
- **Decisão:** ✅ Lista própria importada + digitação manual revisada pelo Master.
- **Revisto em 27/12/2026:** ✅ texto livre e opcional, sem lista nem revisão.

### Q24
**Formato do código da paróquia?**
Um hash longo (ex.: `a3f9c2e1...`) é difícil de ditar por telefone.

- **Recomendação:** código curto, sem caracteres ambíguos (sem 0/O, 1/I), ex.: `PAR-7K3QX9`, + link e QR Code. Internamente o banco usa UUID.
- **Decisão:** ✅ Código curto.
- **Revisto em 27/12/2026:** ✅ o código deixa de existir: a entrada é só por convite.

---

## F. Técnicas (decidir antes de começar o código)

### Q25
**Stack.** Você tem preferência de linguagem/framework? Alguns caminhos comuns:

- **Next.js + Supabase** (Postgres, login com Google e e-mail prontos, regras de acesso no banco, plano gratuito generoso).
- **Next.js + Prisma + Postgres** com Auth.js (mais controle, um pouco mais de trabalho).
- **Firebase** (fácil de começar, mas permissões hierárquicas e relatórios ficam mais difíceis em banco NoSQL).
- **Recomendação:** Next.js + Supabase, por ser relacional (o domínio é cheio de relações), ter auth pronta e custo baixo.
- **Decisão:** ✅ Next.js + Supabase.

### Q26
**Onde hospedar e quanto pode custar por mês?**

- **Decisão:** ✅ Custo zero no começo: Vercel + Supabase nos planos gratuitos.

---

## G. Novas dúvidas (a partir da escala de dezembro)

### Q27
**"Todos de Vestes": quem é convocado?**
Todos os servidores da pastoral na paróquia inteira, ou só de algumas comunidades?

- **Recomendação:** por padrão, todos os servidores ativos da pastoral na paróquia; quem monta pode desmarcar comunidades.
- **Decisão:** ✅ Toda a paróquia (com opção de desmarcar comunidades).

### Q28
**A escala é publicada por mês inteiro ou missa a missa?**
Hoje sai um PDF por mês.

- **Recomendação:** montar e publicar o mês inteiro de uma vez (como hoje), permitindo ajustes depois de publicado (com aviso aos afetados).
- **Decisão:** ✅ Mês inteiro, **paroquial**. Cada comunidade marca o seu mês como **pronto**; a escala paroquial só é publicada (por coordenador ou Admin) quando todas as comunidades estiverem prontas. Coordenadores, Admins e lideranças acompanham num painel qual comunidade está faltando e podem ver os rascunhos das outras. Ver RF-86 a RF-86e.

### Q29
**Escala atribuída a grupo ("Seminaristas"):** basta um texto livre, ou o grupo precisa ter membros cadastrados?

- **Recomendação:** texto livre no MVP.
- **Decisão:** ✅ Texto livre.

### Q30
**Uma escala só para a paróquia toda ou uma por comunidade?**
A escala de dezembro junta todas as comunidades num único documento.

- **Recomendação:** os dados ficam por missa; a visualização e o PDF juntam a paróquia toda, com filtro por comunidade.
- **Decisão:** ✅ **Cada comunidade monta a sua** (liderança); coordenadores podem editar qualquer uma. A visualização e o PDF juntam a paróquia toda.

### Q31
**Lembrete do dia 20: quem recebe e quando lembrar de novo?**
Você pediu o lembrete para coordenadores e Admins. Como quem monta a escala de cada comunidade é a liderança, ela também precisa ser lembrada.

- **Recomendação:** coordenadores, Admins **e lideranças** recebem no dia 20 (dia configurável por paróquia). Comunidades que não marcaram a escala como pronta recebem novo aviso nos dias 25 e 28; coordenadores e Admins recebem o resumo dos atrasos.
- **Decisão:** ✅ Lideranças incluídas no lembrete do dia 20 e nos novos lembretes dos dias 25 e 28.

### Q32
**Cargo e habilidades do servidor: quem define?**

- **Decisão:** ✅ O servidor informa o **cargo** (Coroinha ou Cerimoniário) no cadastro; a coordenação pode corrigir depois se ele escolher errado. As **habilidades** não são informadas pelo servidor: coordenação, liderança ou Admin preenchem depois do cadastro. Funções de cerimoniário (Cerimoniário Principal, Aux. Ambão, Aux. Credência, Aux. Coroinhas) só vão para cerimoniários; cerimoniários também fazem qualquer função de coroinha.
- **Também ajustado:** a Matriz é a Comunidade Nossa Senhora de Fátima, sigla **NSF**; o botão "Cobrar" do painel virou **"Solicitar"**; na montagem, cada candidato mostra quantas vezes fez a função nos **últimos 12 meses** e em quantas missas já está escalado no mês, com uma nota explicando as duas colunas.

---

## H. Cadastro aberto (27/12/2026)

### Q33
**Quem pode criar uma paróquia?**
No modelo anterior tudo dependia do Master: convite, autorização e código. Isso impedia o app de crescer e de ser vendido no futuro.

- **Decisão:** ✅ Cadastro aberto. A pessoa cria a conta e escolhe **Criar minha paróquia** ou **Fui convidado**. Cada paróquia é uma organização isolada; várias podem ter o mesmo nome.
- **Consequência aceita:** se duas pastorais da mesma paróquia criarem organizações separadas, as missas são cadastradas duas vezes e não há como juntar. A tela de cadastro avisa para pedir um convite se a paróquia já usa o app.

### Q34
**O que pode quem cria a paróquia?**

- **Decisão:** ✅ Vira **Admin de Paróquia** e cuida de tudo nela, inclusive convidar e remover coordenadores e outros Admins. Pode também coordenar uma pastoral. O último Admin não pode sair enquanto houver outra pessoa na paróquia; se ele for a última pessoa, a paróquia é apagada quando ele sai.

### Q35
**Para que serve o Master agora?**

- **Decisão:** ✅ Só suporte da plataforma: vê a lista de paróquias, corrige dados a pedido e convida um Admin quando a paróquia perdeu o acesso.

### Q36
**Como o app vai ser cobrado?**

- **Decisão:** ⏳ Nada agora. O plano será da paróquia, não da pessoa. Falta definir preço, limites do plano gratuito e forma de pagamento.

---

## Sugestões extras (para considerar depois do MVP)

- **Gerador automático de escala:** distribui as funções respeitando habilidades, indisponibilidades e equilíbrio (quem serviu menos entra primeiro).
- **Histórico e frequência:** quantas vezes cada servidor serviu no mês; útil para reconhecimento e para identificar quem está afastado.
- **Aniversariantes do mês** (já temos data de nascimento).
- **Formação:** registrar quando o servidor fez a formação/investidura, e cursos.
- **Modelo de escala por tipo de missa:** "Missa dominical = 1 Turiferário, 1 Naviculário, 2 Ceroferários…", para não montar as funções do zero toda vez.
- **Calendário litúrgico:** destacar solenidades e cores litúrgicas.
- **Modo offline (PWA):** ver a escala mesmo sem internet na igreja.
