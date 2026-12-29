# Sinucation: Biblioteca de Ativos Abertos, Codigos MIT e Arquitetura de Personalizacoes

**Estudio:** Tefo Games (subdivisao Cames)
**Politica de Licenciamento Comercial (Play Store e Steam):** Apenas codigo aberto permissivo (**MIT**, **Apache 2.0**, **BSD**) e ativos **CC0 1.0 (Dominio Publico)** ou pacotes comerciais *royalty-free* adquiridos regularmente. Proibido datamine de jogos comerciais e codigo copyleft restritivo (**GPLv3**).

## 1. Mapa de Repositorios e Bibliotecas Abertas Aproveitaveis

### 1.1 Motores, Fisica e Shaders (Codigo Aberto Permissivo)

| Recurso / Repositorio | Licenca | O Que Aproveitar Diretamente no Sinucation |
| :- | :- | :- |
| **Three.js Addons Oficiais** (`OrbitControls`, `GLTFLoader`, `SkeletonUtils`, `BufferGeometryUtils`) | MIT | Controle orbital amortecido com pinca touch nativa, carregamento `.glb` assincrono, clonagem de esqueletos animados e fusao de malhas estaticas para manter <80 draw calls no Android. |
| **Equacoes Academicas Publicas de Bilhar** (*Han 2005*; *Mathavan et al. 2010*) | Dominio Publico Cientifico | Formulas matematicas abertas de transicao deslizamento/rolamento, *throw* (desvio por atrito no contato bola a bola) e reflexao de tabela com *running/check side-spin*. (Nota: implementar direto das equacoes publicadas, nunca copiando `tailuge/billiards` que e GPLv3). |
| **Pipeline PSX / Dither Low-Fi** (Bayer 4x4 + Quantizacao 15-bit + Affine/Vertex Snap opcional) | MIT | Renderizacao offscreen em `310p a 350p` com `NearestFilter`, quantizacao RGB de 30 niveis, matriz ordenada Bayer 4x4 e vinheta em passe unico de fragment shader (economia de >75% de fill-rate mobile). |
| **WebAudio Physical Impact Synthesis + CC0 Foley** (`plinkfx` / Freesound CC0) | MIT / CC0 | Camada hibrida: amostras `.ogg`/`.wav` curtas CC0 de taco, resina fenolica e couro combinadas com modulacao procedural de pitch por massa (chumbo grave, vidro cristalino) e velocidade de impacto. |

### 1.2 Bibliotecas de Modelos 3D `.glb` em Dominio Publico (CC0)

| Fonte | Licenca | Categorias Ja Validadas / Baixaveis |
| :- | :- | :- |
| **Quaternius CC0 Archive** (`quaternius.com` / espelho MIT `trebeljahr/quaternius-showcase`) | CC0 1.0 | **19 modelos `.glb` ja integrados localmente:** Cao Caramelo rigado (`8 clips`), Gato de Rua rigado (`8 clips`), 3 arquétipos humanos rigados (Rivais + Transeuntes Bebados), mesa e cadeiras plasticas de bar, banquetas, engradados, barril, prateleira de bar, TV de tubo, poste de rua, lixeira, cranio, vela de sangue, pilha de fichas e garrafa. |
| **Kenney 3D Kits** (`kenney.nl` / espelho CC0 `shorepine/kenney`: `3d/food`, `3d/mini-arcade`, `3d/retro-urban`, `3d/furniture`) | CC0 1.0 | Garrafas de cerveja/litrao, latas, copos, cacambas de lixo urbano (`dumpster`), cabos eletricos pendentes, paletes de madeira, fliperamas/maquinas de canto de bar e portas metalicas. |
| **Poly.pizza & Sketchfab (Filtro CC0)** | CC0 1.0 | Props unitarios extras (cinzeiros sujos, macos de cigarro, caixas registradoras antigas, ventiladores de parede enferrujados, radinhos de pilha). |
| **Itch.io PSX / Retro Dive Bar Packs** (ex.: kits *PSX Bar / Diner / Horror Props* com licenca comercial explicita) | Royalty-Free Comercial | Caso a Tefo Games queira comprar packs baratos ($3 a $10) com texturas `128x128` pintadas a mao estilo PS1, basta soltar os `.glb` em `www/assets/models/`. |

## 2. Taxonomia Completa de Personalizacoes e Mutacoes ("O Balatro de Sinuca")

Para que cada partida comece como sinuca reconhecivel de boteco e termine em um ritual absurdo com altissima rejogabilidade (e forte apelo de colecao/monetizacao limpa na Play Store e Steam), a personalizacao divide-se em **5 Eixos Modulares**:

### 2.1 Camada Tripla nas Bolas (Inspirada em Enhancement + Edition + Seal do Balatro)

Em vez de criar 200 bolas isoladas dificeis de ler na tela do celular, cada bola do conjunto do jogador pode combinar **ate 3 camadas visuais e mecanicas independentes**:

1. **Nucleo / Material (Muda a Fisica da Bola):**
   * *Marfim Sujo:* Massa 1.0, comportamento classico.
   * *Chumbo Bruto:* Massa 2.45, raio +18%, esmaga travas/tabuas e empurra aglomerados sem frear.
   * *Vidro Fino:* Massa 0.65, super veloz; encacapa-la concede 1 Sabotagem imediata (mas trinca se bater em espinhos).
   * *Borracha Industrial:* Restituicao 1.35x; quica loucamente em tabelas e pinos gerando combos acidentais.
   * *Polvora / Mina:* Detona onda de choque ao cair na cacapa e arranca 1 Vida Fisica direta do rival.
   * *Mercurio Liquido:* Ignora zonas de lentidao (cerveja/lama) e desliza sem perder embalo.
   * *Osso / Caveira:* Se o rival encostar nela primeiro, sofre falta dobrada.
2. **Acabamento / Verniz (Muda Visibilidade e Passivo):**
   * *Fosco de Bar:* Padrao sem custo.
   * *Fosforescente (Neon de Boteco):* Continua 100% visivel com linha guia mesmo sob *Apagao de Fumaca*!
   * *Imantado (Cobalto):* Sente atracao suave pelas cacapas abertas ao passar perto da boca.
   * *Etereo (Fantasma):* Permite que a branca atravesse bolas inimigas na linha de tiro sem cometer falta de primeiro contato.
   * *Dourado (Ouro Velho):* Paga `+$3` na hora em que cai.
3. **Carimbo / Adesivo de Bar (Gatilho de Evento no Impacto):**
   * *Selo Parasita:* No primeiro impacto forte contra bola comum do rival, pinta e converte aquela bola para o seu grupo.
   * *Selo Duplicador (Trinca):* Na primeira tacada em que cair, deixa uma mini-bola clone extra do seu grupo na mesa (ou limpa 2 bolas de uma vez).
   * *Selo Vampiro:* Se cair apos bater em pelo menos 2 tabelas, restaura +1 Vida Fisica sua.
   * *Selo Ficha Furada:* Gera `+$1` a cada tabela tocada antes de cair.

### 2.2 Personalizacao Modular de Tacos (Cabo + Virola/Ponteira + Giz)

O taco funciona como a "arma principal" do jogador, podendo tanto ter **arquétipos prontos** quanto **modificacoes de bancada** entre mesas:
* **Arquétipos de Taco:** *Taco de Boteco* (equilibrado), *Marreta de Chumbo* (+38% potencia e impacto pesado), *Mira de Ferro / Sniper* (previsao longa pos-colisao sem tremor), *Taco Curvo de Masse* (2.25x spin e curva acentuada), *Cano Serrado* (pulso de onda de choque na saida que espalha bolas coladas), *Taco Telescopico de Beco* (alcance extra sem perda em bolas coladas na tabela).
* **Ponteiras / Virolas acoplaveis:** *Couro Seco* (padrao), *Virola de Bronze* (quebra tabuas com metade da forca), *Borracha Macia* (+35% puxadinha/backspin), *Ponta Farpada* (transfere sangramento/desvio se bater em bola do rival).
* **Fitas e Cosmeticos de Cabo (Meta-progressao / Loja Visual):** Fita isolante preta, cabo encapado com jornal velho, madeira de lei entalhada, adesivos de cerveja vintage, taco de bambu torto.

### 2.3 Mutacoes de Mesa, Pano e Cacapas (A Arena Viva)

* **Formatos Poligonais:** Retangular Classica (2:1), Hexagono Frigorifico, Ampulheta Enferrujada, Beco Torto em L, Cruz do Subsolo, Octogono de Rinhas, Arena Circular de Poco Unico.
* **Superficies e Manchas no Pano:** Pano Verde Puido, Pano Vermelho de Cabaré, Pano Azul de Rodoviaria; manchas localizadas de *Cerveja Choca* (freio), *Placa de Gelo* (deslize), *Remendo de Lixa* (curva de spin 2.4x), *Oleo de Motor* (deriva senoidal) e *Pintura Desbotada de Patrocinio de Bar* no centro do feltro.
* **Cacapas Mutantes:** *Normal*, *Cacapa de Ouro* (`+$2`), *Boca com Dentes* (cospe tiros lentos), *Portal Cruzado* (teleporta mantendo e acelerando o vetor), *Entabuada* (exige pancada forte para arrombar as tabuas), *Poco Gravitacional* (atrai tudo ao redor), *Cacapa Ambulante* (desliza lentamente ao longo da tabela a cada turno).

### 2.4 Sabotagens Diegeticas de Borda e Amuletos de Balcao

* **Sabotagens Ativas (ate 4 na bandeja):** *Cigarro Solto* (+1 Vida e limpa debuffs), *Dose de Cachaca no Copo Americano* (+42% forca com leve balanco), *Giz Batizado com Sebo* (faz o taco do rival espirrar torto), *Cadeado Enferrujado* (tranca cacapa por 2 turnos), *Apagao de Fumaca* (apaga guia e dobra erro do rival), *Serra de Ferro* (dobra dano de Vida por 2 turnos), *Ima de Bolso* (cacapas puxam suas bolas no tiro), *Moeda no Pano* (planta um pino metalico temporario na frente da bola do rival!).
* **Amuletos Passivos ("Patuas de Boteco", ate 4 na quina):** *Pe de Coelho Podre* (salva 1a falta por mesa), *Olho de Vidro* (+75% linha guia), *Pregos na Cacapa* (+1 dano em scratch do rival), *Molar de Ouro* (`+$` por cacapa e tabela), *Mola de Caminhao* (+22% tabela), *Polvora Seca* (combo de 2 bolas gera sabotagem), *Coleira do Caramelo* (sempre que voce fica com 1 Vida, o Caramelo late e assusta o rival aumentando o erro da IA em +60%!).

### 2.5 Personalizacao Cultural do Boteco (Meta-Progressao & Marketing BR)

Elementos de forte identificacao brasileira (seguindo o caminho validado por *Capote* na Steam, mas na chave noturna/sombria de *Buckshot* e *CloverPit*):
* **Mascotes Reativos:** *Cao Caramelo* (coleiras, bandana, pote de racao/osso que da sorte) e *Gato de Rua* em cima dos engradados.
* **Ambiente do Bar:** Cartazes trocaveis no azulejo (`FIADO SO AMANHA`, `PROIBIDO APOSTAR A MAE`, tabelas de torneio riscadas a giz), TV de tubo sintonizando chuvisco ou futebol de madrugada, radinho tocando brega/industrial lo-fi abafado, porta de aco meia-aberta com bebados passando na calcada.
