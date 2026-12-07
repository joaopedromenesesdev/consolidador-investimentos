# Spec: Relatório Executivo em PDF A4 (Padrão Private Banking)

> feature: relatorio-executivo-pdf
> status: implementada

## Contexto

Redesenhar completamente o Relatório Executivo em PDF (A4) para atingir padrão visual de Private Banking / Wealth Management em 2 páginas bem estruturadas, com gráficos vetoriais SVG puros (Donut de Alocação e Barras Horizontais vs. CDI), correção do sinal negativo de Alpha, `white-space: nowrap` + `tabular-nums` em todos os valores numéricos e histórico anual filtrando meses vazios, preservando `P-001`, `P-002` e `P-003`.

## Histórias

### US-010 — Precisão de Formatação Numérica e Sinal Negativo do Alpha

Como consultor ou investidor auditando o relatório, quero que valores negativos de Alpha exibam sempre o sinal negativo explícito (`-0,01 p.p. (-1 bps)`) e que nenhum número ou moeda quebre em duas linhas, para manter legibilidade institucional impecável.

#### AC-019 — Sinal negativo explícito no Alpha e formatação tabular sem quebra

- **Dado** um retorno consolidado abaixo do CDI (ex.: `1,0415%` contra CDI `1,05%`, diferença `-0,0085` p.p. / `-0,85` bps) e valores monetários e percentuais
- **Quando** formato o Alpha (`p.p.` e `bps`), valores em `R$` e percentuais para o relatório e tela
- **Então** o Alpha é exibido obrigatoriamente com sinal negativo explícito (`-0,01 p.p.` e `-1 bps`, nunca `0,01 p.p.`)
- **E** todas as células numéricas usam `white-space: nowrap` e `font-variant-numeric: tabular-nums` com alinhamento à direita e textos à esquerda

### US-011 — Design Editorial A4 em 2 Páginas com Gráficos SVG Puros

Como cliente de Wealth Management recebendo o fechamento mensal em PDF A4, quero um relatório executivo limpo em 2 páginas com cabeçalho institucional escuro, 4 KPIs uniformes, gráficos vetoriais SVG (Donut de Alocação e Barras vs. CDI), detalhamento calibrado, histórico anual sem meses vazios e rodapé metodológico.

#### AC-020 — Gráficos vetoriais SVG puros: Donut de Alocação e Barras Horizontais vs. CDI

- **Dado** o resumo mensal consolidado por instituição e o CDI do mês
- **Quando** gero os gráficos vetoriais SVG puros em `src/domain/report.js`
- **Então** o gráfico Donut renderiza fatias vetoriais proporcionais por instituição, patrimônio total centralizado no miolo e legenda com instituição, peso (%) e valor em `R$`
- **E** o gráfico de Barras Horizontais renderiza barras por instituição com linha vertical tracejada do CDI e cores condicionais (verde para `>= CDI`, âmbar para `0 <= retorno < CDI`, vermelho para `< 0`)

#### AC-021 — Página 1 e Página 2 com quebra controlada, filtro de meses ativos e omissão de total redundante de classe

- **Dado** uma carteira mensal e histórico anual (inclusive com 11 meses vazios ou com apenas 1 classe de ativo cadastrada)
- **Quando** gero o modelo e o HTML do relatório executivo A4
- **Então** a Página 1 contém cabeçalho escuro (`#0F172A`), 4 KPIs, bloco visual duplo 50%/50% e Consolidado por Instituição com alerta refinado; e a Página 2 inicia com `break-before: page` contendo Lançamentos calibrados, Consolidado por Classe (omitindo linha repetida `Total por Classe` quando houver `<= 1` classe), Histórico Anual exibindo apenas meses com lançamentos mais rodapé de contagem, e rodapé editorial metodológico

#### AC-022 — Regras CSS `@page` A4, preservação de cores exatas na impressão e zero dependências externas

- **Dado** os arquivos `index.html`, `src/styles.css` e `src/domain/report.js`
- **Quando** inspeciono o CSS de impressão e o markup do relatório executivo
- **Então** `@page` define `size: A4 portrait; margin: 12mm 14mm 14mm 14mm;`, aplica `print-color-adjust: exact` / `-webkit-print-color-adjust: exact`, `break-inside: avoid` em cards/gráficos/linhas e `white-space: nowrap` em todos os valores numéricos
- **E** o módulo `src/domain/report.js` permanece 100% puro sem dependências externas nem acesso a `window`, `document` ou `localStorage`

## Fora de escopo

- Bibliotecas externas de gráficos ou geração de PDF (ex.: Chart.js, jsPDF, html2pdf — proibidas por `P-001`).
- Alteração do tema escuro minimalista na visualização interativa em tela.

## Suposições

Nenhuma.

## Perguntas em aberto

Nenhuma.
