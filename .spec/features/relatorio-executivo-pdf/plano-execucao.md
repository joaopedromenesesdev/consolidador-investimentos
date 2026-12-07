# Plano de execução: relatorio-executivo-pdf

Harness: **antigravity** · modo: **sequencial** · execução: Consolidador_investimento-relatorio-executivo-pdf-mxdetpfv-e8000581

Use o plano/tarefas, perguntas, agentes, timers e notificações NATIVOS disponíveis nesta sessão.
Confirme a seleção de tarefas e o custo quando ainda não autorizados. Modelos são resolvidos no catálogo atual do harness; nenhum nome é presumido.

| faixa | tarefa | modelo solicitado | esforço | arquivos |
|---|---|---|---|---|
| sequencial | T-008 — Criar motor puro de relatório executivo e gráficos SVG em src/domain/report.js | padrão disponível do harness | medium | src/domain/report.js, tests/report.test.js |
| sequencial | T-009 — Integrar layout editorial A4 em 2 páginas em index.html, src/styles.css e src/app.js | padrão disponível do harness | medium | index.html, src/styles.css, src/app.js, tests/report.test.js |

## Execução

`node .spec/features/relatorio-executivo-pdf/executar-tarefas.mjs`

Opções: --listar, --faixa <id>, --seq <T-xxx>, --gate. Retomadas preservam commits, alterações parciais e sessões registradas.
Cada faixa usa worktree e branch próprios; merge é serial e preserva conflitos para revisão. Tarefas só concluem com commit, árvore limpa e gate verificável.
Antes de implementar, revise o impacto em PRDs, ADRs e domínios anteriores. Conflitos pendentes bloqueiam a execução até resposta explícita do cliente.
A 5% ou menos restantes, o executor aguarda o reset e consulta a cota novamente. Sem telemetria inicial, exige uma ponte nativa antes de iniciar; após bloqueio, preserva a espera até leitura fresca. Nunca inventa um saldo.
Progresso sai como eventos no terminal/ledger para o harness nativo. Notificações dependem da preferência do usuário e da capacidade disponível.

## Encerramento

Rode `onp-spec verify relatorio-executivo-pdf` e `onp-spec audit --ci`.
Pergunte com a ferramenta nativa se o usuário quer limpar os worktrees usados. Liste com `onp-spec worktrees relatorio-executivo-pdf`; remova somente após resposta afirmativa, com `--limpar --confirmar`.
Worktrees sujos, ativos ou não integrados são preservados. Não apague branches automaticamente.
