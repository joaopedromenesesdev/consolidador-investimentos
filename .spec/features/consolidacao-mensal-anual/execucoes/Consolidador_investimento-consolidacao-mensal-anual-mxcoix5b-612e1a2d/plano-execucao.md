# Plano de execução: consolidacao-mensal-anual

Harness: **antigravity** · modo: **sequencial** · execução: Consolidador_investimento-consolidacao-mensal-anual-mxcoix5b-612e1a2d

Use o plano/tarefas, perguntas, agentes, timers e notificações NATIVOS disponíveis nesta sessão.
Confirme a seleção de tarefas e o custo quando ainda não autorizados. Modelos são resolvidos no catálogo atual do harness; nenhum nome é presumido.

| faixa | tarefa | modelo solicitado | esforço | arquivos |
|---|---|---|---|---|
| sequencial | T-001 — Atualizar motor de cálculo para patrimônio, pesos, retorno ponderado por instituição/total e anual percentual | padrão disponível do harness | medium | src/domain/calculator.js, tests/calculator.test.js |
| sequencial | T-002 — Atualizar armazenamento multi-cliente para fundos vinculados a bancos e migração legada | padrão disponível do harness | medium | src/domain/storage.js, tests/storage.test.js |
| sequencial | T-003 — Atualizar interface minimalista com seletor de mês dropdown, input de fundo e resumo por instituição | padrão disponível do harness | medium | index.html, src/styles.css, src/app.js, tests/storage.test.js |

## Execução

`node .spec/features/consolidacao-mensal-anual/execucoes/Consolidador_investimento-consolidacao-mensal-anual-mxcoix5b-612e1a2d/executar-tarefas.mjs`

Opções: --listar, --faixa <id>, --seq <T-xxx>, --gate. Retomadas preservam commits, alterações parciais e sessões registradas.
Cada faixa usa worktree e branch próprios; merge é serial e preserva conflitos para revisão. Tarefas só concluem com commit, árvore limpa e gate verificável.
Antes de implementar, revise o impacto em PRDs, ADRs e domínios anteriores. Conflitos pendentes bloqueiam a execução até resposta explícita do cliente.
A 5% ou menos restantes, o executor aguarda o reset e consulta a cota novamente. Sem telemetria inicial, exige uma ponte nativa antes de iniciar; após bloqueio, preserva a espera até leitura fresca. Nunca inventa um saldo.
Progresso sai como eventos no terminal/ledger para o harness nativo. Notificações dependem da preferência do usuário e da capacidade disponível.

## Encerramento

Rode `onp-spec verify consolidacao-mensal-anual` e `onp-spec audit --ci`.
Pergunte com a ferramenta nativa se o usuário quer limpar os worktrees usados. Liste com `onp-spec worktrees consolidacao-mensal-anual`; remova somente após resposta afirmativa, com `--limpar --confirmar`.
Worktrees sujos, ativos ou não integrados são preservados. Não apague branches automaticamente.
