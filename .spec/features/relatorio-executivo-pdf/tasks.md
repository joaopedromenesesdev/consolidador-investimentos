# Tasks: Relatório Executivo em PDF A4 (Padrão Private Banking)

> feature: relatorio-executivo-pdf

## T-008 — Criar motor puro de relatório executivo e gráficos SVG em src/domain/report.js [concluida]

- Refs: US-010, US-011, AC-019, AC-020, AC-021, AC-022
- Arquivos: src/domain/report.js, tests/report.test.js
- Notas: Gerador 100% puro (sem DOM/BOM/storage) com formatação determinística de sinal negativo do Alpha, SVG Donut de Alocação, SVG Barras Horizontais vs. CDI, filtro de meses ativos no Histórico Anual e omissão de total redundante quando houver 1 classe.

## T-009 — Integrar layout editorial A4 em 2 páginas em index.html, src/styles.css e src/app.js [concluida]

- Refs: US-010, US-011, AC-019, AC-021, AC-022
- Arquivos: index.html, src/styles.css, src/app.js, tests/report.test.js
- Notas: Corrigir formatSignedPp/formatSignedBps na tela e no relatório, aplicar @page A4 + print-color-adjust: exact + nowrap/tabular-nums e renderizar container exclusivo de impressão #executive-print-report.
