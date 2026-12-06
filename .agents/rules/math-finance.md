# Regras de Matemática Financeira — Consolidador de Carteira

1. **Escalonamento em centavos (zero drift de float):**
   - Valores monetários (`saldoInicial`, `ganho`, `saldoFinal`) devem ser convertidos para centavos inteiros (`Math.round(valor * 100)`) antes de somas e multiplicações.
   - O ganho por instituição é calculado a partir de `saldoInicialCents` e `rendimentoPct` escalonado (ex.: `Math.round(rendimentoPct * 1_000_000)` para suportar precisão sub-bps sem drift), com arredondamento determinístico *half-away-from-zero* para o centavo mais próximo (`ganhoCents`).
   - `saldoFinalCents = saldoInicialCents + ganhoCents`.
2. **Média ponderada mensal por instituição:**
   - `patrimonioInicialTotalCents = soma(saldoInicialCents)`
   - `ganhoTotalMesCents = soma(ganhoCents)`
   - `patrimonioFinalTotalCents = patrimonioInicialTotalCents + ganhoTotalMesCents`
   - `pesoCarteiraPct = patrimonioInicialTotalCents > 0 ? (saldoInicialCents / patrimonioInicialTotalCents) * 100 : 0`
   - `rendimentoConsolidadoPct = patrimonioInicialTotalCents > 0 ? (ganhoTotalMesCents / patrimonioInicialTotalCents) * 100 : 0`
3. **Retorno anual composto (geométrico):**
   - Considerar **exclusivamente** os meses do ano selecionado que possuam pelo menos 1 lançamento.
   - `rendimentoAnualCompostoPct = ((Π (1 + rendimentoMes_m / 100)) - 1) * 100`.
   - Se nenhum mês no ano possuir lançamentos, retornar `0`.
   - `ganhoAnualTotalCents = soma(ganhoTotalMesCents)` dos meses com lançamentos no ano.
4. **Tolerância a negativos, zero e mês vazio:**
   - Rendimentos negativos (ex.: `-0.80%`) e zerados (`0%`) devem ser aceitos e reduzir/manter o saldo final normalmente.
   - Mês vazio ou patrimônio inicial total `<= 0` deve retornar `0` em todos os totais e percentuais, nunca `NaN` ou `Infinity`.
