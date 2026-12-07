# Plano de execução: evolucao-glass-box-benchmarks

Harness: **antigravity** · modo: **sequencial** · execução: Consolidador_investimento-evolucao-glass-box-benchmarks-mxcpmsw9-f1d64947

Use o plano/tarefas, perguntas, agentes, timers e notificações NATIVOS disponíveis nesta sessão.
Confirme a seleção de tarefas e o custo quando ainda não autorizados. Modelos são resolvidos no catálogo atual do harness; nenhum nome é presumido.

| faixa | tarefa | modelo solicitado | esforço | arquivos |
|---|---|---|---|---|
| sequencial | T-004 — Estender motor de cálculo puro com classes, benchmarks CDI/IPCA, Glass-Box, alertas e simulador de previdência | padrão disponível do harness | medium | src/domain/calculator.js, tests/benchmarks-glassbox.test.js |
| sequencial | T-005 — Estender storage puro com campos enriquecidos, benchmarks, clonar mês e backup JSON | padrão disponível do harness | medium | src/domain/storage.js, tests/importer-backup.test.js |
| sequencial | T-006 — Criar importador/exportador puro CSV e TSV em src/domain/importer.js | padrão disponível do harness | medium | src/domain/importer.js, tests/importer-backup.test.js |
| sequencial | T-007 — Integrar todas as visões na interface minimalista dark e modo impressão PDF executivo | padrão disponível do harness | medium | index.html, src/styles.css, src/app.js, tests/importer-backup.test.js |

## Execução

`node .spec/features/evolucao-glass-box-benchmarks/executar-tarefas.mjs`

Opções: --listar, --faixa <id>, --seq <T-xxx>, --gate. Retomadas preservam commits, alterações parciais e sessões registradas.
Cada faixa usa worktree e branch próprios; merge é serial e preserva conflitos para revisão. Tarefas só concluem com commit, árvore limpa e gate verificável.
Antes de implementar, revise o impacto em PRDs, ADRs e domínios anteriores. Conflitos pendentes bloqueiam a execução até resposta explícita do cliente.
A 5% ou menos restantes, o executor aguarda o reset e consulta a cota novamente. Sem telemetria inicial, exige uma ponte nativa antes de iniciar; após bloqueio, preserva a espera até leitura fresca. Nunca inventa um saldo.
Progresso sai como eventos no terminal/ledger para o harness nativo. Notificações dependem da preferência do usuário e da capacidade disponível.

## Encerramento

Rode `onp-spec verify evolucao-glass-box-benchmarks` e `onp-spec audit --ci`.
Pergunte com a ferramenta nativa se o usuário quer limpar os worktrees usados. Liste com `onp-spec worktrees evolucao-glass-box-benchmarks`; remova somente após resposta afirmativa, com `--limpar --confirmar`.
Worktrees sujos, ativos ou não integrados são preservados. Não apague branches automaticamente.
