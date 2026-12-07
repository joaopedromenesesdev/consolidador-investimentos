# AGENTS.md — Consolidador de Carteira de Investimentos (MVP)

## Visão Geral
Aplicação web em **HTML5, CSS3 e JavaScript ES Modules puro** (zero dependências de runtime) para consolidação mensal e anual de carteiras por instituição financeira e fundo. O foco absoluto é **precisão e validação dos cálculos financeiros** (patrimônio, pesos e retorno ponderado).

## Arquitetura
- `index.html`: página única minimalista (barra superior com Cliente, Ano, Mês dropdown e carteira demo; KPIs do mês; lançamentos por fundo; resumo agrupado por instituição; histórico anual percentual).
- `src/domain/calculator.js`: motor de cálculo financeiro 100% puro (aritmética escalonada em centavos, retorno ponderado por instituição e total, retorno anual composto, zero acesso a DOM/BOM/storage).
- `src/domain/storage.js`: gerenciador puro de estado multi-cliente via injeção de adaptador de armazenamento + migração compatível + seed da carteira demo multi-fundo.
- `src/app.js`: camada de UI e orquestração (injeta `localStorage`, máscaras numéricas `pt-BR`, formatação em `pt-BR`).
- `src/styles.css`: tema escuro ultra minimalista conforme `.agents/rules/ui-minimal-dark.md`.
- `tests/*.test.js`: testes automatizados (`node:test`) com tags `@spec:AC-xxx` e `@principle:P-003`.

## Comandos
- Testes: `npm test` (`node --test --test-reporter=tap tests/**/*.test.js`)
- Verificação de spec: `node .agents/skills/onp-spec-driven/scripts/onp-spec.mjs verify consolidacao-mensal-anual`
- Auditoria CI: `node .agents/skills/onp-spec-driven/scripts/onp-spec.mjs audit --ci`

## Regras Obrigatórias
- Consulte [.agents/rules/math-finance.md](.agents/rules/math-finance.md) antes de alterar qualquer fórmula financeira.
- Consulte [.agents/rules/ui-minimal-dark.md](.agents/rules/ui-minimal-dark.md) antes de alterar estilos ou markup.
- Respeite `.spec/constituicao.md` (`P-001`, `P-002`, `P-003`).
