# Roadmap sugerido

A ideia é colocar no ar rápido algo que **substitua a planilha/mensagem de WhatsApp** da escala, e depois crescer.

## Fase 0 — Preparação

- Confirmar as premissas marcadas com ⏳ em [02-duvidas-e-sugestoes.md](02-duvidas-e-sugestoes.md).
- Criar projetos Next.js + Supabase + Vercel (planos gratuitos).
- ✅ Rascunhar as telas principais (wireframes mobile): [canvas no Claude](https://claude.ai/artifact/NfUzMetWDLkQg9PFfKMd31) — início do servidor, escala do mês, montar escala, andamento do mês, cadastro do servidor e entrada por convite.
- ✅ Rascunhar as telas de gestão (mesmo canvas): habilidades e cargo do servidor (coordenação), cadastro de paróquia/comunidades, missas recorrentes, convites, aprovações (troca, ausência, pedido de entrada) e área do Master.
- Levantar a fonte da lista de dioceses (Q23).

## Fase 1 — MVP

- Conta Master (criada na instalação).
- Convites por e-mail; cadastro com senha ou Google.
- Papéis: Coordenador (todos com as mesmas permissões), Liderança, Admin de Paróquia, Servidor/Responsável.
- Cadastro de paróquia (com código), comunidades e diocese.
- Pedido de entrada em paróquia existente pelo código; pedido de nova paróquia aprovado pelo Master (para coordenador que saiu).
- Comunidades com sigla.
- Cadastro de servidores, responsáveis, habilidades, comunidades onde pode servir e **disponibilidade semanal**.
- Missas avulsas e **recorrentes**, com título litúrgico e marcação **Todos de Vestes**.
- Montar a escala do mês (servidor → funções, sugestão por habilidade/comunidade/disponibilidade, escala por grupo), publicar e **visualizar no sistema**.
- Cada comunidade monta o seu mês e marca como pronta; **painel de andamento** mostra qual comunidade falta; coordenador/Admin publica a escala paroquial quando todas estão prontas.
- Visão consolidada da paróquia (mês atual e anteriores).
- Servidor: confirmar presença em Todos de Vestes, avisar ausência, pedir troca.
- E-mail ao publicar e ao mudar; adicionar ao calendário (.ics).
- Lembrete mensal (dia 20, configurável) para preparar a escala do mês seguinte, com novos lembretes às comunidades atrasadas.
- "Minhas próximas missas" e resumo do servidor (quantas vezes serviu em cada função).
- Na montagem, candidatos ordenados por quem fez menos aquela função (equilíbrio).
- Exportar escala do mês como PDF/imagem para WhatsApp.

## Fase 2 — Menos trabalho para a coordenação

- Notificações push (PWA) e lembrete na véspera.
- Modelos de escala por tipo de missa (ex.: semana = 3–5 servidores; solenidade = Cerimoniário Principal, Aux., Turiferário, Naviculário…).

## Fase 3 — Inteligência e gestão

- Gerador automático de escala.
- Painel de equilíbrio servidor × função, aniversariantes, relatórios.
- Calendário litúrgico.
- Cadastro público de novas paróquias com aprovação do Master.
