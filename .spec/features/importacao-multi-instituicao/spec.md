# Spec: Importação Multi-Instituição de Planilhas e Relatórios

> feature: importacao-multi-instituicao
> status: implementada

## Contexto

Adicionar o fluxo unificado **Importar Planilhas** na barra superior para permitir que o usuário informe quantas instituições bancárias deseja subir, receba dinamicamente o mesmo número de slots individuais de upload (`.xlsx`, `.csv`, `.tsv` e `.pdf` 100% locais no navegador, sem dependências externas), revise os ativos extraídos por perfis específicos de cada banco + heurísticas + mapeador opcional de colunas e consolide o patrimônio total na carteira respeitando `P-001`, `P-002` e `P-003`.

## Histórias

### US-012 — Leitores Nativos de Planilhas e PDFs Bancários 100% Locais

Como investidor ou consultor importando extratos de diferentes bancos com privacidade total, quero enviar arquivos `.xlsx`, `.csv`/`.tsv` e `.pdf` processados localmente no navegador, sem dependências externas nem servidor.

#### AC-023 — Parser nativo de XLSX (ZIP + XML) com múltiplas abas, sharedStrings e colunas esparsas

- **Dado** um arquivo `.xlsx` comprimido (deflate-raw) contendo múltiplas abas, `sharedStrings.xml`, células `inlineStr` e colunas puladas
- **Quando** processo o buffer via `parseXlsxBuffer` em `src/domain/file-parsers.js`
- **Então** todas as abas e linhas são extraídas preservando a posição exata de cada coluna, sem dependências externas (`P-001`) nem globais de navegador (`P-002`)

#### AC-024 — Extrator nativo de texto PDF (`FlateDecode`) com detecção de baixa confiança

- **Dado** um arquivo `.pdf` com stream `/FlateDecode` contendo operadores de texto (`BT`/`ET`, `Tj`/`TJ`, `Tm`) e um PDF sem texto extraível (ex.: imagem/escaneado)
- **Quando** processo ambos via `parsePdfBuffer` e `extractEntriesFromPdfLines`
- **Então** o PDF textual extrai corretamente ativos, valores em `R$` e retornos percentuais ignorando linhas de total
- **E** o PDF sem texto legível sinaliza `isLowConfidence: true` com aviso orientando revisão ou colagem manual

### US-013 — Perfis por Banco, Revisão Consolidada e Gravação Multi-Instituição

Como usuário consolidando carteiras com layouts diferentes por instituição, quero selecionar a quantidade de instituições, fazer upload individual de cada banco com mapeamento opcional de colunas e consolidar o patrimônio total no mês escolhendo o modo de gravação.

#### AC-025 — Perfis por banco, heurísticas, mapeamento manual e modos de gravação atômicos

- **Dado** arquivos de múltiplas instituições com layouts distintos (cabeçalhos próprios, blocos de classe estilo `PORT CONSOLIDADO` ou mapeamento manual `columnOverride`)
- **Quando** extraio, somo o lote em centavos e gravo no `store` usando `replaceEntriesForInstitutions` ou `replaceMonthEntries`
- **Então** a classificação heurística identifica corretamente ativos isentos (`LCI`/`LCA`/`CRI`/`CRA`), classes e previdência, marca `retornoInferido: true` (`0%`) quando o arquivo não traz retorno, soma o patrimônio em centavos sem drift (`P-003`) e substitui apenas as instituições enviadas (normalizando acentos) ou o mês inteiro conforme o modo selecionado

#### AC-026 — Interface "Importar Planilhas" com seleção de quantidade, slots dinâmicos e prévia editável

- **Dado** a interface em `index.html`, `src/styles.css` e `src/app.js`
- **Quando** inspeciono o markup do painel `#importer-panel` e da barra superior
- **Então** existe o botão único `Importar Planilhas` na barra superior, o controle de quantidade `#import-bank-count`, o container de slots dinâmicos `#import-slots-grid`, a prévia consolidada editável `#multi-import-review` e o seletor de modo `#multi-import-mode` com botão `#multi-import-confirm-btn`

## Fora de escopo

- Envio de arquivos bancários para servidores externos ou APIs de IA.
- Bibliotecas externas de parsing de Excel/PDF (`P-001`).

## Suposições

Nenhuma.

## Perguntas em aberto

Nenhuma.
