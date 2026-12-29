# Sinucation: Levantamento de Mercado, Ontologia, Sintaxe e Direcao de Prototipo

**Estudio:** Tefo Games (subdivisao Cames)
**Plataformas-alvo:** Mobile (Android / Google Play Store) e Desktop (Mouse e Teclado)

## 1. Levantamento Profundo: O Cenario Indie Atual (2024 a 2026)

O levantamento de mercado revelou uma lacuna clara entre 2024 e 2026: quase todos os "Balatros de sinuca" removeram o adversario e viraram quebra-cabecas solitarios de planilha, enquanto os jogos 3D low-poly de tensao diegetica (*Buckshot Roulette*, *CloverPit*, *Inscryption*) nunca exploraram uma campanha roguelike de sinuca mutante com sabotagem mutua. **Sinucation** ocupa exatamente essa intersecao.

### 1.1 Indies 3D Low-Poly Diegeticos e Sombrios (A Referencia Estetica e Psicologica)

| Jogo | Essencia e Estetica | Licoes Diretas para o Sinucation |
| :- | :- | :- |
| **Buckshot Roulette** (Mike Klubnika) | Duelo mortal em mesa suja de boate subterranea contra *The Dealer*. Shaders low-poly crocantes (posterizacao, dithering pesado, paleta esverdeada/ferrugem). | **Zero HUD tradicional:** vidas sao cargas fisicas num desfibrilador; itens (cigarro, cerveja, serra, algema, lupa) ficam fisicamente na mesa lateral. O peso das animacoes transforma probabilidade em tensao fisica. |
| **CloverPit** (Panik Arcade, Set/2025) | Cela enferrujada low-poly com caca-niqueis e caixa eletronico. Chamado pela critica de cruzamento entre *Balatro* e *Buckshot Roulette*. | Prova que **sinergias exponenciais (+150 amuletos para quebrar a maquina)** funcionam dentro de um ambiente 3D claustrofobico, sujo e opressivo, sem precisar de menus coloridos de cassino limpo. |
| **Inscryption: Ato 1** (Daniel Mullins) | Duelo de cartas na cabana escura contra Leshy (apenas os olhos brilhando no breu). | **O oponente do outro lado da mesa como juiz e trapaceiro.** A balanca de dentes fisica substitui barras de HP; as regras do jogo mutam no meio da campanha conforme a tensao sobe. |
| **Liar's Bar / Side Effects** | Mesas de bar clandestino em 1a pessoa com foco em blefe, leitura corporal e punicao fisica. | A presenca corporal de um rival reagindo aos seus erros e sabotagens cria engajamento emocional que nenhum placar abstrato consegue replicar. |
| **Capote: Truco e Boteco** (Luski Game Studio, Steam 2026) | Jogo brasileiro premiado (Gamescom Latam) que recria a alma do boteco raiz de esquina (cadeiras de plastico, litrao, cao caramelo, TV ligada e minigame casual de sinuca). | Prova o enorme poder de **marketing organico e identificacao cultural do boteco brasileiro**. Enquanto *Capote* e colorido e festivo, **Sinucation** leva esse mesmo boteco raiz para as **3h da madrugada** no filtro sujo e tenso de *Buckshot Roulette* e *CloverPit* (azulejo engordurado, porta de aco meia-aberta com bebados cambaleando na calcada, cao caramelo reagindo aos tiros e gato de rua nos engradados). |

### 1.2 Roguelikes de Sinuca e Fisica Pos-Balatro (Os Concorrentes Diretos)

| Jogo | Proposta Mecanica | Pontos Fortes | Falhas Criticas a Evitar |
| :- | :- | :- | :- |
| **Pool of Madness** (Bit Golem) | Sinuca 3D roguelike lovecraftiana em navio assombrado. A mesa vira altar com serras, minas, cranios nos buracos e escopeta para atirar nas bolas. | Fisica 3D solida como base seria para o caos; excelente contraste entre o silencio da mira e a explosao absurda dos modificadores. | Focado em horror cosmico solitario (barra de sanidade), sem duelo tatico contra um rival humanoide/trapaceiro e pensado apenas para PC. |
| **Rack and Slay** | Roguelike 2D de sinuca/masmorra onde a branca empurra bolas-monstro para buracos e espinhos (+100 itens). | Sessoes rapidas (15 a 30 min), fisica previsivel e obstaculos de mesa que afetam jogador e inimigos. | **Sem efeito (spin) na bola branca** (maior reclamacao na Steam, pois gera quedas inevitaveis da branca) e visual 2D simples com cara de jogo Flash. |
| **Ballardo** | Roguelike de sinuca `Pontos x Mult` com adesivos colados nas bolas, tacos e reliquias de mesa. | Boa variedade de tacos e modificadores incrementais colados diretamente nas bolas do conjunto. | **Solitario** (sem oponente) e criticado por linhas de mira automatizadas demais, reduzindo a expressao de habilidade real de sinuca. |
| **Ultrapool / Biryado** | Deckbuilders 2D caoticos de sinuca (*Cocktail* de fusao de bolas, buracos negros, multiplicadores gigantes). | Capturam bem a dopamina de quebrar as regras com bolas absurdas e reacoes em cadeia. | Abandonam cedo demais a sensacao tatil de sinuca real; viram pinball abstrato 2D sem tensao de duelo. |
| **Nine-Ball Roulette** (WaveBox) | Multiplayer inspirado em *Buckshot* aplicado ao bilhar 9-ball, com pulo, curva e itens de distracao. | Valida imediatamente o casamento tematico entre sinuca de risco e atmosfera *Buckshot*. | Focado em lobby multiplayer casual; itens sao quase cosmeticos (jogar giz na tela) e falta uma campanha roguelike profunda de mutacao de regras. |
| **Subpar Pool / Ballionaire** | Cruzamento de sinuca/minigolfe procedural com cartas modificadoras (*Subpar*) e fisica de cascata (*Ballionaire*). | Ensinam a regra de ouro dos roguelikes fisicos: quando o caos aumenta, ate ricochetes "errados" precisam acionar sinergias uteis, mantendo o ritmo acelerado. | Estetica leve/colorida, oposta ao clima sujo e tenso de porao clandestino. |

### 1.3 Diagnostico do Handoff Anterior (`sinuca-rogue.html`)

O prototipo legado cumpriu o papel de rascunho inicial (especialmente na ideia de gerar mesas 3D a partir de poligonos 2D e declarar bolas/mesas/tacos como tabelas de dados), mas carrega quatro limitacoes estruturais que nao devemos herdar:
1. **Esquizofrenia de Modos:** Separou o jogo em um modo *Roguelike solitario sem oponente* e um modo *Duelo 2 jogadores local sem roguelike e sem IA*. O briefing do **Sinucation** pede a fusao dos dois: campanha roguelike jogada **contra um adversario** com sabotagem mutua.
2. **Controle de Estilingue na Tela:** Arrastar em qualquer ponto mistura angulo e forca no mesmo gesto. Ao soltar o dedo no celular, a mira entorta; alem disso, a mao tampa a mesa e nao existe spin na bola branca.
3. **Fisica 2D Pura sem Giro:** Sem rotacao real da branca (*topspin*, *backspin*, *efeito lateral*), superficies como gelo, lixa ou cerveja derramada perdem metade da graca mecanica.
4. **Arquitetura Monolitica:** Tudo espremido em 263 linhas com estado global e reconstrucao de DOM via `innerHTML`, inviavel para iterar escopo com qualidade na metodologia Cames.

## 2. Intuito, Ontologia e Sintaxe do Sinucation

### 2.1 O Intuito (A Experiencia Central)

* **Intimidacao e Malandragem de Mesa:** Sinuca de aposta nao e xadrez silencioso; e guerra psicologica. Voce joga encarando uma figura sombria sob a lampada pendente de um porao/boteco decadente. Sabotar a tacada alheia (e sobreviver a trapaca do rival) gera tanto prazer quanto acertar uma tabela dupla.
* **Corrupcao Gradual do Familiar ("Do Boteco ao Pesadelo"):** A campanha comeca em uma partida limpa e reconhecivel de sinuca. Como todo mundo entende o basico de taco, bola branca e cacapa, o jogo dispensa tutoriais longos. O absurdo nasce de **transgredir uma regra conhecida** peca por peca ate a mesa virar uma maquina irreconhecivel.
* **Peso Tatil e Diegese:** Nada deve parecer planilha corporativa. Fichas batem na madeira, o giz esfarela, a fumaca pesa sob o cone de luz quente, a camera treme em colisoes pesadas e os recursos vivem como objetos fisicos na borda da mesa.

### 2.2 A Ontologia (O Que E o Jogo e Seus 7 Entes Mutaveis)

Ontologicamente, *Sinucation* e um **Duelo Roguelike de Sinuca Mutante e Sabotagem Diegetica**. Todos os componentes classicos da sinuca tornam-se variaveis abertas a mutacao:

1. **Bolas (Propriedade Fisica + Regra):** Chumbo, Vidro, Ima, Fantasma, Explosiva, Mercurio, Ouro, Parasita, Bomba-Relogio, Amaldicoada.
2. **Cacapas / Buracos (Quantidade, Posicao e Comportamento):** De 1 central a 10+ espalhadas ou moveis; Classica, Multiplicadora, Portal, Boca/Dentes, Lacrada, Poco Gravitacional.
3. **Geometria da Mesa:** Retangular, Hexagono, Mesa em L, Cruz, Ampulheta, Arena com Pilares, Desnivel e Mesas Assimetricas de Chefe.
4. **Superficie e Tabelas:** Feltro puido padrao, Poca de Cerveja, Gelo/Vidro, Lixa/Asfalto, Oleo, Tabelas de Borracha Industrial ou Tabelas com Espinhos.
5. **Tacos (Arquetipos Trocaveis):** Taco de Boteco, Marreta de Chumbo, Taco Sniper, Taco de Masse, Taco Serrado/Escopeta.
6. **Sabotagens e Consumiveis de Borda (Buckshot Roulette):** Cigarro, Trago/Cerveja, Gancho/Ima, Giz de Sangue, Giz Adulterado, Fumaca/Apagao, Trava de Cacapa, Oleo na Branca, Algema/Calote (usados tanto pelo jogador quanto pelo rival IA).
7. **Amuletos de Balcao (Balatro / CloverPit):** 3 a 5 reliquias passivas fisicas no seu canto da mesa que disparam reacoes em cadeia com tabelas, colisoes, faltas e sabotagens.

### 2.3 O Adversario IA (Progressao de Habilidade e Personalidade)

Cada rival combina **Nivel Tecnico de Tacada** (precisao angular, calculo de tabelas, uso de spin e defesas), **Malicia de Sabotagem** (inteligencia no uso de itens sujos e mutacoes de chefe quando acuado) e **Leitura Corporal Diegetica** (olhos e maos low-poly do outro lado da mesa).

### 2.4 A Sintaxe (Controles Mobile Play Store + Desktop e Camera)

* **Separacao Mira vs Potencia:** Arraste na mesa para mira grossa + Roda Diegetica de Ajuste Fino + Ponto de Spin na Branca + Trilho Lateral Direito para puxar o taco sem entortar o angulo ao soltar o dedo.
* **Camera Orbital 45° Destravada (PC + Mobile):** Enquadramento padrao Aereo 45° a 50° (FOV 39°, mesa inteira sem distorcao) com braco orbital 360° livre. No PC: `WASD` faz pan na mesa, `Botao Direito + Arrastar` e `Q/E` orbitam e inclinam (`13°` a `84°`), `Scroll` controla zoom. No Mobile: gestos de **2 dedos** (pinca zoom, pan e giro) funcionam a qualquer momento sem conflitar com a mira, somados a chave de 1 dedo (`MIRA` / `CAM`) e atalhos nao-travados (`45°`, `TACO`, `80°`).
* **Performance Mobile Low-Poly:** Renderizacao interna reduzida (`640x360` / `480x270`) com texturas `64x64`/`128x128` (`NearestFilter`), 15-bit color e Bayer Dithering no shader, garantindo 60 FPS em celulares Android de entrada.
