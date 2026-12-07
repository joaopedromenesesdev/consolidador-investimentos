# Spec: Consolidação Mensal e Anual por Instituição e Fundo

> feature: consolidacao-mensal-anual
> status: implementada

## Contexto

Permitir que investidores e consultores consolidem carteiras de investimento com múltiplos fundos vinculados a instituições (bancos) mês a mês, calculando patrimônio total, pesos exatos, retorno ponderado por instituição e carteira total, e retorno anual composto.

## Histórias

### US-001 — Gestão de Clientes / Carteiras e Lançamentos por Instituição e Fundo

Como usuário do consolidador, quero gerenciar múltiplas carteiras no navegador, selecionar o ano e o mês em dropdowns e lançar múltiplos fundos vinculados a cada instituição (banco), para organizar minha carteira com persistência automática.

#### AC-001 — Criar, renomear e excluir clientes mantendo isolamento entre carteiras

- **Dado** um armazenamento inicial vazio ou com clientes existentes
- **Quando** crio um novo cliente, renomeio um cliente ou excluo um cliente ativo
- **Então** a lista de clientes é atualizada corretamente
- **E** os lançamentos de um cliente nunca interferem nem aparecem na carteira de outro cliente

#### AC-002 — Persistir automaticamente, migrar dados legados e carregar carteira demo multi-fundo

- **Dado** o gerenciador de carteiras conectado a um adaptador de armazenamento (inclusive com eventuais registros legados sem campo `fundo`)
- **Quando** carrego o estado ou aciono o botão de carteira de teste
- **Então** registros legados são migrados para `{ id, instituicao, fundo, valor, retornoPct }` sem perda de dados e toda alteração é persistida automaticamente
- **E** a carteira de teste carrega múltiplos fundos distribuídos entre bancos (Safra, BTG, Itaú, XP e Bradesco)

#### AC-003 — Adicionar, editar e remover múltiplos fundos por banco, ano e mês

- **Dado** um cliente, ano e mês selecionados
- **Quando** adiciono, edito ou removo lançamentos contendo `instituicao`, `fundo`, `valor` e `retornoPct` (incluindo múltiplos fundos para o mesmo banco)
- **Então** apenas os lançamentos daquele cliente, ano e mês são alterados
- **E** o sistema mantém a lista de bancos únicos para sugestão via autocomplete e preserva o vínculo de cada fundo ao seu banco

### US-002 — Motor de Cálculo Ponderado por Fundo, Instituição e Carteira

Como usuário conferindo a rentabilidade do mês, quero que o patrimônio total, os pesos (%) e os retornos ponderados por instituição e total sejam calculados com precisão de centavos, sem ganho financeiro em R$ nem saldo final.

#### AC-004 — Consolidação mensal ponderada multi-fundo e agrupamento por instituição

- **Dado** múltiplos fundos distribuídos em diferentes instituições (inclusive dois ou mais fundos no mesmo banco)
- **Quando** consolido o mês
- **Então** o patrimônio total é a soma exata dos valores, a soma dos pesos dos fundos e dos bancos é `100,00%` e o retorno ponderado de cada banco é `soma((valorFundo / patrimonioBanco) * retornoFundoPct)`
- **E** o retorno ponderado total da carteira é `soma((valorFundo / patrimonioTotal) * retornoFundoPct)` exibido com 2 casas em destaque e 4 casas ao lado, sem exibir ganho em R$ ou saldo final

#### AC-005 — Tolerância a retornos negativos, zerados e mês vazio

- **Dado** um mês sem lançamentos ou com lançamentos contendo retorno negativo (ex.: `-0,80%`) ou `0%`
- **Quando** consolido o mês
- **Então** retornos negativos ponderam negativamente o retorno do banco e o retorno consolidado total
- **E** um mês vazio ou com patrimônio total zero retorna `0` em todos os totais e percentuais, sem `NaN` ou `Infinity`

#### AC-006 — Precisão determinística em centavos sem drift de ponto flutuante

- **Dado** lançamentos com valores decimais sujeitos a imprecisão binária de float (como `0.10` e `0.20`)
- **Quando** o motor soma valores e calcula pesos e retornos ponderados
- **Então** os valores em reais e centavos são exatos sem resíduos como `0.30000000000000004`

### US-003 — Histórico Anual Percentual Composto

Como usuário analisando o desempenho do ano, quero visualizar a tabela mês a mês (Jan–Dez) com patrimônio total e retorno ponderado e o retorno anual composto geometricamente, sem métricas de ganho em R$ ou saldo final.

#### AC-007 — Retorno anual composto geométrico sobre meses com lançamentos

- **Dado** um ano com lançamentos em múltiplos meses (ex.: Mês 1 com `+1,00%` e Mês 2 com `+2,00%`) e meses vazios sem lançamentos
- **Quando** consolido o histórico anual
- **Então** o rendimento anual composto é calculado geometricamente como `+3,02%` (nunca a soma simples `3,00%`) ignorando meses vazios
- **E** a estrutura anual retorna exclusivamente patrimônio total e percentuais mensais/composto, sem ganho anual em R$ nem saldo final

### US-004 — Interface Minimalista com Seletor de Mês Dropdown e Agrupamento por Banco

Como usuário validando os cálculos na tela, quero navegar pelos meses via `<select>`, cadastrar múltiplos fundos com sugestão de bancos e máscaras `pt-BR`, e conferir o consolidado por banco e total em tema escuro minimalista.

#### AC-008 — Seletor dropdown de mês, ausência de botões de mês e máscaras pt-BR

- **Dado** a aplicação web carregada no navegador
- **Quando** inspeciono o HTML/CSS e os helpers de máscara/formatação da interface
- **Então** existe `<select id="month-select" name="month">` com os 12 meses na barra superior (sem barra de 12 botões de mês), `<datalist>` de instituições, campo `fundo` e resumo agrupado por banco, sem campos ou colunas de ganho em R$ ou saldo final
- **E** as máscaras `pt-BR` de pontos e vírgulas, a formatação em 2 e 4 casas e o tema preto (`#000000`, `#222222`, `tabular-nums`) funcionam exatamente como especificado

## Fora de escopo

- Cálculo ou exibição de ganho financeiro em R$ e saldo final.
- Comparativo CDI/IPCA e gráfico de pizza (reservados para a Etapa 2).
- Exportação ou importação manual de arquivos JSON.

## Suposições

Nenhuma.

## Perguntas em aberto

Nenhuma.
