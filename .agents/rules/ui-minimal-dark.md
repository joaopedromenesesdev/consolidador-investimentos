# Regras de Interface Institucional Dark — Carvão Mineral & Private Banking

1. **Paleta institucional (Carvão Mineral + Cobalto Safira + Jewel Tones):**
   - Fundo base (canvas): `#0C0C0B` (carvão mineral neutro profundo — zero azulado de template IA; fallback/backdrop `#000000`).
   - Superfícies / cards / sidebar: `#161615` com highlight superior sutil (`inset 0 1px 0 rgba(255, 255, 255, 0.06)`).
   - Superfícies elevadas / inputs / cabeçalhos de tabela: `#1F1F1C` e `#22221F`.
   - Bordas sutis: `1px solid #2A2A27` (hover/focus em `#3A3A35` ou `#3478F6`; compatibilidade estrutural `#222222`).
   - Texto principal: `#F5F4F0` (marfim editorial); texto secundário / rótulos: `#A8A69E` / `#78766E`.
   - Cor de marca / ação primária: Cobalto institucional `#2563EB` (hover `#3478F6`), usada com parcimônia no logo, indicador ativo da sidebar, CTA `+ Novo Ativo` e barras de peso.
   - Sinais financeiros refinados: positivo `#2EBD85` (pill `#132920` / `#34C78A`), negativo `#DF665A` (pill `#291614` / `#F0948B`), alerta/abaixo do CDI `#E09B3D` (pill `#291E0E` / `#F2BC6D`).
   - Paleta de gráficos (Jewel Tones): `#3478F6` (cobalto), `#22A872` (esmeralda), `#E09B3D` (âmbar), `#8C6DF0` (índigo), `#DF665A` (coral), `#5C7C8E` (petróleo).
2. **Tipografia numérica tabular obrigatória:**
   - Todos os valores monetários, percentuais, pesos e totais devem usar família monospace (`"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`) com `font-variant-numeric: tabular-nums` e alinhamento à direita em tabelas para conferência rápida.
3. **Hierarquia do rendimento consolidado:**
   - Os números principais dos KPIs devem permanecer em marfim `#F5F4F0` para sobriedade Private Banking, destacando ganhos/alpha em pílulas semânticas sutis.
   - O rendimento consolidado do mês e do ano deve exibir o valor com **2 casas decimais em destaque** (`1,18%`) acompanhado imediatamente ao lado do valor com **4 casas decimais exatas** (`(1,1842%)`) em estilo sutil.
4. **Minimalismo funcional & fluxo sem poluição:**
   - Formulário de cadastro/edição de ativos em drawer lateral sob demanda (`+ Novo Ativo`), preservando a leitura executiva da tela principal.
   - Relatório de impressão A4 (`@media print`) em tema claro editorial Private Banking (`#FFFFFF` / `#F8FAFC` / `#0F172A`).
