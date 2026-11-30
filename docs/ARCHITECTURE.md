# Personal Command Center — arquitetura de integração

## Princípio
Uma única fonte de dados (`AppData`, um documento JSON por usuário) compartilhada por todos os módulos.
Nenhum módulo tem dados próprios duplicados: cada tela é uma *visão* sobre as mesmas coleções.

```
AppData
├── projects[]        ← Projects, Personal, Dashboard
├── tasks[]           ← My Tasks (lista/calendário/kanban), Projects, Melbourne, Immigration, Calendar, Dashboard
│     projectId · scheduledDate (dia planejado) · dueDate/dueTime (prazo) · hardDeadline · dependsOn[] · estimateMin · financialImpact
├── transactions[]    ← Finance (PF/PJ), custos de Melbourne, custos da mudança, taxa consular, Calendar, Dashboard
├── reminders[]       ← Reminders, Calendar, notificações, exportação .ics
├── documents[]       ← Immigration & Documents, Melbourne
├── finance.deposits  ← Reserva Melbourne (lida também pelo Finance e pelo Dashboard)
├── sprints, visa, aupair, events, notes   ← herdados do MELBOURNE ’27 (preservados)
├── usVisa            ← tracker do visto B1/B2
├── contacts[]        ← pessoas (nomes distintos para quem tem o mesmo primeiro nome)
├── imports[]         ← planilhas importadas (arquivo original guardado sem alterações)
└── history[]         ← registro automático de toda alteração (com snapshot para restaurar exclusões)
```

## Relações entre módulos
| Evento | Efeito |
|---|---|
| Despesa da mudança | `transaction.projectId = mudança` → aparece no Finance, no projeto e no calendário |
| Custo de Melbourne | `transaction.projectId = melbourne` → entra na previsão do Finance |
| Pagamento recebido (“Recebi a diária”) | `transaction.status = received` → atualiza totais e alertas |
| Prazo de documento/tarefa | aparece no Calendar, no Dashboard e no `.ics` com alarme |
| Tarefa concluída | desbloqueia as tarefas que dependem dela |

## Motor de planejamento (`src/lib/engine.ts`)
Prioridade = prazo + urgência + dependências (bloqueada/desbloqueia) + impacto financeiro + importância + esforço + consequência (atraso).
A ordem de inserção nunca é usada. O replanejamento só sugere **dia planejado**; **prazos nunca são alterados automaticamente**.
Semanas com deadline absoluto de projeto ficam protegidas: outras tarefas são sugeridas para depois, ou recebem um aviso de conflito.

## Lembretes
1. Notificações do navegador (enquanto o app está aberto; no iPhone com o app na Tela de Início) + resumo diário 8h e semanal às segundas.
2. Exportação `.ics` (Reminders) com alarmes nativos — funciona com o site fechado.

## Linguagem natural (`src/lib/nlp.ts`)
Regras em português, executadas no navegador. Toda interpretação vira uma proposta que precisa de **Confirmar**. Quando falta informação essencial, faz uma pergunta.

## Migração (`src/data/migrate.ts`)
Dados do MELBOURNE ’27 (v1) são migrados para v2 sem perda: tarefas existentes viram o projeto “Melbourne ’27” e o conteúdo novo é adicionado com IDs fixos (`cc-…`), então nunca duplica.

## Dados pessoais
O repositório é público, então **nenhum dado pessoal fica no código**. O plano pessoal (projetos, tarefas, lançamentos,
lembretes, pessoas) é um arquivo JSON privado (`kind: "command-center-plan"`), importado em **Settings → Importar plano**.
A importação mescla por id: rodar de novo nunca duplica nada e nunca sobrescreve o que já foi editado. A pasta `private/` está no `.gitignore`.
Os dados ficam no navegador (modo local) ou no Supabase com RLS (modo nuvem).
