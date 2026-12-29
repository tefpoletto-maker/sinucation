# HANDOFF: SINUCA ROGUE (título provisório)

Data do handoff: 28/12/2026
Estado: protótipo jogável em um único arquivo HTML, testado só manualmente e por capturas automatizadas de tela.

---

## 1. O QUE É O JOGO

Videogame de sinuca com estrutura de roguelike, inspirado em **Balatro** (pontuação "fichas × mult", loja entre rodadas, bolas e tacos com atributos) e com visual **3D pixelado** inspirado em **CloverPit** (ambiente escuro e sujo, baixa resolução, luz quente e pendurada, vinheta e linhas de TV antiga).

Pedido original do cliente: variações de número e disposição dos buracos, tamanho e formato da mesa, número e atributos das bolas, atributos das mesas e tacos com atributos e status distintos.

Há dois modos:

1. **Roguelike (solo):** 8 rodadas com meta de pontos crescente. Cada rodada tem uma mesa diferente e um número limitado de tacadas. Entre rodadas há uma loja.
2. **Duelo 8-ball (2 jogadores, mesmo aparelho):** sinuca de 15 bolas numeradas, com a bola 8 letal se cair antes da hora, e **cartas de poder** que dão bônus a quem joga ou prejudicam o oponente (inclui cigarro e cerveja).

---

## 2. INVENTÁRIO DE ARQUIVOS

| Arquivo | O que é |
|---|---|
| `sinuca-rogue.html` | **Código-fonte legível** (263 linhas, ~31 KB). Carrega o Three.js r128 pela CDN cdnjs. É a fonte da verdade. |
| `Sinuca-Rogue.html` | **Versão executável offline** (~620 KB). É o mesmo código com o Three.js embutido. Abre com duplo clique em qualquer navegador moderno. |
| `HANDOFF-Sinuca-Rogue.md` | Este documento. |
| `9-final-tacada.png`, `10-fx-forca-cerveja.png` | Capturas de referência visual (celular, 390×844). |

Também existe uma **versão publicada** como artefato do Claude: https://claude.ai/artifact/RuqPunBs7Xx9ZYQ7XrnGxK. Ela é privada da conta que a criou até o dono compartilhar. Para a nova equipe, o caminho recomendado é trabalhar a partir dos arquivos acima.

Para regenerar o offline a partir do fonte: trocar a tag `<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js">` pelo conteúdo inteiro de `three.min.js` (pacote npm `three@0.128.0`, arquivo `build/three.min.js`) dentro de `<script>...</script>`.

---

## 3. COMO RODAR E TESTAR

- **Jogar:** abrir `Sinuca-Rogue.html` no navegador. No celular, funciona por toque.
- **Controle:** arrastar para trás, como um estilingue, a partir de qualquer ponto da tela, e soltar. A direção da tacada é oposta ao arrasto e a força é proporcional ao comprimento (mínimo 14 e máximo 110 unidades da mesa; abaixo do mínimo a tacada é cancelada).
- **Menu inicial:** "Modo Roguelike" ou "Duelo 8-ball (2 jogadores)".
- **Testes automatizados de tela (como foi feito até agora):** Playwright (Python) com Chromium e a flag `--use-gl=swiftshader --enable-unsafe-swiftshader` (necessária para WebGL sem GPU). Como o ambiente de teste não tinha acesso à CDN, o `three.min.js` do npm foi servido localmente por interceptação de rota. Todas as funções e o estado do jogo são **globais**, então os testes dirigem o jogo por `page.evaluate`, por exemplo `vsStart()`, `play(0)`, `newRun(); pickT(); go(0)`, e leem ou alteram `S`.
- Não existem testes unitários. A validação foi manual e por capturas de tela.

---

## 4. REGRAS E SISTEMAS

### 4.1 Modo Roguelike

- 8 rodadas. Metas de pontos por rodada: **40, 90, 170, 300, 520, 850, 1400, 2300** (valores iniciais, não balanceados).
- Começa com **4 tacadas por rodada**, **$4**, mult base 1 e um baralho de 7 bolas (5 Comuns, 1 Pesada, 1 Leve).
- Cada rodada: o jogador escolhe 1 entre **2 mesas** sorteadas das 6 disponíveis. Todas as bolas do baralho são dispostas em triângulo.
- **Pontuação de um tiro = fichas × mult** (arredondado).
  - O tiro começa com fichas 0 e mult = 1 + mult base (upgrades) + mult do taco.
  - Cada bola encaçapada soma fichas = fichas da bola + fichas do taco + (fichas por tabela da mesa × tabelas que a bola bateu antes de cair).
  - E soma mult = mult da bola + (mult por tabela da bola Ricochete × tabelas) + mult por bola da mesa + bônus do buraco + **combo** (a partir da 2ª bola do mesmo tiro, soma o valor de combo da mesa).
  - Ouro: bola Ouro e mesa Diamante dão dinheiro na hora.
  - Explosiva: ao cair, empurra bolas num raio de 110 com impulso de 450.
- **Falta (branca encaçapada):** o tiro vale metade e a branca volta ao ponto inicial.
- Acabaram as bolas de objeto: o triângulo é remontado de graça.
- A rodada termina assim que os pontos acumulados atingem a meta. Prêmio: **$3 + tacadas restantes**. Se as tacadas acabarem sem bater a meta, fim de jogo. Vencer a rodada 8 é a vitória da run.
- **Loja** (3 ofertas sorteadas; "Trocar ofertas" custa $2): bolas (exceto Comum), tacos que o jogador ainda não tem, "Giz extra" (+1 tacada por rodada, $8) e "Giz vermelho" (+0,5 mult base, $6). O baralho tem teto de **15 bolas**. O jogador pode ter vários tacos e alterna entre eles com o botão "Trocar taco" antes de tacar.

### 4.2 Modo Duelo 8-ball (2 jogadores, hotseat)

- Mesa fixa (Clássica), taco Madeira para os dois, 15 bolas numeradas: 1 a 7 (lisas), 9 a 15 (listradas) e a **8 preta no centro do triângulo**.
- **Grupos:** a primeira bola encaçapada (sem falta) define o grupo do jogador (lisas ou listradas); o oponente fica com o outro.
- **Vez:** continua jogando quem encaçapou pelo menos uma bola do próprio grupo sem faltar. Caso contrário a vez passa. Branca encaçapada passa a vez e a branca volta ao ponto inicial.
- **Bola 8 letal:** quem encaçapa a 8 vence **somente** se já limpou o próprio grupo, não faltou no mesmo tiro e não encaçapou bola própria depois da 8 no mesmo tiro. Em qualquer outro caso, perde na hora.
- **Cartas:** cada jogador começa com 1 carta aleatória e ganha **1 carta por bola do próprio grupo encaçapada** (máximo 4 na mão). As cartas são usadas **antes de tacar** e afetam a próxima tacada de quem as recebe. Efeitos acumulam e são consumidos no tiro.

| Carta | Alvo | Efeito |
|---|---|---|
| Força Total | você | potência ×1,5 |
| Cigarro | você | mira perfeita (sem desvio), guia de mira com o dobro do alcance, potência ×0,75 |
| Cerveja | você | potência ×1,4 e desvio extra de ±0,09 rad |
| Tacada Extra | você | mantém a vez depois da tacada, mesmo errando |
| Tontura | oponente | desvio extra de ±0,12 rad na próxima tacada dele |
| Fraqueza | oponente | potência ×0,6 na próxima tacada dele |
| Fumaça | oponente | sem linha de guia de mira na próxima tacada dele |

---

## 5. CONTEÚDO (TABELAS DE DADOS NO TOPO DO CÓDIGO)

Bolas, tacos e mesas são **dados** (objetos `BOLAS`, `TACOS`, `MESAS`). Criar conteúdo novo é adicionar uma entrada. As cartas ficam em `CARTAS` (bloco do duelo) e os efeitos visuais em `CFX`.

**Bolas** (`BOLAS`): fichas, mult, massa, raio, preço e efeito. Comum (5 fichas); Pesada (12 fichas, massa 2,2, raio 10,5); Leve (3 fichas, +0,5 mult, massa 0,6, raio 7); Ricochete (+0,5 mult por tabela); Ouro (+$2 ao encaçapar); Explosiva (empurra vizinhas); Multi (+2 mult).

**Tacos** (`TACOS`): `pot` (potência), `pre` (precisão: define o desvio aleatório e o alcance da guia), `m` (massa da branca), `ch` (fichas por bola), `mu` (mult base). Madeira (equilibrado); Carbono (pot 1,3, menos preciso); Pesado (branca com massa 1,8); Precisão (pot 0,8, mira perfeita, +0,5 mult); Apostador (+3 fichas por bola, impreciso).

**Mesas** (`MESAS`): polígono da mesa (`pl`), buracos (`pk`, com mult extra opcional), raio do buraco (`pr`), atrito (`f`), elasticidade das tabelas (`b`), combo (`cb`), fichas por tabela (`pb`), mult por bola (`pm`), dinheiro por bola (`au`), posição do triângulo (`rk`) e da branca (`cu`).

| Mesa | Formato e buracos | Atributo especial |
|---|---|---|
| Clássica | retângulo, 6 buracos | padrão |
| Quadrada | quadrado, 4 cantos + 1 central | buraco central +2 mult |
| Octógono | octógono alongado, 4 buracos | tabelas muito elásticas: +2 fichas por tabela |
| Em L | formato de L (côncavo), 5 buracos | atrito baixo (gelo) e combo +1 mult |
| Diamante | losango, 4 buracos grandes | +$1 por bola |
| Corredor | retângulo estreito, 6 buracos | atrito alto e +0,5 mult por bola |

---

## 6. ARQUITETURA TÉCNICA

**Tudo em um arquivo HTML** (HTML + CSS + JS, sem build). O JS está em seções comentadas, nesta ordem: DADOS, UTIL, ESTADO DA RUN, HUD, TACADA, FÍSICA, LOJA, DUELO, VISUAL 3D, EFEITOS DAS CARTAS, DESENHO (fallback 2D) e o loop principal.

### Estado e fluxo
- Estado global em `S` (recriado por `newRun()` ou `vsStart()`). Fases em `S.ph`: `menu`, `aim` (mirando), `move` (bolas em movimento), `wait` (pausa curta entre tacadas) e `end`.
- A interface fora da mesa (HUD, cartas, loja, menus) é HTML por `innerHTML` (`hud()`, `vsHud()`, `shop()`, `show()`).
- O **modo duelo reaproveita** a física, a entrada, o 3D e o loop do roguelike; as diferenças são desvios por `if(S.vs)` em `hud`, `pocket`, `endShot`, `ball` e `pt`/disparo.

### Física (2D, própria)
- Espaço lógico **360×520**. Raio de bola padrão 8,5.
- Passo fixo de **1/300 s** com acumulador (dt do quadro limitado a 0,033 s).
- Colisão bola×bola elástica com massas (restituição 0,96). Colisão bola×parede por **ponto mais próximo em cada segmento do polígono** (funciona para mesas côncavas). Cada batida em parede com velocidade normal > 40 conta como "tabela" para a bola.
- Atrito: amortecimento linear (1,5 × atrito da mesa) mais desaceleração constante (40 × atrito). A bola para abaixo de 8 unidades/s.
- Velocidade da tacada = (arrasto/110) × 1000 × potência do taco × modificadores. Desvio aleatório = ±((1 − precisão) × 0,1 + desvios extras), exceto com mira perfeita.
- Buraco: a bola cai quando o **centro** entra no raio do buraco.
- O tiro termina quando todas as bolas estão paradas.

### Renderização 3D pixelada (Three.js r128)
- O mundo é renderizado em **180×260** (sem antialias) e ampliado 2× com `drawImage` sem suavização para o canvas 360×520, que também usa `image-rendering: pixelated`. Isso dá os pixels grandes.
- Câmera em perspectiva inclinada (fov 38, posição 0/745/380 olhando para 0/0/20). Luz ambiente fria, **spot quente** de cima com leve tremor aleatório, neblina e piso escuro.
- A **mesa é gerada em 3D a partir do polígono**: corpo extrudado, feltro, trilhos orientados pelo sentido do polígono (fórmula do laço) e discos pretos nos buracos (anel dourado no buraco com bônus).
- **Bolas:** esferas de baixo polígono com textura 64×32 gerada em canvas, filtro `Nearest` (cor por número, listradas de 9 a 15, bolinhas brancas para ver o giro). Rolam de verdade (rotação em torno do eixo perpendicular à velocidade) e têm sombra circular.
- **Números nas bolas:** discos 2D desenhados por cima, na posição projetada de cada bola, ordenados por profundidade. No roguelike a **cor do disco indica o tipo da bola** e a cor da bola vem do número (numeração = posição no baralho + 1, estável entre rodadas). No duelo o disco é branco. Os números não rolam junto com a bola (decisão por legibilidade na baixa resolução).
- Pós-efeitos 2D por cima: vinheta e linhas de varredura. A linha de mira (pontilhada, projetada) e o texto flutuante de pontos são 2D; o **taco é um cilindro 3D**.
- **Entrada em 3D:** o ponteiro é convertido para coordenadas da mesa por raycast contra o plano na altura das bolas (`pt(e)`).
- **Fallback:** se o Three.js ou o WebGL falhar, o jogo desenha em 2D (`draw`), sem efeitos das cartas e sem a cor de tipo no disco.

### Efeitos visuais das cartas
- Partículas em coordenadas da mesa (`PT`), anéis expansivos (`RG`) e clarão de tela (`FLH`), configurados em `CFX`. As partículas são quadrados (estética pixel).
- Disparo ao usar a carta (`burst`) mais **efeitos contínuos enquanto a carta está ativa** para o jogador da vez (`S.P[i].m.fl`):
  - Força Total: faíscas, aura pulsante e anel.
  - Cerveja: bolhas e espuma, e a tela fica com visão dupla balançando.
  - Cigarro: fumaça e brasa piscando.
  - Tacada Extra: pontos ciano em órbita.
  - Tontura: estrelas girando sobre a branca e espiral roxa.
  - Fraqueza: tom azulado e partículas caindo.
  - Fumaça: névoa cobrindo a mesa.
  - Cartas contra o oponente: o efeito dispara no centro da mesa e persiste até ele tacar.

### Restrições do ambiente publicado (se for reutilizar o artefato)
A página publicada só aceita scripts externos de cdnjs, jsdelivr, tailwind e jquery (versão fixa) e Google Fonts; não tem `window.storage` nem chamadas à API da Anthropic. `localStorage` funciona, mas é por navegador.

---

## 7. DECISÕES E PREMISSAS ASSUMIDAS

- Formato web de arquivo único para ter protótipo rápido e fácil de compartilhar. Não é uma decisão de arquitetura final.
- Retrato (portrait) pensado para celular: a mesa tem 360×520 e a câmera foi enquadrada para isso.
- A física é 2D e o 3D é só apresentação (fácil de trocar a camada visual sem mexer nas regras).
- O duelo é **hotseat** (dois jogadores no mesmo aparelho), com mesa fixa. Não foi pedido modo contra o computador nem online.
- Numeração do roguelike por posição no baralho, e disco colorido para o tipo da bola, para conciliar "todas as bolas coloridas e numeradas" com os tipos de bola do jogo.
- A bola 8 do duelo é "letal" conforme pedido; as demais regras oficiais de 8-ball foram simplificadas (ver limitações).
- Valores de metas, preços, probabilidades e atributos são **chutes iniciais** para ter algo jogável.

---

## 8. LIMITAÇÕES CONHECIDAS E DÍVIDA TÉCNICA

**Gameplay**
- Balanceamento do roguelike **não foi testado em partidas reais** (metas, preços, força das bolas e tacos).
- Duelo sem: falta por acertar primeiro a bola errada, bola na mão, cantar o buraco, reposição da 8 em caso de queda no saque e regras de saque. Bolas do oponente encaçapadas contam para ele, mas não dão carta a quem tacou.
- Não há salvamento de progresso, placar de recordes, pausa, áudio, tutorial nem opções.
- Sem inteligência artificial (não dá para jogar o duelo sozinho).
- A posição inicial do triângulo em mesas não retangulares (Em L, Octógono, Diamante) foi ajustada à mão; vale conferir se nenhuma bola nasce encostada na parede.

**Visual**
- Os efeitos de **Cigarro, Tacada Extra e Fraqueza** não foram conferidos visualmente em captura de tela (só Força Total, Cerveja, Tontura e Fumaça foram). Nenhum erro de script foi registrado.
- Se duas cartas são usadas muito rápido, os textos flutuantes se sobrepõem.
- Em mesas largas o enquadramento da câmera deixa os buracos de baixo perto da borda; o aspecto é aceitável no celular, mas merece revisão.
- A cor da mesa Octógono (roxa) destoa da paleta suja do CloverPit.
- A fonte pixelada (Press Start 2P) vem do Google Fonts; offline cai para fonte monoespaçada comum.
- Desempenho em celulares fracos não foi medido.

**Código**
- Código muito denso, com estado e funções globais, sem módulos e sem testes. Funciona bem para protótipo, mas dificulta manutenção e trabalho em equipe.
- A interface HTML é reconstruída por `innerHTML` a cada atualização.
- Three.js r128 é antigo (escolhido por estabilidade na CDN); atualizar exige ajustes de API.

---

## 9. PRÓXIMOS PASSOS SUGERIDOS (BACKLOG)

**Prioridade alta**
1. Jogar várias partidas e **balancear** metas, preços e atributos. Registrar números reais.
2. Fechar as regras do duelo (falta por primeiro contato, bola na mão, saque) e testar casos extremos da bola 8.
3. Conferir os efeitos que faltam (Cigarro, Tacada Extra, Fraqueza) e corrigir sobreposição de textos.
4. **Áudio** (taco, colisão, caçapa, cartas) e **salvamento** de progresso e recordes.

**Prioridade média**
5. "Curingas" estilo Balatro (itens passivos com efeitos de regra) e mais cartas, bolas, tacos e mesas.
6. Efeito (spin) na bola branca.
7. Modo duelo contra o computador e tutorial.
8. Padronizar a identidade visual CloverPit (paleta, props na cena, mais atmosfera) e opção de ajustar a resolução dos pixels.

**Prioridade a decidir (produto/tecnologia)**
9. Decidir a plataforma final: seguir na web (modularizar com Vite/TypeScript) ou migrar para engine (Godot, Unity ou outra). Para publicar em loja: empacotar com Electron (Windows) ou Capacitor (Android/iOS), ou exportar direto pela engine.
10. Multiplayer online no duelo.
11. Separar a lógica de regras (pura, testável) da apresentação, e cobrir física e pontuação com testes automatizados.

---

## 10. HISTÓRICO DOS PEDIDOS DO CLIENTE (ORDEM CRONOLÓGICA)

1. Videogame de sinuca estilo Balatro, com variações de buracos, mesas, bolas, atributos e tacos, programado do zero.
2. Modo de 2 jogadores com 15 bolas numeradas (1 a 7, 9 a 15), bola 8 letal e cartas de poder (power ups, debuffs, cigarro e cerveja).
3. Captura de tela do jogo.
4. Visual 3D pixelado estilo CloverPit e todas as bolas coloridas e numeradas, inclusive no roguelike.
5. Efeitos visuais para os powerups e um documento executável.
6. Este handoff (a nova equipe assume o desenvolvimento).

---

## 11. PRIMEIROS PASSOS PARA A NOVA EQUIPE

1. Abrir `Sinuca-Rogue.html` e jogar os dois modos no celular e no computador.
2. Ler o fonte `sinuca-rogue.html` na ordem das seções comentadas (começando pelos dados no topo).
3. Rodar o jogo com o Playwright como descrito na seção 3 para ter um ciclo de teste visual.
4. Reunir o time para decidir a plataforma final (item 9 do backlog) antes de investir em recursos grandes.
5. Reservar uma sessão de balanceamento com partidas reais antes de adicionar conteúdo novo.
