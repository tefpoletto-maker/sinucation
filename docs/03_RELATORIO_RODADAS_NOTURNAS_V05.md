# Relatorio das Rodadas Noturnas: Sinucation (v0.2 ate v0.5)

Documento consolidado das pesquisas de codigo aberto, integracao de modelos 3D low-poly CC0, catalogo de personalizacoes e 3 rodadas completas de revisao com persona critica imparcial aplicadas direto no codigo.

## 1. Pesquisa de Codigo Aberto, Licencas e 28 Modelos 3D CC0

Toda a base de ativos e referencias foi mapeada em [02_CATALOGO_ATIVOS_E_PERSONALIZACOES.md](file:///c:/Users/Win10/Desktop/Tudo/04_Projetos_Antigravity/01_Games/Sinucation/docs/02_CATALOGO_ATIVOS_E_PERSONALIZACOES.md) respeitando seguranca comercial para Google Play Store e Steam:

| Categoria | Decisao Aplicada | Motivo Pratico |
| :- | :- | :- |
| Modulos oficiais MIT (`three@0.170.0`) | `OrbitControls`, `GLTFLoader`, `SkeletonUtils` integrados localmente | Camera livre 360°, carregamento `.glb` e clonagem de esqueletos animados sem depender de CDN |
| Motores de sinuca GPLv3 (`tailuge/billiards`) | Apenas referencia matematica de fisica (zero copia de codigo) | Evita contaminacao viral GPLv3 que impediria venda fechada na Play Store |
| Datamine de jogos comerciais | Descartado em favor de pacotes CC0 / Royalty-Free | Protege a conta da Tefo Games contra derrubada por DMCA |
| Acervo 3D CC0 1.0 (Quaternius + Kenney) | **28 arquivos `.glb` reais** (~4.1 MB total) baixados em `www/assets/models/` e ativos na cena | Substitui blocos improvisados por malhas low-poly reais com texturas e animacoes |

### Os 28 Modelos `.glb` Integrados no Boteco 3D
* **Personagens animados:** `caramelo.glb` (Cao Caramelo com animacao de respiro e salto ao levar susto ou na ultima vida), `street_cat.glb` (Gato de Rua de olhos verdes em cima dos engradados), `rival_casual.glb`, `rival_worker.glb` e `rival_suit.glb` (os rivais e os 2 transeuntes bebados cambaleando na calcada).
* **Mobiliario e arquitetura de boteco:** `bar_table.glb` e `chair.glb` (conjunto de plastico amarelo), `stool.glb`, `crate.glb`, `barrel.glb`, `bar_shelf.glb`, `caixa_registradora.glb`, `ventilador_teto.glb` (girando no teto), `tv_tubo.glb`, `cabos_parede.glb`, `toldo_bar.glb`, `trashcan.glb`, `street_light.glb`.
* **Copos, garrafas e clima clandestino:** `caca_niquel.glb` (maquininha clandestina piscando no canto), `litrao.glb`, `copo_americano.glb`, `garrafa_cachaca.glb`, `latinha.glb`, `lata_amassada.glb`, `coin_pile.glb` (cresce na borda da mesa conforme seu dinheiro sobe), `ficha_caveira.glb`, `candle.glb`, `skull.glb`.

## 2. Eixos de Personalizacao Implementados e Planejados

1. **Guarda-Roupa Persistente do Boteco e Taco (ja jogavel na v0.5):** botao `PERSONALIZAR BOTECO E TACO` na tela inicial abre gaveta translucida com previa 3D ao vivo na mesa e salva no `localStorage` (`sinucation_profile_v1`):
   * **Pano da Mesa:** Original da Mesa, Verde Boteco Raiz, Azul Campeonato BR, Vinho Cabare, Cinza Concreto.
   * **Punho do Taco:** Madeira do Taco, Fita Isolante Preta, Bambu Envernizado, Ouro Velho.
   * **Cor do Giz (ponteira + cubos na tabela):** Original, Azul Classico, Verde Esmeralda, Vermelho Sangue, Roxo Veneno.
   * **Emblema da Bola Branca:** 4 Pontos de Treino, Estrela de Boteco, Caveira Clandestina.
2. **Estilos Iniciais de Malandro (3 Loadouts na tela inicial):**
   * **Malandro de Boteco:** equilibrado ($5, Taco de Boteco, Cigarro + Giz Batizado).
   * **Quebrador de Porao:** agressivo ($4, Taco Marreta 1.38x + Bola Chumbo + Bola Polvora + Dose de Cachaca).
   * **Rato de Efeito:** tatico ($6, Taco Curvo Masse 1.85x efeito + Bola Fantasma + Bola Borracha + Bola Vampira + Cadeado).
3. **Mutacoes de Bolas (10 tipos) e Amuletos de Balcao (8 reliquias):** adicionadas Bola **Borracha** (`1.38x` ricochete) e Bola **Vampira** (cura `+1 Vida` ao cair via tabela), alem da **Coleira do Caramelo** (com 1 Vida, o cao rosna pro rival tremendo a mira dele e puxa suas bolas para a cacapa) e **Giz de Linha** (recompensa jogadas de tabela).

## 3. As 3 Rodadas do Critico Imparcial (Auto-Aplicadas)

### Rodada 1 (`v0.2 -> v0.3`: 12 Correcoes Estruturais de Fisica, Regras e UX)
* **Estouro inicial justo e Bola na Mao:** o 1o tiro da mesa permite contato limpo em qualquer bola (exceto a 8); faltas do rival entregam **Bola na Mao** com halo ciano pulsante para arrastar a branca e sair de sinuca.
* **Sub-stepping dinamico (CCD) e fisica 2.5D de pano:** divisao automatica de passos em tiros velozes (impede bolas de atravessarem tabelas finas), tracao progressiva de `follow`/`draw` apos impacto e desvio lateral (*collision throw*).
* **Mira curva de 18 segmentos + vetor pos-impacto:** a linha tracejada desenha a curva real do efeito *Masse/Swerve* e mostra a deflexao da branca apos a batida.
* **Cancelamento de tacada e mira delta na camera `TACO`:** arrastar o dedo para o lado no trilho de forca (ou apertar `Esc` / Botao Direito no PC) aborta o tiro; na visao `TACO`, arrastar gira por delta horizontal sem girar em falso.
* **Legibilidade e impacto:** tags verticais `.mut-badge` sempre em pe acima das bolas mutantes (clicaveis para inspecionar), fila empilhada de avisos acima dos modais, textos flutuantes 3D (`+$3`, `BOOM!`, `FALTA`), *hitstop* em pancadas fortes, camera lenta dramatica na Bola 8 decisiva, diamantes de latao nas tabelas, estencil gasto no pano e som fenolico em camadas com pan estereo.

### Rodada 2 (`v0.3 -> v0.4`: 8 Refinamentos de Profundidade, IA e Memoria)
* **Mira honesta em tacos curtos + alerta de branca na cacapa:** `computeAimPreview` varre 640 unidades para nunca acusar falta falsa em alvos distantes, mas corta o desenho visual no alcance real do taco; a linha de saida da branca fica **vermelha** quando ha risco da branca cair numa cacapa aberta.
* **IA tatica pura sem trapaca de estado:** avalia jogadas com bola virtual sem mutar a branca real, testa 9 posicoes radiais quando ganha Bola na Mao, calcula tabelas reais (*1-rail kick*) por reflexao espelhada em qualquer poligono e nunca atira na cacapa que acabou de trancar.
* **Decalques rotulados no pano e cacapas animadas:** manchas procedurais com textura e rotulo legivel (`CERVEJA`, `LIXA`, `GELO`, `OLEO`, `SANGUE`) e aneis giratorios em cacapas `Portal`, `Vortice` e `Dourada`.
* **Zero vazamento WebGL e zero *layout thrashing*:** geometria unitaria compartilhada entre bolas, descarte explicito de `CanvasTexture` e materiais ao trocar de mesa, cache de dimensoes da tela sem `getBoundingClientRect()` por quadro, posicionamento via `translate3d` na GPU e `updateAimSafetyHud()` leve durante o movimento do mouse/dedo.
* **Gestao completa na Loja:** venda de sabotagens (`+$2`), amuletos (`+$3`) e tacos extras, mais escolha livre de qual slot de bola recebera a mutacao comprada.

### Rodada 3 (`v0.4 -> v0.5`: 5 Blindagens Finais de Pre-Lancamento)
1. **Fim de travamento eterno em Vortice/Ima/Beiral (`P0`):** gravidade de cacapas movida para antes do corte de atrito estatico (aplicando `vortex`/`magnet` apenas em bolas em movimento e impedindo corte estatico dentro do beiral) + protecao contra queda acidental em `portal` durante *cooldown* + *watchdog* de 12s na simulacao.
2. **Seguranca global de ponteiro e inspecao sem perder a mira (`P0`):** `pointerup`/`pointercancel`/`blur` escutados em `window` (garante que `OrbitControls` nunca fique travado se o mouse soltar sobre o HUD durante Bola na Mao) e toque rapido em cacapa/mancha restaura o angulo anterior da mira ao abrir o inspetor.
3. **Fim de brecha de dinheiro infinito na Loja (`P1`):** `Taco de Boteco` (`$0`) excluido das ofertas de compra e valor de revenda de tacos calculado em `50%` do preco (`sellVal < price`).
4. **Bola 8 precoce tratada rigorosamente como falta (`P1`):** derrubar a 8 antes de limpar o grupo entra em `foulReasons` (respeita o Pe de Coelho, impede vitoria zumbi com `0` vidas, passa a vez e entrega Bola na Mao ao oponente) + sincronia 1:1 entre `updateAimSafetyHud` e `scene3d`.
5. **Ergonomia Mobile Paisagem `844x390` e Gaveta 3D ao Vivo (`P1`):** altura `100dvh`, rodape `.modal-actions` fixo nos modais para nunca esconder botoes de acao em telas baixas e gaveta inferior translucida `.peek-3d` na tela `PERSONALIZAR BOTECO E TACO` com o taco 3D visivel atras da branca.
