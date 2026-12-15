# Regras de Matemática Financeira — Consolidador de Carteira

1. **Escalonamento em centavos e BigInt (zero drift de float):**
   - Valores monetários (`valor`, `movimentacaoLiquida`) devem ser convertidos para centavos inteiros (`toCents`) antes de somas e ponderações.
   - Os retornos percentuais (`retornoPct`, `cdiPct`, `ipcaPct`, `aliquotaIrPct`) são escalonados por `1_000_000` com aritmética `BigInt` (`RESULT_PRECISION_SCALE = 100_000_000n`) para somatórios, divisões e spreads exatos sem drift de ponto flutuante.
2. **Consolidação estrita de patrimônio, pesos e retorno ponderado (sem ganho em R$ nem saldo final):**
   - `patrimonioTotalCents = soma(valorCents)` de todos os fundos do mês (`movimentacaoLiquida` é fluxo de caixa informativo e nunca altera o cálculo de rentabilidade percentual).
   - `pesoCarteiraPct = patrimonioTotalCents > 0 ? (valorCents / patrimonioTotalCents) * 100 : 0` (por fundo, por instituição e por classe de ativo; soma = `100,00%`).
   - **Por Instituição / Classe:** `retornoGrupoPct = patrimonioGrupoCents > 0 ? soma((valorFundo / patrimonioGrupo) * retornoFundoPct) : 0`.
   - **Total da Carteira:** `retornoConsolidadoPct = patrimonioTotalCents > 0 ? soma((valorFundo / patrimonioTotal) * retornoFundoPct) : 0`.
3. **Atribuição de retorno (Glass-Box):**
   - `contribuicaoPct = patrimonioTotalCents > 0 ? (valorCents / patrimonioTotalCents) * retornoPct : 0` (em p.p.) e `contribuicaoBps = contribuicaoPct * 100`.
   - A soma das contribuições dos fundos (e das instituições/classes) deve igualar exatamente `retornoConsolidadoPct`.
4. **Benchmarks (% do CDI, Retorno Real acima do IPCA e Alpha/Spread):**
   - `% do CDI`: `cdiPct !== 0 ? (retornoPct / cdiPct) * 100 : null`.
   - `Retorno Real`: `((1 + retornoPct / 100) / (1 + ipcaPct / 100) - 1) * 100` (protegido contra denominador `<= 0`).
   - `Alpha / Excesso sobre CDI`: `retornoPct - cdiPct` (em p.p.) e `* 100` (em bps).
5. **Gross-Up para ativos isentos:**
   - Para `tributacao === 'Isento'` com `retornoPct > 0` e `0 < aliquotaIrPct < 100`: `retornoEquivalenteTributadoPct = retornoPct / (1 - aliquotaIrPct / 100)`. Para retornos `<= 0`, mantém `retornoPct`.
6. **Retorno anual composto (geométrico):**
   - Considerar **exclusivamente** os meses do ano selecionado que possuam pelo menos 1 lançamento, tanto para a carteira quanto para a composição equivalente de CDI e IPCA do período ativo.
   - `rendimentoAnualCompostoPct = ((Π (1 + retornoMes_m / 100)) - 1) * 100`.
7. **Simulador de taxa de administração em Previdência:**
   - Fator anual líquido por taxa `t`: `(1 + retornoBrutoAnualPct / 100) * (1 - t / 100)`, capitalizado em `5` e `10` anos com arredondamento determinístico em centavos.
8. **Tolerância a negativos, zero e mês vazio:**
   - Retornos negativos e zerados são aceitos normalmente; mês vazio ou patrimônio `<= 0` retorna `0` (ou `null` quando divisor de benchmark é `0`), nunca `NaN` ou `Infinity`.
9. **Composição tributária do patrimônio (Isento vs. Sujeito a Imposto):**
   - Um ativo é classificado como isento quando `tributacao === 'Isento'` ou `tipoAtivo` indica isenção (`isent`).
   - `patrimonioIsentoCents + patrimonioTributavelCents = patrimonioTotalCents`, com percentuais escalonados em `BigInt` somando `100,00%` quando `patrimonioTotalCents > 0` (e `0%` / `0%` em carteira vazia).
