# Tasks: Consolidação Mensal e Anual por Instituição

> feature: consolidacao-mensal-anual

## T-001 — Implementar motor de cálculo mensal e anual com precisão em centavos [concluida]

- Refs: US-002, US-003, AC-004, AC-005, AC-006, AC-007
- Arquivos: src/domain/calculator.js, tests/calculator.test.js
- Notas: Funções 100% puras sem acesso a APIs de navegador.

## T-002 — Implementar armazenamento multi-cliente puro e carteira de teste [concluida]

- Refs: US-001, AC-001, AC-002, AC-003
- Arquivos: src/domain/storage.js, tests/storage.test.js
- Notas: Injeção de dependência de adaptador de armazenamento para preservar P-002.

## T-003 — Construir interface minimalista dark e orquestração da aplicação [concluida]

- Refs: US-001, US-004, AC-002, AC-003, AC-008
- Arquivos: index.html, src/styles.css, src/app.js, tests/storage.test.js
- Notas: 5 blocos visuais em tema preto (#000000), tabular-nums, 2 e 4 casas decimais e persistência automática.
