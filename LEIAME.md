# Race

Jogo de corrida sem fim para celular. O carro acelera sozinho; você troca de faixa **inclinando o celular** e segura **FREIO** nas curvas fechadas. A pista tem curvas e 3 faixas com carros para desviar. A partida acaba na **3ª batida**. O placar é a distância percorrida; o recorde fica guardado no aparelho.

## Como jogar

- **Inclinação (padrão):** segure o celular do jeito que for confortável durante a contagem 3-2-1. Essa posição vira o "centro". Incline para a direita ou para a esquerda para trocar de faixa. Funciona em pé ou deitado.
- **Freio:** o botão vermelho, embaixo à direita. Segure enquanto quiser frear.
- **Curvas:** a curva empurra o carro para fora. Nas curvas fechadas, em alta velocidade, só dá para ir para a faixa de dentro freando um pouco.
- **Grama:** dá para sair da pista, mas na grama o carro fica lento.
- **Batida:** você perde uma vida e o carro pisca por 2 segundos. Nesse tempo não bate de novo.
- **Dificuldade:** a velocidade máxima, o número de carros e as curvas fechadas aumentam com a distância. O nível máximo chega por volta de 9 km.
- **Opções no menu:** Inclinação ou Toque (tocar na metade esquerda ou direita da tela), "Inverter inclinação" e Som.
- **No computador:** setas (ou A/D) para virar, seta para baixo ou espaço para frear, P ou Esc para pausar.

## Como abrir no celular

**Pelo navegador:** abra **https://dashboard-cco.github.io/Race/** no celular. Dá para usar "Adicionar à tela inicial" para ter um atalho.

- A inclinação usa o sensor de movimento do celular, e o navegador **só libera esse sensor em página https**, como a do GitHub Pages.
- Se o sensor não responder, o jogo avisa e passa sozinho para o controle por toque.
- No iPhone, o Safari pergunta se pode usar o sensor: toque em "Permitir".
- Aberto pelo endereço do computador na rede (http://192.168…), o jogo roda, mas só por toque.

**Pelo APK (Android):** o app abre a mesma página, sem precisar de internet.

1. No celular, baixe a versão mais nova em **https://github.com/dashboard-cco/Race/releases/latest/download/Race.apk**. Outra opção é passar o `dist\Race.apk` deste PC por cabo USB, Google Drive ou WhatsApp.
2. Toque no arquivo. Na primeira vez, o Android pede para **permitir instalar apps desta origem**. Permita para o app que abriu o arquivo (Arquivos, Drive ou WhatsApp).
3. Abra o "Race" pelo ícone. Funciona do Android 7 em diante.

Para atualizar, instale o APK novo por cima do antigo: o recorde é mantido. O APK é assinado com a chave de teste do Android, que serve para instalar direto. Para publicar na Play Store seria preciso uma chave própria.

Para testar no computador, basta abrir o `index.html` no navegador.

## Gerar o APK

```
powershell -ExecutionPolicy Bypass -File apk\build_apk.ps1
```

O script copia `index.html` e `js/` para dentro do app (`apk/assets/web`, só uma cópia) e compila com o Flutter e o Java 21 de `E:\Claude\Utilidades\Dev`. O resultado sai em `dist\Race.apk`. Como o caminho tem acento ("Digitação") e o compilador do Dart não aceita, a compilação passa por uma unidade virtual `R:`, criada e removida pelo próprio script (mesma solução do `app_finanças`). Sempre que mudar o jogo, gere o APK de novo.

## Testes

```
node --test tests/
```

(ou `npm test`). São 20 testes das regras do jogo: pista sem fim, aceleração, freio, grama, curva, batidas, fim de jogo e mapeamento da inclinação. Dois deles servem de **prova de que o jogo é justo**:

- toda fileira de carros deixa uma faixa livre, a no máximo uma faixa de distância da fileira anterior;
- um "piloto robô" (`autopilot`) dirige 6 minutos em pistas diferentes sem bater.

Para ver o jogo andando sozinho, com o painel visível: `index.html?demo`. Para adiantar a partida 40 segundos: `index.html?demo&t=40`.

## Arquivos

| Arquivo | O que tem |
|---|---|
| `index.html` | Página, visual das telas (menu, pausa, fim de jogo) e painel |
| `js/logic.js` | Regras do jogo, sem desenho: pista, trânsito, batidas, robô, inclinação. Roda no navegador e no Node |
| `js/game.js` | Desenho da estrada em pseudo-3D (canvas), carros e árvores desenhados por código, som sintetizado, controles e telas |
| `tests/logic.test.js` | Testes das regras |
| `apk/` | App Android (Flutter) que abre a página em tela cheia; `build_apk.ps1` gera o APK; `icon.svg` é o desenho do ícone |

Não há imagens nem bibliotecas: tudo é desenhado por código. Só a fonte vem do Google Fonts; sem internet, o jogo usa a fonte do sistema.

## Ajustes

Os números do jogo ficam juntos em `js/logic.js`, no bloco `C`: velocidade, força das curvas, número de vidas, tempo entre fileiras de carros e sensibilidade da inclinação (`TILT_FULL_DEG`, em graus para virar tudo). Depois de mudar, rode os testes.

## Decisões (10/12/2026)

- **HTML no navegador.** Roda em Android e iPhone sem instalar nada, igual ao `Digitação.html`. As regras e o desenho ficam numa página só, fácil de testar no computador.
- **Todos os carros do trânsito andam na mesma velocidade.** Assim duas fileiras nunca se juntam e formam um paredão de 3 carros. A variedade está no modelo e na cor dos carros.
- **Regra da fileira:** com dois carros numa fileira, a faixa livre fica a no máximo uma faixa de **todas** as faixas livres da fileira anterior. Um teste de regressão pegou o erro da primeira versão, que olhava só uma delas e às vezes exigia pular duas faixas a tempo.
- **Força da curva calibrada** (`CENTRIFUGAL = 0.12`): no máximo da velocidade, a faixa de dentro numa curva fechada ainda é alcançável, só que devagar. Frear ajuda.
- **APK = a mesma página dentro de um app** (Flutter + WebView, o navegador embutido do Android). Não há segunda versão do jogo para manter: as regras e os testes valem para os dois. O app fica em tela cheia, mantém a tela acesa e funciona sem internet.
