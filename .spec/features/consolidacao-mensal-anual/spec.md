# Spec: Consolidação Mensal e Anual por Instituição

> feature: consolidacao-mensal-anual
> status: implementada

## Contexto

Permitir que investidores e consultores consolidem carteiras de investimento por instituição mês a mês e acompanhem o retorno anual composto com precisão matemática absoluta e conferência rápida.

## Histórias

### US-001 — Gestão de Clientes / Carteiras e Lançamentos Mensais

Como usuário do consolidador, quero gerenciar múltiplas carteiras de clientes no navegador e registrar lançamentos por ano, mês e instituição, para manter o histórico financeiro organizado e persistido automaticamente.

#### AC-001 — Criar, renomear e excluir clientes mantendo isolamento entre carteiras

- **Dado** um armazenamento inicial vazio ou com clientes existentes
- **Quando** crio um novo cliente, renomeio um cliente ou excluo um cliente ativo
- **Então** a lista de clientes é atualizada corretamente
- **E** os lançamentos de um cliente nunca interferem nem aparecem na carteira de outro cliente

#### AC-002 — Persistir automaticamente e carregar carteira de teste de referência

- **Dado** o gerenciador de carteiras conectado a um adaptador de armazenamento
- **Quando** salvo alterações ou aciono o carregamento da carteira de teste (XP/Bradesco/Itaú/BTG)
- **Então** o estado completo é persistido imediatamente no armazenamento e restaurado integralmente ao recarregar
- **E** a carteira de teste contém exatamente XP (`3.000.000`, `1,15%`), Bradesco (`300.000`, `0,95%`), Itaú (`5.000.000`, `1,02%`) e BTG (`10.000.000`, `1,01%`)

#### AC-003 — Adicionar, editar e remover lançamentos por ano e mês

- **Dado** um cliente, ano e mês selecionados
- **Quando** adiciono, edito ou removo um lançamento com instituição, saldo inicial (R$) e rendimento do mês (%)
- **Então** apenas os lançamentos daquele cliente, ano e mês são alterados
- **E** o sistema sinaliza quais meses do ano possuem lançamentos registrados

### US-002 — Motor de Cálculo Mensal por Instituição e Consolidado

Como usuário conferindo a rentabilidade do mês, quero que o ganho por instituição, o peso na carteira e a média ponderada consolidada sejam calculados com precisão de centavos, para confiar nos números sem distorções de ponto flutuante.

#### AC-004 — Consolidação mensal ponderada do caso canônico de referência

- **Dado** os lançamentos XP (`R$ 3.000.000` · `1,15%`), Bradesco (`R$ 300.000` · `0,95%`), Itaú (`R$ 5.000.000` · `1,02%`) e BTG (`R$ 10.000.000` · `1,01%`)
- **Quando** consolido o mês
- **Então** o patrimônio inicial total é `18.300.000,00`, o ganho total do mês é `189.350,00` e o patrimônio final é `18.489.350,00`
- **E** o rendimento consolidado é `1,034699...%` (exibido como `1,03%` em destaque e `1,0347%` ao lado) com peso exato por instituição

#### AC-005 — Tolerância a rendimentos negativos, zerados e mês vazio

- **Dado** um mês sem lançamentos ou com lançamentos contendo rendimento negativo (ex.: `-0,80%`) ou `0%`
- **Quando** consolido o mês
- **Então** rendimentos negativos reduzem o ganho e o patrimônio final proporcionalmente
- **E** um mês vazio ou com patrimônio inicial zero retorna `0` em todos os totais e percentuais, sem `NaN` ou `Infinity`

#### AC-006 — Precisão determinística em centavos sem drift de ponto flutuante

- **Dado** lançamentos com valores decimais sujeitos a imprecisão binária de float (como `0.10` e `0.20`)
- **Quando** o motor soma saldos, calcula ganhos e consolida o mês
- **Então** os valores em reais e centavos são exatos sem resíduos como `0.30000000000000004`

### US-003 — Histórico Anual e Rendimento Anual Composto

Como usuário analisando o desempenho do ano, quero visualizar a tabela mês a mês (Jan–Dez) e o rendimento anual composto geometricamente, para avaliar o retorno real acumulado no ano.

#### AC-007 — Retorno anual composto geométrico e ganho financeiro anual

- **Dado** um ano com lançamentos em múltiplos meses (ex.: Mês 1 com `+1,00%` e Mês 2 com `+2,00%`) e meses vazios sem lançamentos
- **Quando** consolido o histórico anual
- **Então** o rendimento anual composto é calculado geometricamente como `+3,02%` (nunca a soma simples `3,00%`) ignorando meses vazios
- **E** o ganho financeiro anual equivale à soma exata dos ganhos mensais dos meses com lançamentos

### US-004 — Interface Ultra Minimalista para Conferência Rápida

Como usuário validando os cálculos na tela, quero uma interface limpa em fundo preto com números tabulares, rendimento em 2 e 4 casas e cinco seções objetivas, para conferir os resultados imediatamente no navegador.

#### AC-008 — Renderização dos cinco blocos minimalistas e formatação numérica exata

- **Dado** a aplicação web carregada no navegador
- **Quando** os valores consolidados são formatados e a estrutura da página é renderizada
- **Então** o rendimento consolidado é formatado com 2 casas em destaque (`1,03%`) e 4 casas ao lado (`1,0347%`) e os valores monetários em `R$`
- **E** o HTML e CSS contêm os 5 blocos estruturais em tema preto (`#000000`) com fonte monospace e `tabular-nums`

## Fora de escopo

- Exportação ou importação manual de arquivos JSON.
- Backend remoto, autenticação de usuários ou sincronização em nuvem.
- Gráficos complexos, cotações automáticas de mercado ou conversão cambial.

## Suposições

Nenhuma.

## Perguntas em aberto

Nenhuma.
