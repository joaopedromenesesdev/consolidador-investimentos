# Regras de Matemática Financeira — Consolidador de Carteira

1. **Escalonamento em centavos (zero drift de float):**
   - Valores monetários (`valor`) devem ser convertidos para centavos inteiros (`toCents`) antes de somas e ponderações.
   - Os retornos percentuais (`retornoPct`) são escalonados por `1_000_000` com aritmética `BigInt` para somatórios ponderados exatos antes da divisão final.
2. **Consolidação estrita de patrimônio, pesos e retorno ponderado (sem ganho em R$ nem saldo final):**
   - `patrimonioTotalCents = soma(valorCents)` de todos os fundos do mês.
   - `pesoCarteiraPct = patrimonioTotalCents > 0 ? (valorCents / patrimonioTotalCents) * 100 : 0` (para cada fundo e cada instituição agrupada; a soma dos pesos é `100,00%`).
   - **Por Instituição (Banco):**
     `retornoInstituicaoPct = patrimonioInstituicaoCents > 0 ? soma((valorFundo / patrimonioInstituicao) * retornoFundoPct) : 0`.
   - **Total da Carteira:**
     `retornoConsolidadoPct = patrimonioTotalCents > 0 ? soma((valorFundo / patrimonioTotal) * retornoFundoPct) : 0`.
3. **Retorno anual composto (geométrico):**
   - Considerar **exclusivamente** os meses do ano selecionado que possuam pelo menos 1 lançamento.
   - `rendimentoAnualCompostoPct = ((Π (1 + retornoMes_m / 100)) - 1) * 100`.
   - Se nenhum mês no ano possuir lançamentos, retornar `0`.
4. **Tolerância a negativos, zero e mês vazio:**
   - Retornos negativos (ex.: `-0,80%`) e zerados (`0%`) devem ser aceitos e ponderados normalmente no retorno do banco e do total.
   - Mês vazio ou patrimônio total `<= 0` deve retornar `0` em todos os totais e percentuais, nunca `NaN` ou `Infinity`.
