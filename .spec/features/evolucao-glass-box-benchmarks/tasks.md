# Tasks: Evolução Glass-Box, Benchmarks Reais, Produtividade e Relatório Executivo

> feature: evolucao-glass-box-benchmarks

## T-004 — Estender motor de cálculo puro com classes, benchmarks CDI/IPCA, Glass-Box, alertas e simulador de previdência [concluida]

- Refs: US-005, US-006, US-007, US-009, AC-010, AC-012, AC-013, AC-014, AC-017
- Arquivos: src/domain/calculator.js, tests/benchmarks-glassbox.test.js
- Notas: Precisão determinística em centavos e BigInt (P-003), zero acesso a globals de navegador (P-002).

## T-005 — Estender storage puro com campos enriquecidos, benchmarks, clonar mês e backup JSON [concluida]

- Refs: US-005, US-006, US-008, AC-009, AC-011, AC-015, AC-016
- Arquivos: src/domain/storage.js, tests/importer-backup.test.js
- Notas: Retrocompatibilidade 100% com registros legados e preservação de todos os testes de consolidacao-mensal-anual.

## T-006 — Criar importador/exportador puro CSV e TSV em src/domain/importer.js [concluida]

- Refs: US-008, AC-016
- Arquivos: src/domain/importer.js, tests/importer-backup.test.js
- Notas: Parser puro sem dependências externas (P-001, P-002) compatível com colagem do Excel/Google Sheets e CSV pt-BR.

## T-007 — Integrar todas as visões na interface minimalista dark e modo impressão PDF executivo [concluida]

- Refs: US-005, US-006, US-007, US-008, US-009, AC-018
- Arquivos: index.html, src/styles.css, src/app.js, tests/importer-backup.test.js
- Notas: Consolidado por Classe, editor CDI/IPCA, Raio-X inline, Gross-Up, Clonar Mês, Importador CSV/TSV, Backup JSON/CSV, alertas de concentração, Simulador de Previdência e @media print.
