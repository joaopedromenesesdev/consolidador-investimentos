# Spec: Evolução Glass-Box, Benchmarks Reais, Produtividade e Relatório Executivo

> feature: evolucao-glass-box-benchmarks
> status: implementada

## Contexto

Evoluir o Consolidador de Carteira para oferecer classificação de ativos, comparação contra CDI e IPCA, transparência Glass-Box (atribuição de retorno, Raio-X de auditoria e Gross-Up de isentos), ferramentas de produtividade (clonar mês, importador CSV/TSV, backup JSON/CSV), relatório executivo PDF via impressão nativa, alertas de concentração e simulador de taxa em previdência, preservando 100% da retrocompatibilidade e dos princípios P-001, P-002 e P-003.

## Histórias

### US-005 — Enriquecimento do Modelo de Ativos e Consolidado por Classe

Como usuário gerenciando carteiras diversificadas, quero classificar cada ativo por classe, tributação, regime de previdência, taxa de administração, liquidez e movimentação líquida e visualizar o consolidado por classe de ativo, sem perder nenhum registro já salvo.

#### AC-009 — Retrocompatibilidade total e enriquecimento de campos opcionais de ativos

- **Dado** um armazenamento contendo lançamentos antigos apenas com `{ id, instituicao, fundo, valor, retornoPct }` ou novos lançamentos com metadados completos
- **Quando** carrego o estado ou cadastro um novo lançamento enriquecido
- **Então** registros antigos recebem defaults seguros (`classe: 'Fundos'`, `tributacao: 'Tributado'`, `regimeIrPrevidencia: null`, `taxaAdminPct: null`, `liquidez: ''`, `movimentacaoLiquida: 0`) sem perda de dados
- **E** novos lançamentos preservam todos os campos opcionais incluindo `movimentacaoLiquida` sem alterar o cálculo de rentabilidade percentual

#### AC-010 — Consolidado por Classe de Ativo com patrimônio, peso e retorno ponderado

- **Dado** lançamentos distribuídos em diferentes classes (`Renda Fixa`, `Fundos`, `Previdência`, `Renda Variável`, `Exterior`, `Outros`)
- **Quando** consolido o mês
- **Então** o motor retorna o agrupamento `classes` com quantidade de ativos, patrimônio total, peso (%) somando `100,00%` e retorno ponderado exato por classe
- **E** eventuais movimentações líquidas (`+` aporte / `-` resgate) são totalizadas separadamente sem interferir na rentabilidade percentual

### US-006 — Benchmarks Reais (% do CDI, Retorno Real acima do IPCA e Alpha)

Como investidor comparando minha carteira contra o mercado, quero manter benchmarks mensais editáveis de CDI e IPCA e conferir automaticamente `% do CDI`, retorno real acima do IPCA e alpha em p.p. e bps no mês e no ano.

#### AC-011 — Armazenamento e edição de benchmarks mensais (CDI e IPCA) por Ano/Mês

- **Dado** o gerenciador de carteiras inicializado
- **Quando** consulto ou edito o CDI e IPCA de um determinado Ano e Mês
- **Então** o sistema fornece valores padrão realistas quando não customizados e persiste imediatamente qualquer valor editado pelo usuário

#### AC-012 — Cálculo determinístico de % do CDI, Retorno Real e Alpha/Spread no mês e no ano

- **Dado** retornos mensais da carteira, das instituições e dos fundos junto dos benchmarks CDI e IPCA do período
- **Quando** consolido o mês e o histórico anual
- **Então** o motor calcula com precisão `BigInt` o `% do CDI`, o retorno real `((1 + r) / (1 + ipca) - 1) * 100` e o alpha sobre o CDI em p.p. e bps no mês e no acumulado anual composto (apenas sobre meses com lançamentos)
- **E** trata CDI zerado retornando `null` (sem `Infinity` ou `NaN`) e retornos negativos corretamente

### US-007 — Motor Glass-Box: Atribuição, Raio-X de Auditoria e Gross-Up

Como usuário auditando o resultado da carteira, quero ver a contribuição de cada fundo/banco em p.p. e bps, inspecionar a memória de cálculo passo a passo e comparar ativos isentos em base tributável equivalente (Gross-Up).

#### AC-013 — Atribuição de retorno por fundo, instituição e classe somando o retorno consolidado

- **Dado** um mês com múltiplos fundos e instituições (incluindo retornos positivos e negativos)
- **Quando** consolido o mês
- **Então** cada fundo, instituição e classe apresenta sua `contribuicaoPct` (`peso * retorno / 100`) e `contribuicaoBps`
- **E** a soma das contribuições de todos os fundos (e de todas as instituições) coincide exatamente com o retorno consolidado do mês

#### AC-014 — Gross-Up automático para ativos isentos e memória de cálculo (Raio-X)

- **Dado** lançamentos marcados como `Isento` e uma alíquota de IR configurável (`15%` a `22,5%`), além de lançamentos mensais e anuais
- **Quando** consolido o mês e o ano
- **Então** ativos `Isento` com retorno positivo exibem `grossUpPct = retorno / (1 - aliquotaIr / 100)` (e ativos com retorno `<= 0` ou não isentos não sofrem distorção)
- **E** tanto a consolidação mensal quanto a anual expõem `memoriaCalculo` estruturada com cada parcela ponderada e cada fator geométrico do ano

### US-008 — Produtividade: Clonar Mês Anterior, Importador CSV/TSV e Backup Portátil

Como usuário atualizando carteiras todo mês, quero clonar o mês anterior em 1 clique, colar planilhas do Excel/CSV com validação prévia e exportar/importar backups em JSON e CSV `pt-BR`.

#### AC-015 — Clonar lançamentos do último mês preenchido em 1 clique

- **Dado** um cliente com lançamentos em um mês anterior e o mês atual selecionado
- **Quando** aciono a clonagem do mês anterior (sem sobrescrever quando o mês atual já tiver dados sem confirmação explícita)
- **Então** todos os lançamentos do último mês preenchido são copiados com novos IDs para o mês atual preservando bancos, fundos e metadados
- **E** o mês de origem permanece inalterado

#### AC-016 — Importador puro CSV/TSV e backup portátil JSON/CSV pt-BR

- **Dado** texto colado do Excel (TSV) ou arquivo CSV com delimitador `;` ou `,` e números em formato brasileiro (`pt-BR`)
- **Quando** processo o texto pelo parser puro ou exporto/importo o backup completo em JSON e exporto CSV `pt-BR`
- **Então** linhas válidas são convertidas para o schema enriquecido e linhas inválidas retornam diagnóstico com número da linha sem travar a importação
- **E** o backup JSON restaura integralmente clientes, anos, benchmarks e configurações com validação estrutural

### US-009 — Relatório Executivo PDF, Alertas de Concentração e Simulador de Previdência

Como consultor ou investidor apresentando resultados e avaliando custos, quero gerar um relatório executivo limpo via impressão PDF, receber alertas discretos de concentração por banco e simular o impacto de taxas de administração em planos de previdência.

#### AC-017 — Alertas de concentração por banco e simulador puro de taxa de administração em Previdência

- **Dado** instituições consolidadas com um limite configurável de concentração (padrão `35%`) e lançamentos na classe `Previdência` com taxa de administração
- **Quando** avalio a concentração e simulo a portabilidade de uma taxa atual para uma taxa menor em 5 e 10 anos
- **Então** toda instituição com peso acima do limite é sinalizada com seu excesso em p.p.
- **E** o simulador calcula de forma determinística em centavos os saldos projetados e a economia acumulada em 5 e 10 anos (tratando valores zerados ou taxas iguais sem `NaN`)

#### AC-018 — Interface Glass-Box, Produtividade, Simulador de Previdência e Modo Impressão Executiva PDF

- **Dado** a aplicação web completa carregada no navegador
- **Quando** inspeciono o HTML e CSS da aplicação
- **Então** existem o painel Consolidado por Classe, editor de Benchmarks CDI/IPCA, Raio-X inline expansível, controles de Clonar Mês, Importador CSV/TSV colapsável, Backup JSON/CSV, botão Gerar Relatório PDF com `@media print`, alerta de concentração e simulador de Previdência
- **E** o tema em tela mantém rigorosamente `#000000`, `#222222` e `tabular-nums`

## Fora de escopo

- Integração com APIs externas pagas ou busca remota de cotações (zero chamadas externas / `P-001`).
- Autenticação em nuvem ou banco de dados remoto.
- Gráficos de pizza/SVG (reservados para etapa futura, se solicitado).

## Suposições

Nenhuma.

## Perguntas em aberto

Nenhuma.
