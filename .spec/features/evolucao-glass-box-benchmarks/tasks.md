# Tasks: Evolução Glass-Box, Benchmarks Reais, Produtividade e Relatório Executivo

> feature: evolucao-glass-box-benchmarks

## T-004 — Estender motor de cálculo puro com classes, benchmarks CDI/IPCA, Glass-Box e alertas [concluida]

- Refs: US-005, US-006, US-007, US-009, AC-010, AC-012, AC-013, AC-014, AC-017
- Arquivos: src/domain/calculator.js, tests/benchmarks-glassbox.test.js
- Notas: Precisão determinística em centavos e BigInt (P-003), zero acesso a globals de navegador (P-002).

## T-005 — Estender storage puro com campos enriquecidos, benchmarks, clonar mês e backup JSON [concluida]

- Refs: US-005, US-006, US-008, AC-009, AC-011, AC-015, AC-016
- Arquivos: src/domain/storage.js, tests/importer-backup.test.js
- Notas: Retrocompatibilidade 100% com registros legados e preservação de todos os testes de consolidacao-mensal-anual.

## T-006 — Backup portátil JSON em src/domain/storage.js (importação removida para fluxo 100% manual) [concluida]

- Refs: US-008, AC-016
- Arquivos: src/domain/storage.js, tests/importer-backup.test.js
- Notas: Backup completo JSON portátil sem dependências externas (P-001, P-002). Importação CSV/TSV removida a pedido do usuário.

## T-007 — Integrar todas as visões na interface minimalista dark e modo impressão PDF executivo [concluida]

- Refs: US-005, US-006, US-007, US-008, US-009, AC-018
- Arquivos: index.html, src/styles.css, src/app.js, tests/importer-backup.test.js
- Notas: Consolidado por Classe, popover CDI/IPCA, auditoria inline, Gross-Up, Copiar Mês, Backup JSON, edição inline na tabela e @media print (importação e simulador de previdência removidos a pedido do usuário).
