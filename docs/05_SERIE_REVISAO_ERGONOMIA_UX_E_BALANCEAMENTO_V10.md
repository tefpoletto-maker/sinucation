# Sinucation (v1.0): Serie Completa de Revisao Ergonomica, UI, UX, Interface e Balanceamento Matematico

**Estudio:** Tefo Games (Subdivisao Cames)
**Projeto:** Sinucation (`v0.9.6` para `v1.0`)
**Plataformas Alvo:** Mobile Landscape Forcado (Android / Google Play Store via Capacitor & Web Mobile `690x390` / `844x390`) e Desktop (`1280x720+` Mouse & Teclado)
**Amostragem Quantitativa Total:** `114.800` campanhas completas simuladas via Monte Carlo (`57.400` no Ciclo 1 `v0.9.6` + `57.400` no Ciclo 2 `v1.0`), somadas a auditoria automatizada de CSS/DOM e medicao real de bounding boxes no navegador.
**Build Publicada:** `https://tefpoletto-maker.github.io/sinucation/` (Repositorio: `https://github.com/tefpoletto-maker/sinucation`)

## 1. Embasamento Teorico do Corpus Tefo Games

Esta serie de revisao aplica integralmente o referencial teorico consolidado nos projetos da **Tefo Games** (*BIBLIA_GAMEDESIGN_E_MOTORES.md*, *Cripta Infinita v137/v138* e *Sinucation v0.1 a v0.9.6*):

1. **Celia Hodent (*The Gamer's Brain*, 2018):** Separacao rigorosa entre **Carga Cognitiva Intrinseca** (calcular angulos de tabela, efeito na branca, risco de falta e uso de sabotagens) e **Carga Extrinseca** (ruido de interface, micro-fontes ilegiveis, botoes espremidos ou estados ocultos). Todo modificador temporario ativo deve possuir *signifier* imediato na tela sem exigir memoria cega.
2. **Limite de Memoria de Trabalho de Nelson Cowan (`4 +- 1` agrupamentos):** Em vez de empilhar 9 micro-botoes de camera na coluna esquerda junto com taco, efeito e mira fina, a interface agrupa escolhas primarias (`SUL`, `TACO`, `TOPO`, `ANDAR/CAM`) e recolhe os 6 angulos exploratorios em um popover dedicado (`ANGULOS +`).
3. **Lei de Fitts e Ergonomia Bimanual em Paisagem Mobile (Steven Hoober; Luke Wroblewski; Apple HIG / Material Design / WCAG 2.2):** Em smartphones segurados na horizontal com duas maos, o arco natural do polegar esquerdo governa camera, efeito e ajuste fino de mira, enquanto o polegar direito opera o estilingue na mesa ou a regua vertical de forca (`#power-track`), mantendo o centro inferior 100% desobstruido.
4. **Lei de Hick e Jakob Nielsen (*Reconhecimento em vez de Lembranca* & Fidelidade de Significantes):**
   * Semiotica 100% vetorial unificada em `src/ui/icons.ts` (`0` glifos Unicode crus misturados com SVGs).
   * Comparacao cromatica instantanea de deltas (`+Verde` / `-Vermelho`) no **Balcao Clandestino** ao avaliar Tacos ou substituicao de Bolas Mutantes.
   * Alinhamento exato entre os numeros exibidos no Inspetor Universal (`#inspector`) e as constantes fisicas reais de `src/physics/billiards.ts`.
5. **Pilares Mobile de Roguelike da Biblia Tefo Games (*Slice & Dice*, *Balatro Mobile*, *8 Ball Pool*, *Buckshot Roulette*):**
   * **Auto-Save Mid-Run Persistente (`localStorage`)** contra fechamento acidental de aba ou app no celular (`CONTINUAR CAMPANHA`).
   * **Controle de Ritmo (`1X / 2X`)** acelerando a simulacao fisica deterministica (`1/240s`) e a espera do rival em `1,85x` sem alterar colisoes.
   * **Economia Competitiva (Fontes vs Sumidouros)** e **Equilibrio de Arquetipos** validados por simulacao estocastica em larga escala.

## 2. Revisao Ergonomica, Tipografica, Semiotica e de UX/UI (Ciclo 1 vs Ciclo 2)

### 2.1 Diagnostico Frio do Ciclo 1 (`v0.9.6`) e Correcoes Aplicadas na `v1.0`

1. **Divida de Micro-Tipografia Eliminada (`37,65%` abaixo de `10px` para `0,00%`):**
   * Na `v0.9.6`, `32` de `85` declaracoes `font-size` (`37,65%`) estavam abaixo do piso mobile de `10,0px`, e `10` regras (`11,8%`) caiam abaixo de `9,0px` (chegando a `7,5px` em `#power-knob` e `#walk-knob`, e `8,0px` em `.rack-socket`, `.power-ticks` e `.snap-btn`).
   * Na `v1.0`, **todas as `92` regras tipograficas respeitam piso minimo de `10,0px`** (`0` regras `< 10px`), com `font-variant-numeric: tabular-nums` aplicado em saldo (`$`), regua de forca (`%`) e contadores para eliminar trepidacao horizontal.
2. **Alvos de Toque e Desafogamento da Coluna Esquerda (`#left-controls` + `#cam-popover`):**
   * Na `v0.9.6`, empilhar 3 fileiras de 3 botoes de camera em `84px` produzia micro-alvos de `~25x19px`, alem de botoes de mira fina `.nudge-btn` com `20px` de altura e `#btn-spin-close` com `22x22px`.
   * Na `v1.0`, a coluna esquerda foi alargada para `100px` no mobile compacto (`106px` no desktop), mantendo na vista imediata `ANDAR/CAM` (`32px`), `SUL | TACO | TOPO` (`28px` a `32px`), `ANGULOS +` (`32px`, abrindo `#cam-popover` flutuante com botoes amplos de `36px` de altura para `OESTE`, `NORTE`, `LESTE`, `45° ESQ`, `BAR` e `45° DIR`), `#btn-cue` (`30px`), `#btn-spin-toggle` (`30px` a `32px`) e `.nudge-btn` ampliados em `+50%` de altura (`20px` para `30px`). Todos os `.icon-btn` e botoes de fechar popovers (`#btn-spin-close`, `#btn-cam-close`, `#insp-close`) possuem no minimo `32x32px` no mobile (`34x34px` no desktop).
3. **Unificacao Semiotica 100% Vetorial (`src/ui/icons.ts`):**
   * Removidos todos os `7` glifos Unicode crus residuais (`◀`, `▶`, `↺`, `↻`, `✕`, `★`, `›`) e o ponto textual `'·'` dos slots vazios, substituidos pelos novos icones SVG vetoriais `chevron_left`, `chevron_right`, `orbit_l`, `orbit_r`, `close`, `star`, `bolt_speed` e `camera_more`.
4. **Visibilidade Zero-Estado-Oculto (`#active-mods-strip`):**
   * Adicionada faixa centralizada de pilulas interativas logo abaixo da `#topbar` (`top: 56px` desktop / `47px` mobile, com `#toast-stack` reposicionado em `80px` / `70px` para zero sobreposicao). Exibe instantaneamente `SERRA 2X`, `PE DE COELHO`, `CARAMELO ATIVO`, `COICE 2.35X`, `BRANCA 3X`, `FANTASMA`, `IMA ATIVO`, `CACHACA +38%`, `SEU GIZ TORTO`, `FUMACA`, `RIVAL C/ GIZ TORTO` e `RIVAL NA FUMACA`. Quando vazia, ocupa `0px`.
5. **Auto-Save Mid-Run (`sinucation_active_run_v1`), Velocidade `1X / 2X` (`#btn-speed`) e Deltas na Loja (`.shop-delta-box`):**
   * O estado completo da campanha (`RunState`) agora e salvo automaticamente a cada inicio de mesa, fim de turno, entrada/acao no Balcao Clandestino e selecao de mesa, exibindo o botao dourado **`CONTINUAR CAMPANHA (MESA X/4 · $Y)`** no Hub Inicial e limpando o save ao vencer ou perder.
   * Novo botao **`1X / 2X`** persistido no perfil (`PersistentProfile.fastSim`) acelera os subpassos fisicos por quadro e os tempos de espera da IA rival sem comprometer o slow-motion climatico da Bola 8.
   * Cada oferta do **Balcao Clandestino** exibe caixa `.shop-delta-box` comparando o item diretamente contra o equipamento atual (`vs BOTECO: +22% Forca · -15u Guia · -2% Efeito` ou `Sai #1 Marfim Sujo: Massa +1.45x`).
6. **Fidelidade Numerica Total no Inspetor (`#inspector`):**
   * Corrigidas divergencias textuais herdadas da `v0.5`: *Dose de Cachaca* (`+25%` corrigido para `+38%`), *Mancha de Cerveja* (`3.4x` corrigido para `2.65x`), *Placa de Gelo* (`0.12x` corrigido para `0.24x`) e *Tabela de Borracha* (`1.45x` corrigido para `1.32x`).

### 2.2 Auditoria Quantitativa de Interface e Rubrica Tefo Games (0 a 10)

| Metrica Tecnica Auditada | Ciclo 1 (`v0.9.6`) | Ciclo 2 (`v1.0`) | Evolucao |
| :- | :-: | :-: | :-: |
| Regras `font-size < 10px` (CSS + TS) | `32 / 85` (`37,65%`) | **`0 / 92` (`0,00%`)** | Eliminacao total de micro-fontes |
| Regras `font-size < 9px` | `10 / 85` (min `7,5px`) | **`0 / 92` (min `10,0px`)** | `+2,5px` no piso absoluto |
| Glifos Unicode crus em controles | `7` (`◀ ▶ ↺ ↻ ✕ ★ ›`) | **`0`** | `100%` iconografia SVG vetorial |
| Altura de ajuste fino (`.nudge-btn`) | `20px` | **`30px` (`38x30px`)** | `+50%` de area vertical de toque |
| Botoes de utilidade mobile (`.icon-btn`) | `27x27px` | **`32x32px` (`38x32px` `2X`)** | `+37%` de area clicavel |
| Auto-Save de campanha em andamento | Ausente | **Ativo (`localStorage`)** | Retomada em 1 toque no Hub |
| Alternancia de velocidade (`1X / 2X`) | Ausente | **Ativa (`#btn-speed`)** | Fisica `1,85x` + IA `0,52x` delay |
| Comparador de deltas na Loja | Ausente | **Ativo (`.shop-delta-box`)** | Decisao imediata sem conta mental |
| Pilulas de buffs/debuffs ativos no HUD | Ausente | **Ativas (`#active-mods-strip`)** | Zero estado oculto em partida |
| Erros de console / HTTP 404 em QA | `0 / 0` | **`0 / 0` (`50` reqs OK)** | Estabilidade 100% preservada |

| # | Dimensao Ergonomica / UX (Referencial Tefo Games) | Nota `v0.9.6` | Nota `v1.0` | Justificativa Tecnica |
| :-: | :- | :-: | :-: | :- |
| 1 | Ergonomia Bimanual & Zonas de Polegar | `6,8` | **`9,2`** | `#cam-popover` desafogou a coluna esquerda; `.nudge-btn` `30px` e centro inferior 100% livre. |
| 2 | Legibilidade Tipografica Mobile | `5,2` | **`9,1`** | Queda de `37,65%` para `0,00%` de fontes `<10px` + `tabular-nums` em todos os contadores. |
| 3 | Alvos de Toque & Prevencao de Mis-Tap | `5,8` | **`8,9`** | Fim dos 9 micro-botoes de `19px`; todos os icones/fechos `>= 32x32px` e slots `34x32px`. |
| 4 | Carga Cognitiva & Clareza do HUD (Hodent) | `7,0` | **`9,2`** | `#active-mods-strip` ocupa `0px` ociosa e explicita todo modificador ativo sem poluir a mesa. |
| 5 | Coerencia Semiotica & Iconografia | `6,4` | **`9,5`** | `100%` dos controles renderizados via SVGs vetoriais nitidos em `src/ui/icons.ts`. |
| 6 | Onboarding & Fluxo de 1 Toque Mobile | `7,5` | **`9,3`** | Tap-to-start no card selecionado + `CONTINUAR CAMPANHA` dourado no Hub Inicial. |
| 7 | Telegraphing do Rival & Feedback de Risco | `6,6` | **`9,0`** | Pilulas de `SERRA 2X` / `GIZ TORTO` / `FUMACA` + tags `MIRA LIMPA` / `RISCO DA BRANCA`. |
| 8 | Suporte a Decisao no Balcao Clandestino | `5,5` | **`9,1`** | Deltas cromaticos (`+Forca`, `+Guia`, `+Efeito`, `Sai #X`) + upgrade `+1 VIDA MAX ($7)`. |
| 9 | Respeito a Sessao Mobile & Ritmo de Jogo | `4,2` | **`9,2`** | Inclusao dos dois pilares mobile ausentes: Auto-Save Mid-Run e toggle `1X / 2X`. |
| 10 | Responsividade Horizontal Forcada (`90deg`) | `6,5` | **`8,5`** | Rotacao automatica `390x690` sem corte em modais e remapeamento completo de ponteiros. |
| **M** | **MEDIA GERAL UX / UI TEFO GAMES** | **`6,15 / 10`** | **`9,10 / 10`** | **Salto de `+2,95` pontos (padrao comercial Google Play / Steam Indie)** |

## 3. Revisao de Gameplay, Bugs Mecanicos e Balanceamento Matematico (`114.800` Campanhas)

### 3.1 Bugs Criticos de Gameplay Descobertos na `v0.9.6` e Corrigidos na `v1.0`

1. **BUG CRITICO 1: `Cadeado Enferrujado` e `Serra de Ferro` expiravam durante o proprio turno do jogador (`src/main.ts`):**
   * Na `v0.9.6`, `sawActiveTurns--` e `pk.lockedTurns--` rodavam ao fim de **cada tacada** em `resolveTurnAfterSimulation`, inclusive quando o jogador encacapava bola e mantinha o turno (`keepTurn === true`). Se o jogador trancasse uma cacapa ou ligasse a Serra e encacapasse 2 bolas seguidas, o efeito zerava **antes mesmo de o oponente jogar**!
   * **Correcao `v1.0`:** Contadores de turno agora decrementam **exclusivamente na passagem real de turno (`!keepTurn`)**, garantindo que ambos cubram o turno completo do adversario.
2. **BUG CRITICO 2: `Bola Parasita` (`$7`) autossabotava o comprador sob regras de Bola 8 (`src/physics/billiards.ts`):**
   * Na `v0.9.6`, a colisao da *Bola Parasita* convertia uma bola vermelha do rival na mesa para o grupo verde do jogador (`b.owner = a.owner`). Como na sinuca Bola 8 vence quem **zera primeiro seu grupo na mesa** para liberar a Bola 8, converter bola rival aumentava a meta do jogador (`5` para `6`) e encurtava a meta do inimigo (`5` para `4`), derrubando a taxa de vitoria isolada de `4,88%` para **`1,38%` (`-72%`)**!
   * **Correcao `v1.0`:** A *Bola Parasita* (`$6`, unica 1 por saco) agora executa parasitismo real de Bola 8: no primeiro choque firme com bola rival (ou ao ser encacapada), **drena `+$2` para o jogador, injeta `+1` bola vermelha extra na conta do rival (ate o teto de 6) e entorta a proxima mira inimiga (`+0.085` jitter)**, elevando seu desempenho para **`17,38%` (`+4,12 pp`)**.
3. **BUG CRITICO 3: Inflacao de Truques Gratis (`35%` por bola encacapada) anulava builds de saque:**
   * Na `v0.9.6`, toda bola encacapada dava `35%` de chance incondicional de ganhar 1 Truque gratis (~7 truques gratis por campanha), lotando a bandeja `4/4` sem esforco e tornando *Bola de Vidro* (`-0,25 pp`) e *Polvora Seca* (`-0,50 pp`) redundantes.
   * **Correcao `v1.0`:** Chance base ajustada para `14%` (`28%` ao encacapar `2+` bolas no mesmo tiro), com conversao automatica em moedas (`+$1` a `+$2`) caso a bandeja `4/4` esteja cheia ao ativar *Vidro*, *Polvora Seca* ou *Tabela Riscada*.
4. **BUG CRITICO 4: *Taco Marreta* (`$6`) e *Taco Cano Serrado* (`$8`) eram armadilhas inferiores ao taco inicial gratis (`$0`):**
   * Na `v0.9.6`, *Cano Serrado* (`3,50%` Win%) e *Marreta* (`3,88%` Win%) perdiam feio para o *Taco de Boteco* gratuito (`5,50%` Win%) porque cortavam `21%` a `30%` da linha guia e multiplicavam o desvio (`jitter`) em ate `4,7x`.
   * **Correcao `v1.0`:** Restaurado alcance tatico de guia (`340u` na *Marreta*, `335u` no *Serrado*), reduzido o jitter para `0.0035` / `0.005`, ampliada a onda de choque do *Serrado* (`68u` para `96u`) e estabilizado o recuo da branca em *Coice do Capeta*. Todos os 4 tacos pagos agora superam o taco inicial (`14,25%` a `19,88%` vs `11,88%`).
5. **BUG 5: Descontrole de `Bola Clandestina`, acumulo destrutivo da `Coleira do Caramelo` e teto de `Bola Polvora`:**
   * `bola_extra_rival` agora respeita teto de `6` bolas ativas por lado (nao consome o item a toa se ja houver 6); o ima da *Coleira do Caramelo* e calculado de forma pura por quadro sem somar em `mods.magnetPull` e ativa ja com `<= 2` Vidas (`+30%` erro rival / `+0.35` ima com 2 Vidas; `+65%` / `+0.70` com 1 Vida); e *Bola Polvora* (`$7`) tornou-se unica (`max 1` no saco) com dano explosivo fixo de `1` Vida (mantendo a *Serra 2x* exclusiva para Faltas).

### 3.2 Resultados Comparativos da Simulacao de Monte Carlo (`57.400` Campanhas `v0.9.6` vs `57.400` Campanhas `v1.0`)

#### A. Visao Geral da Campanha (4 Mesas), Habilidade, Loadouts e Estrategias

| Dimensao Avaliada | Ciclo 1 (`v0.9.6`) | Ciclo 2 (`v1.0`) | Delta (`pp`) | Diagnostico de Balanceamento |
| :- | :-: | :-: | :-: | :- |
| **Taxa de Vitoria Global (27 celulas)** | `9,74%` | **`26,78%`** | **`+17,04 pp`** | Dentro da faixa ideal de roguelike de 4 atos (`24%` a `28%`) |
| Perfil **Iniciante** (`err 0.045 rad`) | `1,96%` | **`7,64%`** | **`+5,68 pp`** | Quase `4x` mais acessivel sem perder tensao |
| Perfil **Regular** (`err 0.024 rad`) | `8,07%` | **`25,82%`** | **`+17,75 pp`** | Ponto otimo de 1 vitoria a cada ~4 campanhas |
| Perfil **Veterano** (`err 0.011 rad`) | `19,20%` | **`46,88%`** | **`+27,68 pp`** | Premia maestria mantendo risco real no Chefe |
| Loadout **Malandro de Esquina** | `8,59%` | **`24,32%`** | **`+15,73 pp`** | Equiparado c/ `$6`, 3 bolas mutantes e 1 slot livre |
| Loadout **Quebrador de Mesa** | `10,13%` | **`27,71%`** | **`+17,58 pp`** | Marreta estabilizada e impacto consistente |
| Loadout **Rato de Sinuca** | `10,50%` | **`28,31%`** | **`+17,81 pp`** | Controle de curva e posicionamento competitivo |
| Estrategia **Agressiva** | `9,28%` | **`26,91%`** | **`+17,63 pp`** | **Dispersao total entre as 3 estrategias: `0,24 pp`!** |
| Estrategia **Controle & Precisao** | `10,34%` | **`26,77%`** | **`+16,43 pp`** | **Equilibrio tripartido estatisticamente cravado** |
| Estrategia **Economia & Sabotagem** | `9,60%` | **`26,67%`** | **`+17,07 pp`** | **Viabilidade identica para builds de ouro/truques** |
| Vitorias por **Bola 8 Limpa** | `58,15%` | **`73,28%`** | **`+15,13 pp`** | Sinuca permanece protagonista sobre cheese de dano |
| Vitorias por **Nocaute de Vidas** | `41,85%` | **`26,72%`** | **`-15,13 pp`** | Rota alternativa tatica saudavel (~1/4 das mesas) |
| Caixa Ganho / Gasto Medio por Run | `$28,89 / $17,50` | **`$47,90 / $31,55`** | **`+$14,05 gasto`** | Novos sumidouros (`Cura $3`, `+1 Vida Max $7`) ativos |

#### B. Curva de Sobrevivencia por Estagio e Equilibrio entre Mesas do Mesmo Tier

| Estagio / Mesa | Rival | Sobrevivencia `v0.9.6` | Sobrevivencia `v1.0` | Diagnostico da Curva de Dificuldade |
| :- | :- | :-: | :-: | :- |
| **Mesa 1:** Porao do Rato | Ze Ficha (3 Vidas) | `77,00%` | **`83,06%`** | Entrada acolhedora para aprender o estilingue |
| **Mesa 2A:** Mesa Encharcada | Magrao do Giz (3 Vidas) | `65,31%` | **`78,51%`** | Paridade excelente no Tier 2 (diferenca `1,92 pp`) |
| **Mesa 2B:** Hexagono Frigorifico | Magrao do Giz (3 Vidas) | `65,50%` | **`80,43%`** | Gelo + Mandibulas compensados por 7 cacapas |
| **Mesa 3A:** Ampulheta Enferrujada | Caolho da Serra (4 Vidas) | `47,36%` | **`64,57%`** | Paridade excelente no Tier 3 (diferenca `2,31 pp`) |
| **Mesa 3B:** Beco Torto | Caolho da Serra (4 Vidas) | `48,21%` | **`66,88%`** | Geometria em L com portais bem calibrada |
| **Mesa 4 (Chefe):** Altar do Crupie | O Crupie do Abismo (4 Vidas) | `40,47%` | **`61,72%`** | Climax desafiador com mutacao de fase em `<= 2` Vidas |

#### C. Ablacao Isolada das 10 Bolas Mutantes ( Jogador Regular, Base Neutra `v0.9.6: 4,88%` | `v1.0: 13,25%` )

| Bola Mutante | Preco `v1.0` | Win% `v0.9.6` (Delta) | Win% `v1.0` (Delta) | Ajuste Realizado na `v1.0` |
| :- | :-: | :-: | :-: | :- |
| **Marfim Sujo (`classic`)** | `$2` | `4,62%` (`-0,25`) | **`13,50%` (`+0,25`)** | Referencia neutra do saco inicial |
| **Bola Sangue-Suga (`vampire`)** | `$6` | `5,62%` (`+0,75`) | **`20,25%` (`+7,00`)** | Cura `+1` Vida em qualquer encacapada sua (ou `+$2` cheio) |
| **Bola Super-Borracha (`rubber`)** | `$4` | `4,50%` (`-0,38`) | **`19,12%` (`+5,88`)** | `+36%` repique e paga `+$2` ao cair apos tabela |
| **Bola Polvora (`explosive`)** | `$7` | `18,75%` (`+13,88`) | **`18,00%` (`+4,75`)** | Unica (max 1 no saco) e `1` Vida fixa; fim do OTK abusivo |
| **Bola Parasita (`parasite`)** | `$6` | `1,38%` (`-3,50`) | **`17,38%` (`+4,12`)** | Corrigida: rouba `+$2`, cria `+1` bola pro rival e entorta mira |
| **Bola de Vidro (`glass`)** | `$5` | `4,62%` (`-0,25`) | **`17,12%` (`+3,88`)** | Concede 1 Truque na hora (ou `+$2` se bandeja lotada) |
| **Dente de Ouro (`gold`)** | `$5` | `5,88%` (`+1,00`) | **`16,88%` (`+3,62`)** | Rende `+$3` imediatos ao cair |
| **Bola de Chumbo (`lead`)** | `$4` | `4,75%` (`-0,12`) | **`16,75%` (`+3,50`)** | Massa `2.45x`, arromba tabuas e paga `+$1` (`+$2` c/ tabua) |
| **Bola Fantasma (`ghost`)** | `$5` | `6,12%` (`+1,25`) | **`15,50%` (`+2,25`)** | Ignora bloqueio rival, manchas de cerveja/oleo e falta |
| **Bola Imantada (`magnet`)** | `$5` | `5,88%` (`+1,00`) | **`14,62%` (`+1,38`)** | Atracao gravitacional constante perto de cacapas abertas |

#### D. Ablacao Isolada dos 5 Tacos e 8 Amuletos Passivos

| Equipamento (Taco / Amuleto) | Preco `v1.0` | Win% `v0.9.6` (Delta) | Win% `v1.0` (Delta) | Status na `v1.0` |
| :- | :-: | :-: | :-: | :- |
| **Taco de Boteco (`bar`)** | `$0` | `5,50%` (`+0,62`) | **`11,88%` (`-1,38`)** | Taco inicial honesto; todos os tacos pagos sao upgrades reais |
| **Taco Cano Serrado (`sawed`)** | `$7` | `3,50%` (`-1,38`) | **`19,88%` (`+6,62`)** | Guia `335u`, jitter reduzido `0.005` e pulso de choque `96u` |
| **Taco Mira de Ferro (`sniper`)** | `$8` | `7,62%` (`+2,75`) | **`19,25%` (`+6,00`)** | Zero jitter e guia longa `545u` ajustado para `$8` |
| **Taco Curvo Clandestino (`masse`)** | `$7` | `4,38%` (`-0,50`) | **`15,50%` (`+2,25`)** | Efeito `2.25x` com guia curva ampliada para `385u` |
| **Marreta de Chumbo (`sledge`)** | `$6` | `3,88%` (`-1,00`) | **`14,25%` (`+1,00`)** | Guia restaurada `340u`, jitter `0.0035` e massa firme `1.75x` |
| **Amuleto: Pe de Coelho (`rabbit_foot`)** | `$7` | `9,62%` (`+4,75`) | **`22,75%` (`+9,50`)** | Anula perda de Vida da 1a falta em cada mesa |
| **Amuleto: Tabela Riscada (`chalk_line`)** | `$7` | `6,00%` (`+1,12`) | **`19,38%` (`+6,12`)** | `+$2` e `45%` Truque em toda bola de tabela |
| **Amuleto: Molar de Ouro (`gold_tooth`)** | `$6` | `5,12%` (`+0,25`) | **`18,88%` (`+5,62`)** | `+$1` por bola (`+$2` em tabela) alimenta Vida Max e Loja |
| **Amuleto: Olho de Vidro (`glass_eye`)** | `$6` | `7,50%` (`+2,62`) | **`18,00%` (`+4,75`)** | `+75%` de alcance de guia e vetor de desvio da branca |
| **Amuleto: Pregos na Cacapa (`rusty_nails`)** | `$6` | `5,50%` (`+0,62`) | **`17,75%` (`+4,50`)** | `+$2` em qualquer falta rival e `+1` dano se cair a branca |
| **Amuleto: Polvora Seca (`dry_powder`)** | `$6` | `4,38%` (`-0,50`) | **`16,12%` (`+2,88`)** | Ativa no Estouro, combo `2+` bolas, explosao ou tabua (`+$2` + Truque) |
| **Amuleto: Mola de Caminhao (`truck_spring`)** | `$6` | `5,00%` (`+0,12`) | **`15,62%` (`+2,38`)** | `+24%` impulso em tabelas e `+$1` por bola de tabela |
| **Amuleto: Coleira do Caramelo (`caramelo_collar`)** | `$6` | `5,50%` (`+0,62`) | **`14,62%` (`+1,38`)** | Ativa ja com `<= 2` Vidas sem bug de acumulo infinito |

## 4. Conclusao e Checklist de Prontidao `v1.0`

Com a elevacao da nota ergonomica e de UX de **`6,15/10` para `9,10/10`**, eliminacao de **100% das micro-fontes `<10px`** e **100% dos glifos Unicode crus**, adicao de **Auto-Save Mid-Run**, **Velocidade `1X/2X`**, **Pilulas de Modificadores Ativos** e **Deltas de Loja**, alem da correcao dos **5 bugs mecanicos/economicos** validada em **`114.800` campanhas simuladas**, o **Sinucation v1.0** atinge paridade ergonomica e matematica com os benchmarks mobile/desktop da Tefo Games e encontra-se pronto para testes de campo continuos e empacotamento Play Store via Capacitor.
