# Tasks: Consolidação Mensal e Anual por Instituição e Fundo

> feature: consolidacao-mensal-anual

## T-001 — Atualizar motor de cálculo para patrimônio, pesos, retorno ponderado por instituição/total e anual percentual [concluida]

- Refs: US-002, US-003, AC-004, AC-005, AC-006, AC-007
- Arquivos: src/domain/calculator.js, tests/calculator.test.js
- Notas: Remover cálculos de ganho em R$ e saldo final; agrupar por instituição mantendo precisão em centavos e BigInt.

## T-002 — Atualizar armazenamento multi-cliente para fundos vinculados a bancos e migração legada [concluida]

- Refs: US-001, AC-001, AC-002, AC-003
- Arquivos: src/domain/storage.js, tests/storage.test.js
- Notas: Modelo `{ id, instituicao, fundo, valor, retornoPct }`, migração limpa de dados sem `fundo` e carteira demo multi-banco/multi-fundo.

## T-003 — Atualizar interface minimalista com seletor de mês dropdown, input de fundo e resumo por instituição [concluida]

- Refs: US-001, US-004, AC-002, AC-003, AC-008
- Arquivos: index.html, src/styles.css, src/app.js, tests/storage.test.js
- Notas: Remover 12 caixas de mês, adicionar `<select id="month-select">`, `<datalist>` de bancos, tabela por fundo, resumo por banco e histórico anual somente percentual.
