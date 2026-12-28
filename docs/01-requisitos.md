# Meu Altar — Documento de Requisitos

> Versão 0.9 · 28/12/2026 — escala: montar, marcar como pronta, publicar e ver. Antes: cadastro de missas avulsas e recorrentes; apagar a conta desativa os cadastros de servidor que ficariam sem ninguém com acesso; cadastro direto só para maiores de 18 anos e exclusão da própria conta; cadastro direto pela equipe e remoção de responsável sem conta; cadastro aberto: cada pessoa cria a sua paróquia (ver Q33 a Q36)
> As decisões (e as poucas premissas ainda a confirmar, marcadas com ⏳) estão em [02-duvidas-e-sugestoes.md](02-duvidas-e-sugestoes.md).
> Referência real usada: escala dos Servidores do Altar da Paróquia Nossa Senhora de Fátima, dezembro/2026 (ver seção 9).

## 1. Visão geral

Aplicação web **mobile-first** (responsiva, instalável como PWA) para gerenciar os **Servidores do Altar** de uma paróquia — Coroinhas e Cerimoniários, Leitores, Ministros e Pascom — e montar as **escalas** de cada missa.

### Objetivos

- Centralizar o cadastro de servidores, comunidades e missas de uma paróquia.
- Permitir que coordenadores e lideranças montem escalas por missa, com nome do servidor e função(ões).
- Mostrar a escala **dentro do sistema** (visão do mês, como a escala em PDF usada hoje) e também exportá-la para compartilhar.
- Dar aos padres/seminaristas (Admin de Paróquia) visão de todas as escalas da paróquia.
- Deixar qualquer pessoa criar a conta e a sua paróquia sem depender de aprovação, com os dados de cada paróquia isolados dos das outras.

### Fora do escopo (por enquanto)

- Aplicativo nativo (iOS/Android) — a versão web responsiva/PWA cobre o uso no celular.
- Gestão financeira, dízimo, catequese ou outras pastorais.
- Cobrança pelo uso do app. Quando existir, o plano será da **paróquia**, não da pessoa.

---

## 2. Glossário

| Termo | Significado |
|---|---|
| **Pastoral** (ou "Tipo") | Grupo de serviço: `Coroinhas e Cerimoniários`, `Leitores`, `Ministros`, `Pascom`. |
| **Paróquia** | A **organização** dentro do app: um espaço isolado, criado por quem quiser usar o Meu Altar, com várias comunidades. Podem existir várias com o mesmo nome, sem relação entre elas. |
| **Comunidade** | Igreja/capela da paróquia (inclui a Matriz). As missas acontecem nela. Tem uma **sigla** (ex.: `SJO`, `NSF`). |
| **Comunidade de origem** | Comunidade onde o servidor participa. A sigla dela aparece ao lado do nome na escala: "Laura (SJO)". |
| **Master** | Conta de **suporte da plataforma**. Não aprova cadastros. |
| **Admin de Paróquia** | Quem criou a paróquia ou foi convidado para administrá-la (ex.: padre, seminarista, coordenador). Cuida de tudo nela: equipe, comunidades, missas e escalas de todas as pastorais. |
| **Coordenador** | Responsável por uma pastoral em uma paróquia. "Principal" é só um título (o primeiro coordenador da pastoral); todos os coordenadores têm as mesmas permissões. |
| **Liderança** | Responsável por uma pastoral em **uma comunidade** da paróquia. |
| **Servidor** | Pessoa que serve no altar (coroinha, leitor, ministro, membro da Pascom). |
| **Responsável** | Pai, mãe ou tutor de um servidor menor de idade. |
| **Cargo** | Na pastoral dos Coroinhas e Cerimoniários: **Coroinha** ou **Cerimoniário**. O cerimoniário faz as funções próprias de cerimoniário e também qualquer função de coroinha. |
| **Habilidade / Função** | O que o servidor sabe fazer (ex.: Turiferário), definido pela coordenação/liderança. Na escala, vira a função dele naquela missa. Uma pessoa pode acumular funções ("Cruciferário / Sino"). |
| **Disponibilidade** | Dias e turnos da semana em que o servidor pode servir. |
| **Celebração / Missa** | Data, horário, comunidade e título litúrgico de uma missa (ex.: "2º Domingo do Advento"). |
| **Todos de Vestes** | Missa (geralmente paroquial) em que **todos** os servidores devem comparecer paramentados, mas só alguns recebem função. |
| **Escala** | Lista de servidores e funções de **uma pastoral** em **uma missa**. |
| **Convite** | Link enviado por e-mail para alguém concluir o cadastro. |
| **Vínculo** | Ligação de uma pessoa com uma paróquia/comunidade, com um papel e uma pastoral. |

---

## 3. Atores e hierarquia

```mermaid
flowchart TD
    U[Qualquer pessoa] -->|cria a conta e a paróquia| AD[Admin de Paróquia]
    AD -->|administra| P[(Paróquia)]
    AD -->|convida| AD2[Outros Admins]
    AD -->|convida| C[Coordenador<br/>por pastoral]
    C -->|convida| C2[Outros coordenadores<br/>da mesma pastoral]
    C -->|convida| L[Liderança de Comunidade]
    C -->|convida| S[Servidor / Responsável]
    L -->|convida| S
    M[Master] -.->|suporte| P
```

**Decidido (Q1):** uma **pessoa** tem **uma conta** (um e-mail) e pode ter **vários vínculos**. Ex.: coordenador dos Coroinhas que também é liderança de uma comunidade, ou alguém que é Leitor e Ministro.

---

## 4. Requisitos funcionais

### 4.1 Autenticação e convites

| ID | Requisito |
|---|---|
| RF-01 | Login com e-mail e senha. |
| RF-02 | Login e cadastro com conta Google (para coordenadores, lideranças, servidores e responsáveis). |
| RF-03 | Recuperação de senha por e-mail. |
| RF-04 | **Cadastro aberto:** qualquer pessoa cria a conta. Na primeira entrada ela escolhe entre **Criar minha paróquia** (vira Admin dela) e **Fui convidado** (entra como coordenador, liderança, servidor ou responsável). |
| RF-04a | Para entrar numa paróquia que já existe é preciso um **convite**, enviado por e-mail com link de uso único. Quem cria a conta sem abrir o link encontra, em "Fui convidado", os convites enviados para o seu e-mail. |
| RF-05 | O convite guarda quem convidou, o papel, a pastoral, a paróquia e a comunidade. Esses campos chegam **preenchidos e travados** no formulário. |
| RF-06 | O convite expira (sugestão: 7 dias) e pode ser **reenviado** ou **cancelado** por quem convidou. |
| RF-07 | O e-mail do formulário vem do convite. Se o convidado usar Google, o e-mail da conta Google deve ser o mesmo do convite. |
| RF-08 | Se o e-mail convidado já tem conta, o convite apenas adiciona um novo vínculo (não cria conta nova). |
| RF-09 | **Apagar a própria conta**, pelo app, com confirmação e sem volta. Saem o login, o perfil, os vínculos e os convites enviados e recebidos. O cadastro de servidor (próprio ou de dependente) **nunca é apagado** e continua na paróquia; nome e telefone do responsável ficam como contato. Se **nenhuma outra conta** tiver acesso a ele, é **desativado** (RF-63); havendo outro responsável com conta, continua ativo. A tela diz antes quais serão desativados e quais continuam. A ficha avisa a equipe que a conta ligada foi apagada, e a equipe pode reativar (inclusive de menor). As regras do último Admin e da última pessoa são avaliadas antes da desativação. O único Admin de uma paróquia com mais gente precisa convidar outro antes; a última pessoa apaga a paróquia junto (RF-27a), depois de um aviso. A conta Master não é apagada pelo app. |

### 4.2 Conta Master

| ID | Requisito |
|---|---|
| RF-10 | A conta Master é marcada na instalação do sistema. |
| RF-11 | O Master **não aprova** contas nem paróquias. |
| RF-12 | O Master pode convidar um **Admin** para uma paróquia (ex.: quem administrava perdeu o acesso à conta). |
| RF-13 | O Master pode listar, desativar e reativar qualquer conta. |
| RF-14 | O Master vê a lista de paróquias e pode corrigir os dados delas quando pedirem suporte. |

### 4.3 Coordenador

**Cadastro (via convite):** nome completo, senha (ou Google), pastoral *(vem do convite)*, data de nascimento, telefone, e-mail *(vem do convite)*.

| ID | Requisito |
|---|---|
| RF-20 | O coordenador entra na paróquia pelo **convite** de um Admin ou de outro coordenador da mesma pastoral. |
| RF-23 | Coordenadores convidam e removem **outros coordenadores** da mesma pastoral e paróquia. Admins fazem o mesmo em qualquer pastoral. |
| RF-24 | Coordenadores (da sua pastoral) e Admins convidam e removem **lideranças** para as comunidades da paróquia. |
| RF-25 | Um coordenador pode ser também liderança de uma comunidade. |
| RF-26 | Um coordenador pode **sair da paróquia** e volta por convite. Quem sai pode criar outra paróquia quando quiser. |
| RF-27 | Admins e coordenadores editam dados da paróquia e adicionam/editam/desativam comunidades. |
| RF-27a | Quando a **última pessoa** sai, a paróquia é **apagada** com tudo o que é dela, depois de um aviso. Enquanto houver outra pessoa na equipe ou servidor de outra família, o último Admin precisa convidar outro Admin antes de sair. |
| RF-28 | Todos os coordenadores de uma pastoral têm as **mesmas permissões**. O título "Principal" é só informativo. |

### 4.4 Admin de Paróquia

| ID | Requisito |
|---|---|
| RF-29 | Quem cria a paróquia vira **Admin** dela. Admins convidam e removem coordenadores, lideranças, servidores e **outros Admins**. A paróquia tem sempre pelo menos um Admin: o último não pode sair. |
| RF-30 | Vê as escalas de **todas as pastorais** das suas paróquias. |
| RF-31 | Cria, edita e exclui missas (CRUD de celebrações). |
| RF-32 | Cria e edita escalas de qualquer pastoral. |

### 4.5 Paróquia e comunidades

**Cadastro:** nome, estado, cidade, Matriz, outras comunidades (opcional), bairro, diocese, forania e logo (opcionais) e a pastoral que a pessoa coordena, se coordenar alguma.

| ID | Requisito |
|---|---|
| RF-40 | **Qualquer pessoa com conta** cria uma paróquia, sem convite nem aprovação. Nomes iguais são permitidos. A tela lembra: se a paróquia já usa o app, é melhor pedir um convite, porque paróquias não se juntam depois. |
| RF-42 | Estado e cidade vêm de lista (API de localidades do IBGE); bairro é texto livre. |
| RF-43 | Diocese e forania são texto livre e opcionais. |
| RF-44 | A paróquia é criada com ao menos uma comunidade: a **Matriz**, criada automaticamente. |
| RF-45 | Comunidades têm **nome**, **sigla** (2–4 letras, única na paróquia, ex.: `NSF`, `SJO`) e endereço opcional. Podem ser desativadas (não excluídas, para manter histórico). |
| RF-46 | Os dados de uma paróquia só são vistos por quem faz parte dela (e pelo Master, para suporte). Não há busca de paróquias. |
| RF-47 | Logo da paróquia e da pastoral aparecem no cabeçalho da escala exportada. |

### 4.6 Liderança de comunidade

**Convite:** o coordenador informa e-mail e comunidade.
**Cadastro:** nome completo, senha (ou Google), data de nascimento, pastoral *(vem do convite)*, comunidade *(vem do convite)*, telefone, e-mail *(vem do convite)*.

| ID | Requisito |
|---|---|
| RF-50 | A liderança gerencia servidores, missas e escalas da **sua comunidade** e da **sua pastoral**. |
| RF-51 | A liderança pode se **desvincular** da comunidade. Fica sem vínculo até um coordenador convidá-la de novo. |

### 4.7 Servidores do Altar

**Convite:** coordenador ou liderança informa a comunidade e o e-mail do **responsável** ou do **próprio servidor** (se for maior de idade).

**Sem convite (só maiores de 18 anos):** Admin, coordenação da pastoral e liderança da comunidade também cadastram o servidor adulto direto na lista (RF-65b). Menores entram apenas por convite.

**Cadastro:**

- **Foto de perfil** (opcional)
- Nome completo
- **Nome de exibição** ("Nome na escala") — **nome e sobrenome** (ex.: "Pedro Lopes", "Pedro Godoy"), sem duplicar outro servidor da paróquia (ver RF-68)
- **Comunidade de origem** *(vem do convite)*
- **Outras comunidades onde pode servir** (seleção múltipla entre as comunidades da paróquia)
- Pastoral *(vem do convite)*
- Data de nascimento
- **Cargo** (pastoral dos Coroinhas e Cerimoniários): Coroinha ou Cerimoniário — escolhido pelo servidor; a coordenação pode corrigir depois
- **Disponibilidade semanal**: para cada dia (domingo a sábado), turnos **Manhã**, **Meio-dia** e **Noite**
- Telefone do servidor (opcional para menores)
- Responsáveis: nome e telefone, um ou mais — **obrigatório para menores de 18 anos**; para adultos, contato de emergência opcional

**Não** faz parte do cadastro do servidor: as **habilidades**. Elas são preenchidas depois pela coordenação, liderança ou Admin.

| ID | Requisito |
|---|---|
| RF-60 | Cadastro e login também via Google. |
| RF-61 | **Quem faz login:** o responsável ou o próprio servidor. Um responsável pode gerenciar **vários dependentes** (ex.: irmãos coroinhas). Servidor adulto tem a própria conta. |
| RF-62 | **Habilidades** são definidas e editadas **só** por coordenadores, lideranças e Admins de Paróquia, depois que o servidor conclui o cadastro. O **cargo** é escolhido pelo servidor e pode ser corrigido por eles. Servidores recém-cadastrados sem habilidades aparecem numa lista "Aguardando habilidades" para quem gerencia. |
| RF-62a | Comunidades onde pode servir e disponibilidade podem ser editadas pelo servidor/responsável e por coordenação/liderança. |
| RF-67 | **Foto de perfil:** opcional, enviada no cadastro ou depois pelo servidor/responsável (trocar ou remover a qualquer momento). Sem foto, o sistema mostra as **iniciais** do nome (ex.: "LS"). A foto só é visível para usuários logados da mesma paróquia, e foto de menor exige o consentimento do responsável (LGPD). A imagem é reduzida e recortada em quadrado no envio. |
| RF-68 | **Nome na escala sem ambiguidade:** o campo pede **nome e sobrenome** (pelo menos duas palavras) e sugere um a partir do nome completo (ex.: "Lucas Silva"). Ao digitar, o sistema verifica se já existe servidor da mesma pastoral na paróquia com o mesmo nome na escala (ignorando acentos e maiúsculas). Se existir, mostra um alerta e não deixa continuar até o nome ficar diferente. Coordenação e liderança também podem editar o nome na escala. |
| RF-66 | **Funções de cerimoniário** (Cerimoniário Principal, Aux. Ambão, Aux. Credência, Aux. Coroinhas) só podem ser atribuídas a quem tem cargo **Cerimoniário**. O cerimoniário pode receber também qualquer função de coroinha. Se o cargo mudar para Coroinha, as funções de cerimoniário são removidas na mesma gravação, com aviso na tela; sem nenhuma outra habilidade, o servidor volta para "Aguardando habilidades". |
| RF-63 | Servidor pode ser desativado (afastado) sem perder o histórico de escalas, e reativado depois. Só quem gerencia o servidor (Admin, coordenação da pastoral, liderança da comunidade de origem) faz isso, com confirmação. Desativado, ele sai da lista de ativos (há uma lista à parte), deixa de contar como pessoa da paróquia (RF-27a) e o responsável só vê o aviso de cadastro desativado. O sistema também desativa o cadastro quando a única conta com acesso a ele é apagada (RF-09). |
| RF-64 | Cada pastoral tem uma lista padrão de habilidades, e o coordenador pode **adicionar habilidades extras** para a sua paróquia. |
| RF-65 | Ao registrar dados de menor, o sistema registra o **consentimento do responsável** (LGPD). Cada responsável autoriza por si: se uma correção da data de nascimento tornar o servidor menor, quem tem conta autoriza ao abrir a edição. A equipe não consente por ninguém: responsável informado por ela entra sem autorização, e a ficha avisa que falta. |
| RF-65a | Pela ficha, não se remove responsável que **tem conta** ligada ao servidor; o nome e o telefone podem ser corrigidos. Quem **não tem conta** pode ser removido, mesmo já tendo consentido (a autorização dessa pessoa sai junto), desde que um servidor menor continue com pelo menos um responsável (RN-08). |
| RF-65b | **Cadastro direto pela equipe, só para maiores de 18 anos:** quem gerencia a comunidade (Admin, coordenação da pastoral, liderança da própria comunidade) cadastra um servidor adulto sem convite, em comunidade ativa. O servidor nasce sem conta e sem habilidades ("Aguardando habilidades"), com contatos de emergência opcionais. Menor é recusado: entra por convite, com a autorização do responsável. Um cadastro sem responsável com conta ou autorização também não pode ter a data corrigida para menor. **Ainda não é possível** ligar depois uma conta a esse cadastro: um convite de servidor cria um cadastro novo. |

**Habilidades padrão:**

| Pastoral | Habilidades |
|---|---|
| Coroinhas e Cerimoniários — funções de coroinha | Librífero, Cruciferário, Ceroferário, Credência, Sino, Turiferário, Naviculário |
| Coroinhas e Cerimoniários — funções de cerimoniário | Cerimoniário Principal, Aux. Ambão, Aux. Credência, Aux. Coroinhas |
| Leitores | Comentarista, 1ª Leitura, Salmista, 2ª Leitura, Preces |
| Ministros | Distribuição da Comunhão, Exposição do Santíssimo, Comunhão aos Enfermos |
| Pascom | Fotografia, Transmissão/Filmagem, Redes Sociais, Projeção/Som |

### 4.8 Missas (celebrações)

| ID | Requisito |
|---|---|
| RF-70 | Admins, coordenadores e lideranças cadastram missas com: comunidade, data, horário, **título/celebração** (opcional; ex.: "2º Domingo do Advento", "Missa da Graça", "Tríduo de Guadalupe", "Solenidade – Natal do Senhor"), tipo (dominical, semanal, solenidade, festa, devoção, especial), **Todos de Vestes** (sim/não) e observação. Só em comunidade ativa. Missa nova ou mudança de data só de hoje em diante, até dois anos à frente; uma missa que já passou ainda pode ser corrigida. |
| RF-71 | O dia da semana é calculado; para missa de sábado à tarde/noite (a partir do meio-dia) o sistema sugere o título "Sábado (Vésperas do Domingo)". |
| RF-72 | Liderança só cadastra e altera missas na sua comunidade, mas vê as da paróquia toda. Coordenadores de qualquer pastoral alteram as de qualquer comunidade. |
| RF-73 | **Missas recorrentes:** cadastrar uma vez "toda terça às 19h na Matriz — Missa da Graça", com início e fim opcional, e o sistema gera as datas até o último dia do mês que está **12 meses à frente** (o limite avança a cada mês). Alterar ou cancelar uma data sem mexer nas outras. Editar ou encerrar a recorrente muda só as datas **futuras** que não foram alteradas nem canceladas à mão e que não têm escala; o passado nunca muda. Uma data alterada ou cancelada não é recriada. |
| RF-74 | A missa é **única para todas as pastorais**: cada pastoral monta a sua escala dentro da mesma missa. Ao cadastrar (ou mudar de comunidade, data ou horário), o sistema avisa se já existe missa na mesma comunidade e horário e deixa continuar. |
| RF-75 | Cancelar uma missa avisa os servidores já escalados. *(O aviso entra com a montagem da escala.)* |
| RF-76 | **Cancelar, restaurar e excluir:** cancelar e restaurar pedem confirmação; a missa cancelada continua na lista, identificada. Só a missa avulsa sem escala pode ser excluída (RN-12); a data de uma recorrente é cancelada. |

### 4.9 Escalas

| ID | Requisito |
|---|---|
| RF-80 | Para cada missa e pastoral, montar a escala: lista de **servidor → uma ou mais funções** (ex.: "Samuel — Cruciferário / Sino"). |
| RF-81 | Ao escolher servidores, o sistema mostra primeiro quem: tem a habilidade, pode servir naquela comunidade (origem ou outras comunidades) e está **disponível** naquele dia/turno. Dá para ignorar o filtro. |
| RF-82 | O mesmo servidor não pode aparecer duas vezes na mesma escala (junta as funções). Aviso se estiver em outra missa no mesmo horário. |
| RF-83 | **Escala atribuída a grupo:** em vez de uma lista, a escala pode indicar um grupo responsável (ex.: "Seminaristas") com texto livre. |
| RF-84 | **Todos de Vestes:** por padrão, **todos os servidores ativos da pastoral na paróquia** (todas as comunidades) são convocados; quem monta pode desmarcar comunidades (a dispensa vale por missa **e pastoral**). Eles recebem a missa em "Minhas próximas missas" com a indicação "presença — de vestes"; os que têm função aparecem com a função. |
| RF-85 | **Cada comunidade monta a sua escala:** a liderança da comunidade monta as missas dela (podendo chamar servidores de outras comunidades que aceitam servir ali). Coordenadores podem montar/editar qualquer comunidade. |
| RF-86 | **Escala paroquial do mês:** cada comunidade prepara o seu mês e marca como **pronta**. A escala paroquial só pode ser **publicada** para os servidores quando **todas as comunidades ativas com missas no mês estiverem prontas**; uma comunidade desativada não conta, mesmo que ainda tenha missas. Quem publica: coordenador ou Admin de Paróquia. Ajustes depois de publicada avisam só os servidores afetados. Servidores só veem o que está publicado. |
| RF-86a | Estados da escala de cada comunidade no mês: **não iniciada**, **em andamento**, **pronta**. A liderança pode reabrir uma escala pronta enquanto a paroquial não for publicada. |
| RF-86b | **Painel de andamento do mês:** coordenadores, Admins e lideranças veem, para cada comunidade, o estado da escala, quantas missas já estão preenchidas e quais faltam — para saber **qual comunidade está travando** a escala paroquial (ex.: a Matriz atrasou). |
| RF-86c | Coordenadores, Admins e lideranças podem **abrir e ver as escalas (rascunho) de todas as comunidades** antes da publicação. Só editam as que têm permissão. |
| RF-86d | O painel também mostra **conflitos entre comunidades** antes de publicar: servidor escalado em duas comunidades no mesmo horário ou acima do equilíbrio esperado. |
| RF-86e | Coordenadores e Admins podem **solicitar** à comunidade atrasada que conclua a escala (botão "Solicitar": e-mail de lembrete para as lideranças dela). |
| RF-87 | **Visualização no sistema** no formato da escala usada hoje: o mês da paróquia inteira, juntando todas as comunidades, agrupado por missa (data, hora, dia da semana, título, comunidade, destaque "TODOS DE VESTES"), com servidor "Nome (SIGLA)" e função(ões). Filtros: mês, comunidade, pastoral, servidor. |
| RF-88 | Servidor (ou responsável) vê as próprias escalas na tela inicial ("Minhas próximas missas"), a **escala completa do mês** e as **escalas de meses anteriores**. |
| RF-89 | Exportar a escala do mês como **PDF** (cabeçalho com logos, paróquia, pastoral e mês) e como **imagem** para o WhatsApp. |
| RF-90 | **Resumo do servidor:** quantas vezes serviu no total e **em cada função**, por período (padrão: **últimos 12 meses**; também mês e trimestre), considerando só as funções que ele sabe fazer. Visível para o servidor/responsável e para quem monta a escala. |
| RF-91 | **Equilíbrio na montagem:** ao escolher quem vai numa função, a lista mostra, para cada candidato, quantas vezes já fez **aquela função nos últimos 12 meses** e em **quantas missas já está escalado no mês** sendo montado (qualquer função, todas as comunidades). A tela traz uma nota explicando cada coluna. Ordena primeiro quem fez menos a função e está menos escalado — evitando que o mesmo servidor seja sempre Cerimoniário Principal ou fique com muitas missas enquanto outros têm uma só. |
| RF-91a | **Ordem por comunidade:** a lista de candidatos vem em dois grupos — primeiro os servidores cuja **comunidade de origem é a da missa** (ex.: missa na Matriz → servidores NSF), depois os de **outras comunidades** que aceitam servir ali. Dentro de cada grupo vale a ordem de equilíbrio do RF-91. |
| RF-92 | Painel de equilíbrio para coordenadores/lideranças: tabela servidor × função com as contagens do período, destacando quem está servindo muito ou pouco. |
| RF-93 | Quantidade de servidores por função varia por tipo de missa (semana: 3–5; solenidade: 7–13). Modelo de escala por tipo de missa fica para a fase 2. |
| RF-94 | **Confirmar presença em missa Todos de Vestes:** o servidor/responsável confirma se vai (todos devem ir paramentados, mesmo sem função). Quem monta vê a lista de confirmados. |
| RF-95 | **Avisar que não pode ir:** em uma missa em que está escalado, o servidor/responsável marca ausência com motivo opcional. A liderança da comunidade é avisada por e-mail e a função aparece como **vaga** na escala até alguém ser escalado. |
| RF-96 | **Pedir troca:** o servidor pede para sair de uma missa e pode indicar um substituto (que tenha a habilidade). A liderança da comunidade aprova ou recusa; ao aprovar, a escala é atualizada e os envolvidos são avisados. |

#### Como a escala funciona

As entregas até aqui cobrem montar, marcar como pronta, publicar e ver, o PDF e a imagem do mês (RF-89, RF-100) e o calendário (RF-103), descritos em 4.10. Ainda faltam: e-mails (inclusive o botão "Solicitar", RF-86e) e lembretes; depois, confirmar presença, avisar ausência, pedir troca, o resumo do servidor (RF-90) e o painel de equilíbrio (RF-92).

- **Pronta:** enquanto a paroquial não for publicada, a comunidade pronta só muda depois de reaberta. Depois de publicada, as mudanças são feitas direto e aparecem na hora; não se reabre. É possível marcar como pronta com missas sem escala (a tela avisa quantas).
- **Missa que muda:** missa criada, restaurada ou com data, horário ou comunidade alterados devolve a comunidade daquele mês de **pronta** para **em andamento**, com o aviso "conferir". Quem já estava escalado continua, e o mês publicado continua publicado. Cancelar não muda o estado; missa cancelada não conta como faltante e sai dos conflitos.
- **Publicar:** exige todas as comunidades ativas com missas no mês prontas e as datas recorrentes do mês todas geradas. Vagas e missas sem escala não impedem; a confirmação mostra quantas há.
- **Cadastro desativado:** continua nas escalas passadas. Nas futuras, a linha vira **vaga**: a equipe vê de quem era e os servidores veem só "Vaga".
- **Contagens do RF-91:** "12 meses" são os 12 meses que terminam no mês da missa, contando o que já está montado (inclusive rascunhos), sem contar a própria missa nem as canceladas. "No mês" são as outras missas daquele mês em que a pessoa já está. **Mesmo horário** (RF-82) é o mesmo dia e hora de início.
- **Turnos (RF-81):** ⏳ manhã até 10h59, meio-dia das 11h às 14h59 e noite a partir das 15h.
- **Duas pessoas na mesma escala:** cada gravação confere se a escala ainda é a que a pessoa está vendo; se outra mudou, a gravação é recusada e a tela recarrega.

### 4.10 Avisos e calendário

| ID | Requisito |
|---|---|
| RF-100 | Exportar a escala do mês em **PDF/imagem** para postar no grupo de WhatsApp (ver RF-89). |
| RF-101 | **E-mail ao publicar:** cada servidor (ou responsável) recebe por e-mail as próprias missas do mês publicado, incluindo as missas Todos de Vestes. |
| RF-102 | **E-mail de mudança:** quem é incluído, removido ou tem a função alterada depois da publicação recebe aviso. |
| RF-103 | **Adicionar ao calendário:** botão por missa e link de assinatura (`.ics`) com as próprias missas, para Google Agenda / calendário do celular. |
| RF-104 | Notificações push (PWA) e lembrete na véspera ficam para a fase 2. |
| RF-105 | **Lembrete mensal para preparar a escala:** todo **dia 20** (ex.: 20/11), coordenadores e Admins de Paróquia recebem um e-mail lembrando de preparar a escala do **mês seguinte** (dezembro), com link para o painel de andamento. As lideranças também recebem, já que cada comunidade monta a sua. |
| RF-106 | O dia do lembrete é **configurável por paróquia** (padrão: 20). |
| RF-107 | **Novos lembretes:** a partir do lembrete, quem ainda não marcou a escala da comunidade como pronta recebe novos avisos (sugestão: dias 25 e 28). Coordenadores e Admins recebem um resumo de quais comunidades estão atrasadas. |
| RF-108 | O lembrete também aparece como aviso no topo do painel ("Escala de dezembro: 2 de 7 comunidades prontas"). |

#### PDF e imagem do mês (RF-89, RF-100)

- **Onde e quem:** em `/schedule`, quando o mês está **publicado**, para quem já o vê (equipe, servidor ou responsável). O servidor do site confere a sessão e o acesso antes de gerar. O filtro de comunidade vale no arquivo; o de servidor, não.
- **Conteúdo:** paróquia, forania (se houver), pastoral e mês/ano; por missa, data, dia da semana, hora, título, comunidade, "Todos de Vestes" (com as comunidades dispensadas), "Nome (SIGLA)" e funções, grupo em texto livre. **Sem logos:** o cadastro ainda não guarda imagem da paróquia. Missa cancelada aparece marcada, sem nomes.
- **Privacidade:** só nome de exibição, sigla e função. Cadastro desativado em missa futura sai como "Vaga", com a função que falta e sem o nome, mesmo quando quem exporta é da equipe.
- **Formatos:** PDF em A4, com texto selecionável e número de página; imagens de 1080 px de largura, divididas quando o mês não cabe numa só (um mês com 40 missas cheias dá cerca de 8). Emojis e letras fora do alfabeto latino são retirados.
- **No celular** abre o compartilhamento do aparelho; se o navegador não permitir, e no computador, o arquivo é baixado.

#### Calendário (RF-103)

- **Por missa:** "Adicionar ao calendário" em "Minhas próximas missas" baixa o `.ics` daquela missa.
- **Link de assinatura** (`/calendar`): um por conta, com as missas da própria pessoa e dos dependentes, só de meses publicados, desde 30 dias atrás. Gerar outro invalida o anterior; desligar ou apagar a conta apaga. O link aparece só quando é gerado, porque o banco guarda apenas o hash do token. **Quem tiver o link vê essas missas**, sem login.
- **Evento:** função (ou "Todos de Vestes") e título da missa, comunidade como local, nome do dependente. Sem dados de outras pessoas. Missa alterada atualiza o mesmo evento; cancelada continua no calendário, marcada como cancelada. Quem sai da escala deixa de ver o evento quando o calendário atualiza (o intervalo é decidido pelo aplicativo e pode passar de um dia).
- **Duração:** ⏳ a missa não tem duração cadastrada; o evento dura **1 hora**.

### 4.11 Visibilidade por papel

| Ação | Master | Admin Paróquia | Coordenador | Liderança | Servidor / Responsável |
|---|:-:|:-:|:-:|:-:|:-:|
| Convidar/remover coordenador | — | ✅ | ✅ mesma pastoral | — | — |
| Convidar Admin de Paróquia | ✅ suporte | ✅ | — | — | — |
| Criar uma paróquia | ✅ | ✅ | ✅ | ✅ | ✅ |
| Editar paróquia e comunidades | ✅ suporte | ✅ | ✅ | — | — |
| Convidar/remover liderança | — | ✅ | ✅ pastoral | — | — |
| Convidar servidor | — | ✅ | ✅ pastoral | ✅ comunidade | — |
| Cadastrar servidor adulto direto, sem convite | — | ✅ | ✅ pastoral | ✅ comunidade | — |
| Ver o cadastro de missas da paróquia | — | ✅ | ✅ | ✅ | — |
| CRUD de missas | — | ✅ | ✅ | ✅ comunidade | — |
| Criar/editar escala | — | ✅ | ✅ pastoral | ✅ pastoral + comunidade | — |
| Ver escalas (mês atual e anteriores) | — | ✅ todas | ✅ pastoral | ✅ pastoral | ✅ publicadas da pastoral |
| Ver rascunhos e andamento de todas as comunidades | — | ✅ | ✅ pastoral | ✅ pastoral | — |
| Marcar escala da comunidade como pronta | — | ✅ | ✅ | ✅ comunidade | — |
| Publicar escala paroquial do mês | — | ✅ | ✅ pastoral | — | — |
| Ver resumo/estatísticas por função | — | ✅ | ✅ | ✅ | ✅ próprio / dependentes |
| Editar dados do servidor (nome, nascimento, telefone, responsáveis, comunidades e disponibilidade) | — | ✅ | ✅ pastoral | ✅ comunidade | ✅ próprios / dependentes |
| Desativar e reativar servidor | — | ✅ | ✅ pastoral | ✅ comunidade | — |
| Definir habilidades e corrigir cargo do servidor | — | ✅ | ✅ pastoral | ✅ comunidade | — |
| Confirmar presença / avisar ausência / pedir troca | — | — | — | — | ✅ própria / dependentes |
| Aprovar troca | — | ✅ | ✅ | ✅ comunidade | — |

---

## 5. Regras de negócio

| ID | Regra |
|---|---|
| RN-01 | Cada vínculo de coordenador ou liderança tem **uma pastoral**; a pessoa pode ter vários vínculos. |
| RN-02 | A mesma pessoa pode ter vínculos em mais de uma paróquia, inclusive coordenando a mesma pastoral. |
| RN-03 | Quem sai de uma paróquia só volta por convite. |
| RN-03a | A escala paroquial do mês (por pastoral) só é publicada quando todas as comunidades ativas com missas naquele mês estão com a escala **pronta**. |
| RN-04 | Liderança que se desvincula fica sem vínculo; só volta por convite de um coordenador ou Admin. |
| RN-05 | O último coordenador de uma pastoral pode sair; a pastoral aparece "sem coordenação" na página da paróquia para o Admin convidar outro. Lideranças continuam trabalhando. |
| RN-06 | Toda paróquia tem pelo menos um Admin ativo. |
| RN-07 | Convite é de uso único, expira e fica preso ao e-mail convidado. |
| RN-08 | Servidor menor de 18 anos precisa de pelo menos um responsável: o cadastro por convite exige, o cadastro direto não aceita menor e o último responsável não pode ser removido. |
| RN-09 | Na escala, o servidor deve pertencer à pastoral da escala e à paróquia (de qualquer comunidade dela). |
| RN-10 | Um servidor aparece no máximo uma vez por escala; funções acumuladas ficam na mesma linha. |
| RN-11 | A sigla da comunidade é única dentro da paróquia. |
| RN-11a | O nome na escala do servidor tem nome e sobrenome e é único por pastoral dentro da paróquia. |
| RN-12 | Nada é excluído de verdade quando tem histórico (servidor, comunidade, missa com escala — escala esvaziada não conta): usa-se desativação (ou cancelamento, no caso da missa; a avulsa sem escala pode ser excluída). As exceções são a paróquia sem ninguém (RF-27a) e a própria conta (RF-09): o que ela criou continua, sem autor. |
| RN-13 | Toda ação de vincular/desvincular/remover/aprovar fica registrada (quem, quando). |

---

## 6. Requisitos não funcionais

| ID | Requisito |
|---|---|
| RNF-01 | **Mobile-first**: tudo deve funcionar bem em telas a partir de 360 px. A visão mensal da escala precisa ser legível no celular (cartões por missa, não tabela larga). |
| RNF-02 | **PWA**: instalável na tela inicial; notificações push na fase 2. |
| RNF-03 | **LGPD**: há dados de menores. Coletar só o necessário, registrar o consentimento do responsável, permitir exclusão/anonimização a pedido. |
| RNF-03a | **Antes de abrir ao público:** termos de uso e política de privacidade, confirmação de e-mail ligada, proteção contra robôs no cadastro e limite de convites por paróquia. |
| RNF-04 | Senhas com hash forte (bcrypt/argon2); links de convite com token aleatório e só o hash salvo no banco. |
| RNF-05 | Controle de acesso no **servidor** (back-end), nunca só na interface. |
| RNF-06 | E-mails transacionais por um provedor com plano gratuito (ex.: Resend). Envios em lote (publicação do mês) respeitam o limite diário do plano. |
| RNF-07 | **Custo zero no começo** (planos gratuitos); só passa a pagar se crescer. O plano gratuito da Vercel não permite uso comercial: ao começar a cobrar, é preciso mudar de plano. |
| RNF-08 | Backup periódico do banco. Como o plano gratuito do Supabase tem backup limitado, fazer um dump agendado (ex.: GitHub Actions) e guardar fora do Supabase. |
| RNF-10 | O plano gratuito do Supabase pausa projetos parados por alguns dias. Com uso semanal isso não deve acontecer, mas vale um "ping" agendado como garantia. |
| RNF-09 | Interface em português, acessível (contraste, tamanho de fonte, botões grandes para uso no celular). |

### Decisões técnicas

| Item | Decisão |
|---|---|
| Front-end + back-end | **Next.js** (App Router, TypeScript), interface mobile-first, PWA |
| Banco, login e permissões | **Supabase**: Postgres, Supabase Auth (e-mail/senha + Google), **Row Level Security** para garantir no banco quem vê o quê |
| Hospedagem | Vercel (plano gratuito) + Supabase (plano gratuito) |
| E-mail | Provedor com plano gratuito (ex.: Resend) |
| Estado/cidade | API de localidades do IBGE |
| Dioceses | Texto livre e opcional |
| PDF/imagem da escala | Gerado no servidor a partir da mesma visão do mês: `pdfkit` para o PDF, `next/og` para a imagem, fonte Inter no repositório |
| Fotos de perfil | Supabase Storage, bucket privado com acesso só para membros da paróquia |
| Lembretes agendados | Tarefa diária (Vercel Cron ou `pg_cron` do Supabase) que verifica o dia de lembrete de cada paróquia e envia os e-mails |

---

## 7. Modelo de dados

Os nomes no código (tabelas, colunas, valores) ficam **em inglês**; a tabela abaixo liga cada termo do domínio ao nome usado no banco. O esquema completo está em `supabase/migrations/`.

| Domínio (português) | Código (inglês) |
|---|---|
| Usuário / perfil | `profile` |
| Vínculo | `membership` (`role`: `PARISH_ADMIN`, `COORDINATOR`, `COMMUNITY_LEADER`) |
| Pastoral | `ministry`: `ALTAR_SERVERS` (Coroinhas e Cerimoniários), `LECTORS` (Leitores), `MINISTERS` (Ministros), `COMMUNICATIONS` (Pascom) |
| Paróquia (a organização) | `parish` |
| Comunidade / Matriz / sigla | `community` / `is_main_church` / `abbreviation` |
| Diocese / forania | `parish.diocese` / `parish.deanery` |
| Convite | `invitation` |
| Servidor | `altar_server` (`display_name` = nome na escala; `home_community_id` = comunidade de origem) |
| Cargo: Coroinha / Cerimoniário | `altar_server.role`: `SERVER` / `MASTER_OF_CEREMONIES` |
| Responsável | `guardian` |
| Outras comunidades onde pode servir | `altar_server_community` |
| Disponibilidade / turno | `availability` / `shift`: `MORNING`, `MIDDAY`, `EVENING` |
| Habilidade / função | `skill` (`master_of_ceremonies_only` = só cerimoniário) e `altar_server_skill` |
| Missa recorrente | `mass_recurrence` (`starts_on`/`ends_on` = início e fim; `generated_until` = até onde as datas já foram geradas) |
| Celebração / missa | `mass` (`all_vested` = Todos de Vestes; `canceled` = cancelada; `recurrence_date` = data prevista pela recorrência; `edited` = alterada à mão) |
| Comunidade dispensada do Todos de Vestes (por missa e pastoral) | `mass_excused_community` |
| Escala / linha da escala / funções na linha | `roster` / `roster_entry` / `roster_entry_skill` |
| Presença (Todos de Vestes) | `attendance` |
| Pedido de troca | `swap_request` |
| Escala da comunidade no mês | `community_month_roster` |
| Escala paroquial do mês | `parish_month_roster` |
| Link de assinatura do calendário (só o hash do token) | `calendar_feed` |
| Auditoria | `audit_log` |

```mermaid
erDiagram
    PROFILE ||--o{ MEMBERSHIP : has
    PARISH ||--o{ MEMBERSHIP : ""
    COMMUNITY |o--o{ MEMBERSHIP : ""
    PARISH ||--|{ COMMUNITY : has
    COMMUNITY ||--o{ ALTAR_SERVER : "home community"
    ALTAR_SERVER }o--o{ COMMUNITY : "can serve at"
    ALTAR_SERVER ||--o{ AVAILABILITY : has
    PROFILE |o--o{ ALTAR_SERVER : "self or guardian"
    ALTAR_SERVER ||--o{ GUARDIAN : ""
    ALTAR_SERVER }o--o{ SKILL : knows
    COMMUNITY ||--o{ MASS : hosts
    MASS_RECURRENCE |o--o{ MASS : generates
    MASS ||--o{ ROSTER : "one per ministry"
    ROSTER ||--o{ ROSTER_ENTRY : has
    ROSTER_ENTRY }o--|| ALTAR_SERVER : ""
    ROSTER_ENTRY }o--|{ SKILL : "roles"
    PROFILE ||--o{ INVITATION : sends
    MASS ||--o{ ATTENDANCE : "all vested"
    ATTENDANCE }o--|| ALTAR_SERVER : ""
    ROSTER_ENTRY ||--o{ SWAP_REQUEST : ""

    PROFILE {
        uuid id
        string name
        string email
        string phone
        date birth_date
        bool is_master
        bool active
    }
    MEMBERSHIP {
        uuid id
        enum role
        enum ministry
        uuid parish_id
        uuid community_id
        bool is_lead
        enum status
        timestamp started_at
        timestamp ended_at
    }
    PARISH {
        uuid id
        string name
        string state
        string city
        string neighborhood
        string diocese
        string deanery
        string logo_path
        int roster_reminder_day
    }
    COMMUNITY {
        uuid id
        string name
        string abbreviation
        string address
        bool is_main_church
        bool active
    }
    ALTAR_SERVER {
        uuid id
        string full_name
        string display_name
        string photo_path
        date birth_date
        string phone
        enum ministry
        enum role
        bool active
    }
    AVAILABILITY {
        smallint weekday
        enum shift
    }
    GUARDIAN {
        uuid id
        string name
        string phone
        string relationship
        timestamp consent_at
    }
    SKILL {
        uuid id
        enum ministry
        string name
        int sort_order
        bool master_of_ceremonies_only
        uuid parish_id
    }
    MASS_RECURRENCE {
        uuid id
        smallint weekday
        time start_time
        string title
        enum mass_type
        bool all_vested
        date starts_on
        date ends_on
        date generated_until
    }
    MASS {
        uuid id
        timestamp starts_at
        date recurrence_date
        string title
        enum mass_type
        bool all_vested
        string notes
        bool canceled
        bool edited
    }
    ROSTER {
        uuid id
        enum ministry
        string assigned_group
        uuid revision
    }
    COMMUNITY_MONTH_ROSTER {
        uuid community_id
        enum ministry
        date month
        enum status
        bool needs_review
        uuid updated_by
    }
    PARISH_MONTH_ROSTER {
        uuid parish_id
        enum ministry
        date month
        enum status
        timestamp published_at
        uuid published_by
    }
    ROSTER_ENTRY {
        uuid id
        int sort_order
        enum status
        string absence_reason
    }
    ATTENDANCE {
        uuid id
        enum status
        timestamp responded_at
    }
    SWAP_REQUEST {
        uuid id
        uuid suggested_substitute_id
        enum status
        uuid decided_by
    }
    INVITATION {
        uuid id
        string email
        enum role
        enum ministry
        string token_hash
        timestamp expires_at
        enum status
    }
```

- `membership.is_lead` é só o título "Principal". Admin de Paróquia não tem `ministry`; liderança sempre tem `community_id`.
- Missas são gravadas só por RPC. Data e hora são as do fuso `America/Sao_Paulo`. `recurrence_date` é única por recorrência e não muda quando a data ou o horário são alterados: por isso a geração não recria o que foi mexido. A geração não depende de tarefa agendada: ao abrir o mês, se faltam datas até o limite, a tela pede ao servidor para completá-las antes de mostrar a lista.
- `skill.parish_id` nulo = habilidade padrão do sistema; preenchido = habilidade extra da paróquia. `sort_order` define a ordem na escala (Cerimoniário Principal primeiro, Naviculário por último).
- `roster_entry.status`: `ASSIGNED`, `ABSENCE_REPORTED`, `SWAP_REQUESTED`. `attendance.status`: `PENDING`, `CONFIRMED`, `DECLINED`.
- `roster.assigned_group` preenchido (ex.: "Seminaristas") = escala sem lista de servidores. Só existe linha em `roster` quando há grupo ou algum servidor: esvaziada, ela é apagada e a missa volta a poder ser excluída.
- Escalas, dispensas e estados do mês são gravados só por RPC. `roster.revision` muda a cada gravação (edição simultânea); `community_month_roster.needs_review` marca o mês que voltou de pronto porque uma missa mudou.
- `community_month_roster.status`: `NOT_STARTED`, `IN_PROGRESS`, `READY`. `parish_month_roster.status`: `DRAFT`, `PUBLISHED`. Uma missa é visível aos servidores e responsáveis quando a `parish_month_roster` do mês dela, na pastoral deles, está publicada; a equipe vê todas.
- Um `altar_server` pode não ter login próprio (criança): quem acessa é o responsável (`guardian.user_id`).
- Dados completos do servidor (nascimento, telefone) só para a equipe da pastoral e para o próprio servidor/responsável; os demais membros da paróquia veem a view `altar_server_public` (nome na escala, sigla, foto).

---

## 8. Fluxos principais

1. **Primeiro uso:** a pessoa cria a conta (senha ou Google) → escolhe **Criar minha paróquia** → informa os dados e as comunidades com siglas → vira Admin. Quem escolhe **Fui convidado** vê os convites do seu e-mail e continua por eles.
2. **Outras pastorais:** o Admin convida o coordenador dos Leitores → ele aceita e já entra na paróquia.
3. **Montar a equipe:** Admin e coordenadores convidam coordenadores e lideranças → lideranças convidam servidores/responsáveis (ou cadastram direto os adultos que não vão usar o app) → no cadastro informa-se a disponibilidade → a equipe define as habilidades.
4. **Missas:** Admin/coordenador cadastra a agenda recorrente do mês e as celebrações especiais (solenidades, Todos de Vestes).
5. **Escala:** no dia 20, coordenadores, Admins e lideranças recebem o lembrete do mês seguinte → a liderança de cada comunidade abre o mês → para cada missa escolhe servidores (filtrados por habilidade, comunidade e disponibilidade, ordenados por quem fez menos aquela função) e funções → marca a escala da comunidade como **pronta** → coordenadores/Admins acompanham no painel quais comunidades faltam → quando todas estão prontas, o coordenador ou Admin **publica a escala paroquial** → servidores recebem e-mail → exporta PDF/imagem para o WhatsApp.
6. **Servidor/responsável:** abre o app → vê "Minhas próximas missas", a escala do mês, meses anteriores e o resumo de quantas vezes serviu em cada função.

---

## 9. Referência: escala atual (dezembro/2026)

O que a escala em PDF usada hoje mostra e que o sistema precisa reproduzir:

- Uma escala **mensal** da pastoral, para a paróquia toda, com cabeçalho (logos, paróquia, forania, mês/ano).
- Cada missa: data, hora, dia da semana, título litúrgico, comunidade e, quando for o caso, **TODOS DE VESTES** em destaque.
- Cada linha: "Nome de exibição (SIGLA da comunidade de origem)" e uma ou mais funções separadas por " / ".
- Servidores servem em comunidades diferentes da sua (ex.: "Victoria (SMA)" na Matriz).
- Algumas missas ficam com um grupo ("Seminaristas") em vez de lista de nomes.
- Erros que o sistema evita: mesmo servidor duplicado na mesma missa, sigla faltando, função digitada errada ("Ceroferário / / Sino").

Ver também: [02-duvidas-e-sugestoes.md](02-duvidas-e-sugestoes.md) · [03-roadmap.md](03-roadmap.md)
