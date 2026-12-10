# Race: regras para agentes

Jogo de corrida para celular em HTML + canvas, sem build e sem dependências na versão web. Leia o `LEIAME.md` antes de mudar algo.

## Comandos
- Testes (um comando): `node --test tests/`
- Ver rodando sozinho: abrir `index.html?demo` (ou `?demo&t=40` para adiantar 40 s)
- APK Android: `powershell -ExecutionPolicy Bypass -File apk\build_apk.ps1` → `dist\Race.apk`
- Site: https://dashboard-cco.github.io/Race/ (GitHub Pages, ramo `main`, raiz)

## Estrutura
- `js/logic.js`: regras puras (sem DOM), testadas no Node. Toda regra nova entra aqui, com teste.
- `js/game.js`: desenho, controles, som e telas. Não guarda regra de jogo.
- Constantes do jogo só no bloco `C` de `logic.js`; nada de número mágico solto.
- `apk/`: app Flutter que só abre a página. `apk/assets/web` é cópia gerada pelo script: não editar.

## Regras
- Código em inglês, telas e textos em português do Brasil.
- Não quebrar a justiça do jogo: os testes "traffic rows", "no wall of three cars" e "fair game" precisam passar.
- Bug corrigido = teste de regressão que falha sem a correção.
- O caminho tem acento: compilar o APK só pelo `build_apk.ps1` (unidade subst `R:`).
- O APK não vai para o Git (`dist/`); release só no fim do dia, com aprovação do dono.
