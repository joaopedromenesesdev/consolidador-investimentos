# Regras de Interface Ultra Minimalista (Dark)

1. **Paleta estrita:**
   - Fundo principal: `#000000` (preto puro).
   - Superfícies / cards / inputs: `#0A0A0A` e `#111111`.
   - Bordas sutis: `1px solid #222222` (hover/focus em `#444444` ou `#FFFFFF`).
   - Texto principal: `#FFFFFF` / `#F5F5F5`; texto secundário / rótulos: `#888888` / `#A3A3A3`.
   - Sinais financeiros discretos: positivo `#4ADE80`, negativo `#F87171`, neutro `#A3A3A3`.
2. **Tipografia numérica tabular obrigatória:**
   - Todos os valores monetários, percentuais, pesos e totais devem usar família monospace (`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`) com `font-variant-numeric: tabular-nums` e alinhamento à direita em tabelas para conferência rápida.
3. **Hierarquia do rendimento consolidado:**
   - O rendimento consolidado do mês e do ano deve exibir o valor com **2 casas decimais em destaque** (`1,03%`) acompanhado imediatamente ao lado do valor com **4 casas decimais exatas** (`1,0347%`) em estilo sutil.
4. **Minimalismo funcional:**
   - Zero animações pesadas, zero gradientes decorativos, zero modais complexos; foco total em leitura e validação rápida dos números.
