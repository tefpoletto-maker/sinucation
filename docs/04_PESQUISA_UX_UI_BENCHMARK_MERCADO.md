# Pesquisa e Comparativo de UX, UI, Simbolos e Navegacao: Mercado Atual vs Sinucation

Estudo comparativo entre os lideres de mercado em sinuca digital (*8 Ball Pool*, *Pool Blitz*, *Pure Pool*) e roguelikes taticos de mesa (*Balatro*, *Buckshot Roulette*, *CloverPit*, *Slay the Spire*, *Inscryption* e o brasileiro *Capote: Truco e Boteco*), mapeando lacunas da `v0.7` e padroes aplicados na `v0.8`.

## 1. Sintese dos Padroes Consagrados no Mercado

| Jogo Referencia | Padrao Chave de UX/UI que Gera Familiaridade Imediata |
| :- | :- |
| **8 Ball Pool / Pool Blitz** | **Barra Superior VS Simetrica:** retratos frente a frente no topo, moldura acesa indicando de quem e a vez, 5 encaixes visuais das bolas restantes de cada lado, regua de potencia graduada com taco deslizante, mini-bola branca de efeito com botao de centralizar, setas de ajuste fino e icone de 4 setas sobre a branca na *Bola na Mao*. |
| **Balatro** | **Hierarquia Visual por Cor, Icone e Micro-Interacao:** zero siglas abstratas; cartas/itens saltam ao passar o mouse; loja dividida por categorias coloridas com preco em destaque, botao de *Reroll* com icone de dado, botao permanente de espiar o baralho (*Deck Peek*) no canto inferior direito e menu *Colecao* em abas visuais. |
| **Buckshot Roulette / CloverPit** | **Hibrido Diegetico + Feedback Tatil:** itens visiveis fisicamente na borda da mesa, cargas vitais claras, contraste forte sobre fundo escuro e transicoes secas com peso sonoro. |
| **Slay the Spire / Inscryption** | **Mapa Visual de Progressao e Reliquias com Icone + Tooltip:** trilha de etapas no topo da loja/selecao mostrando onde o jogador esta ate o chefe, e barra de reliquias com pictogramas claros e inspecao em 1 toque. |
| **Capote: Truco e Boteco** | **Carisma de Boteco Brasileiro desde o Menu:** menu principal limpo sobre o ambiente vivo do bar, retratos caricatos dos frequentadores e botoes grandes com linguagem direta. |

## 2. Diagnostico: Sinucation v0.7 vs Padrao de Mercado (v0.8)

| Eixo de Interface | Como Estava no Sinucation v0.7 | Padrao Aplicado no Sinucation v0.8 |
| :- | :- | :- |
| **Cabecalho de Partida (HUD Topo)** | Caixas cinzas separadas; bolas restantes escondidas no rodape; sem retrato do jogador ou rival; sem destaque claro de quem esta jogando. | **Placar VS Simetrico Estilo 8 Ball Pool:** retrato SVG de Voce (esquerda) vs Rival (direita), borda luminosa verde/vermelha no jogador ativo com selo `SEU TURNO` / `VEZ DELE`, encaixes visuais das bolas restantes no proprio topo, cargas vitais e fichas `$`. |
| **Simbolos e Botoes de Itens** | Siglas de 3 letras em texto puro (`CIG`, `GIZ`, `CAD`, `FUM`, `SER`, `PE`, `OLHO`, `SOM`, `?`), exigindo decoracao. | **Biblioteca Completa de Pictogramas SVG (`icons.ts`):** icones visuais para todos os 7 Truques, 8 Amuletos, 10 Bolas Mutantes, 5 Tacos, 3 angulos de camera, som, pausa, guia e dados de loja, com atalhos `[1..4]`. |
| **Controles de Sinuca (Laterais e Mesa)** | Trilho de forca liso sem graduacao; roda fina sem setas de toque; Bola na Mao apenas com anel no chao. | **Medidores Familiares:** trilho direito com **taco visual interno + marcacoes 25/50/75/MAX**; mini-bola de efeito com botao `⟲` de zerar; ajuste fino com **botoes `◀` / `▶` de micro-passo** + roda; **icone flutuante de 4 setas** sobre a branca durante *Bola na Mao*. |
| **Rodape e Espaco Livre de Tela** | Barra inferior ocupava toda a largura da tela, cobrindo parte da visao frontal. | **Rodape Desafogado nas Quinas:** bandeja de truques com icones a esquerda, amuletos + botao **`BOLAS (5)`** (estilo *Deck Peek* do Balatro) a direita e **centro inferior livre** para enxergar a mesa e os truques 3D. |
| **Menu Principal e Navegacao** | Modal denso misturando selecao de classe, texto de tutorial e inicio na mesma caixa; botao `?` misturava regras com reiniciar. | **Fluxo Comercial Separado:** Menu Inicial limpo sobre o boteco 3D (`JOGAR`, `OFICINA 3D`, `GUIA E COLECAO`), tela dedicada de **Escolha de Malandro** com icones das bolas/taco/truques iniciais, **Menu de Pausa (`☰`)** separado e **Compendio em Abas (`📖`)**. |
| **Loja e Progressao de Campanha** | Cards apenas com texto e preco; sem trilha visual das 4 mesas ate o chefe. | **Balcao Estilo Balatro + Trilha de Campanha:** barra de progresso `Mesa 1 -> Mesa 2 -> Mesa 3 -> Chefe` no topo, cards com arte SVG grande, etiqueta colorida por categoria, preco em destaque, dado de *Reroll* e bolinhas visuais para escolher o slot do deck. |
