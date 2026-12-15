# Tasks: Importação Multi-Instituição de Planilhas e Relatórios

> feature: importacao-multi-instituicao

## T-010 — Criar parsers puros de CSV, XLSX e PDF em src/domain/file-parsers.js [concluida]

- Refs: US-012, AC-023, AC-024
- Arquivos: src/domain/file-parsers.js, src/pdf-reader.js, tests/multi-bank-import.test.js, tests/bank-pdf-parsers.test.js
- Notas: Leitor ZIP+XML puro para .xlsx, leitor CSV/TSV com fallback Windows-1252 e extrator de texto PDF com FlateDecode injetável (zero dependências externas e sem acesso a DOM/BOM/storage).

## T-011 — Implementar perfis por banco, heurísticas e gravação atômica por instituição [concluida]

- Refs: US-013, AC-025
- Arquivos: src/domain/bank-profiles.js, src/domain/bank-pdf-parsers.js, src/domain/storage.js, tests/multi-bank-import.test.js, tests/bank-pdf-parsers.test.js
- Notas: Perfis de sinônimos por banco (XP, BTG, Safra, Itaú, Bradesco, Caixa, Santander, BB, C6, Inter, NU), detecção de blocos de classe, inferência heurística, mapeamento manual de colunas e replaceEntriesForInstitutions / replaceMonthEntries.

## T-012 — Integrar interface unificada "Importar Planilhas" na barra superior [concluida]

- Refs: US-013, AC-026
- Arquivos: index.html, src/styles.css, src/app.js, tests/multi-bank-import.test.js, tests/importer-backup.test.js
- Notas: Botão Importar Planilhas unificado, seletor de quantidade de bancos gerando N slots de upload individuais, mapeador de colunas/abas opcional, tabela de revisão consolidada editável e 3 modos de gravação no mês.
