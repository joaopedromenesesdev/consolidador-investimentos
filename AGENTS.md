# AGENTS.md — Consolidador de Carteira de Investimentos

## Visão Geral
Aplicação web em **HTML5, CSS3 e JavaScript ES Modules puro** (zero dependências de runtime) para consolidação mensal e anual de carteiras por instituição, fundo e classe de ativo, com benchmarks reais (CDI/IPCA), motor Glass-Box (atribuição, Raio-X auditável, Gross-Up), importador CSV/TSV, backup portátil JSON/CSV, relatório executivo PDF via `@media print` e simulador de previdência.

## Arquitetura
- `index.html`: página única minimalista dark + estrutura de impressão executiva (`@media print`).
- `src/domain/calculator.js`: motor de cálculo financeiro 100% puro (aritmética em centavos/BigInt, agrupamento por instituição e classe, benchmarks CDI/IPCA, atribuição, Raio-X, Gross-Up, alertas de concentração, simulador de taxa em previdência).
- `src/domain/storage.js`: gerenciador puro de estado multi-cliente, benchmarks mensais, configurações, migração retrocompatível, clonar mês anterior e backup JSON portátil via adaptador injetado.
- `src/domain/importer.js`: parser puro de colagem Excel/TSV/CSV e gerador de exportação CSV `pt-BR`.
- `src/domain/report.js`: gerador puro do Relatório Executivo A4 (2 páginas padrão Private Banking) com gráficos vetoriais SVG puros (Donut de Alocação e Barras Horizontais vs. CDI).
- `src/app.js`: camada de UI e orquestração (injeta `localStorage`, máscaras `pt-BR`, eventos e renderização).
- `src/styles.css`: tema escuro ultra minimalista conforme `.agents/rules/ui-minimal-dark.md` + estilos `@media print` A4 Private Banking.
- `tests/*.test.js`: testes automatizados (`node:test`) com tags `@spec:AC-xxx` e `@principle:P-003`.

## Comandos
- Testes: `npm test` (`node --test --test-reporter=tap tests/**/*.test.js`)
- Verificação de specs:
  - `node .agents/skills/onp-spec-driven/scripts/onp-spec.mjs verify consolidacao-mensal-anual`
  - `node .agents/skills/onp-spec-driven/scripts/onp-spec.mjs verify evolucao-glass-box-benchmarks`
  - `node .agents/skills/onp-spec-driven/scripts/onp-spec.mjs verify relatorio-executivo-pdf`
- Auditoria CI: `node .agents/skills/onp-spec-driven/scripts/onp-spec.mjs audit --ci`

## Regras Obrigatórias
- Consulte [.agents/rules/math-finance.md](.agents/rules/math-finance.md) antes de alterar qualquer fórmula financeira.
- Consulte [.agents/rules/ui-minimal-dark.md](.agents/rules/ui-minimal-dark.md) antes de alterar estilos ou markup.
- Respeite `.spec/constituicao.md` (`P-001`, `P-002`, `P-003`).
