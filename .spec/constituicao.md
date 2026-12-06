# Constituição — v1.0.0

## P-001 [DEVE] Zero dependências externas de runtime (HTML5, CSS3 e JS ES Modules puro)

Todo o código-fonte da aplicação em `src/` deve usar exclusivamente APIs nativas da Web e módulos ES relativos (`./` ou `../`), sem importar pacotes externos de terceiros ou Node built-ins no frontend.

- verificação(proibido): `(from\s+|import\s+|require\s*\(\s*)['"][^./]` em `src/**/*.js`

## P-002 [DEVE] Domínio de cálculo 100% puro em `src/domain/` sem acesso a `window`, `document` ou `localStorage`

Os módulos em `src/domain/` devem ser funções puras e agnósticas de ambiente, sem qualquer referência a globais de navegador ou APIs de armazenamento direto do navegador.

- verificação(proibido): `\b(window|document|localStorage)\b` em `src/domain/**/*.js`

## P-003 [DEVE] Cálculos financeiros determinísticos com precisão de centavos/escalonamento e retorno anual obrigatoriamente composto

Todos os cálculos financeiros devem evitar drift clássico de ponto flutuante (ex.: `0.1 + 0.2`) utilizando aritmética inteira escalonada em centavos, e o retorno anual deve ser calculado obrigatoriamente por composição geométrica sobre os meses com lançamentos.

- verificação(teste): @principle:P-003
