# Sinucation (v0.8)

**Estudio:** Tefo Games (subdivisao Cames)
**Plataformas:** Mobile (Google Play Store via Capacitor, Paisagem) e Desktop (Mouse e Teclado)
**Teste Remoto (GitHub Pages):** https://tefpoletto-maker.github.io/sinucation/

Roguelike 3D low-poly de sinuca mutante e sabotagem diegetica, unindo tensao tatica de mesa estilo *Buckshot Roulette*, *CloverPit* e *Balatro* com ambientacao noturna de boteco brasileiro (*Capote*: azulejo engordurado, porta de aco meia-aberta com transeuntes bebados, cao caramelo, gato de rua e 28 modelos 3D CC0).

## Destaques da Versao v0.8

* **Proporcao Realista e Moldura Esculpida:** Mesa classica `620x310` (~43 diametros de bola, raio `7.2`) com cacapas e cantoneiras recortadas na moldura de madeira e foco duplo de iluminacao quente.
* **Mira Estilingue (Angry Birds) e Camera Orbital 45 Graus:** Clique ao redor da branca para posicionar o taco e puxe para tras para esticar o elastico 3D e disparar ao soltar. Camera aerea destravada (`WASD`, `Q/E`, botao direito, pinca de 2 dedos e chave `MIRA`/`CAM`).
* **Identidade Visual de Mercado (HUD VS e Loja):** Cabecalho simetrico de duelo estilo *8 Ball Pool* com retratos vetoriais, suporte de bolas com brilho por dono (verde aliadas, vermelho rival, branco bola 8), regua graduada de forca com mini-taco, menu principal em Hub, colecao em 4 abas e Balcao Clandestino com trilha de progresso das 6 mesas.
* **Truques 3D na Moldura e Giz Comico:** Os 7 truques aparecem em pe em 3D sobre a moldura da mesa (aura verde clicavel na borda frontal para o jogador; aura vermelha inspecionavel na borda traseira para o oponente) com animacao de carta ao receber ou usar, alem do cubo de giz interativo na quina frontal esquerda.

## Como Rodar Localmente (100% Offline)

1. Clique duas vezes em `jogar_local.bat` (ou rode `python -m http.server 8173 --directory www`).
2. Acesse `http://127.0.0.1:8173` no navegador (PC ou celular na mesma rede).

## Como Recompilar o Codigo TypeScript

* **Sem Node instalado (compilador rapido local):**
  `python build_local.py`
* **Com Node / Vite / Capacitor instalados:**
  `npm install`
  `npm run dev` ou `npm run build` e `npx cap sync android`

## Estrutura Modular

* `src/types.ts`: Contratos de estado, bolas, cacapas, superficies, tacos, truques e amuletos.
* `src/data/catalog.ts`: Catalogo declarativo de 10 mutacoes de bola, 5 tacos, 7 truques, 8 amuletos, 6 mesas poligonais, 3 loadouts e 4 rivais IA.
* `src/ui/icons.ts`: Biblioteca vetorial SVG de icones universais, retratos de personagens, esferas de mutacao, tacos, truques e amuletos.
* `src/physics/billiards.ts`: Motor fisico 2.5D deterministico (240 Hz, CCD) com spin (*topspin*, *backspin*, *side english*, *swerve*), superficies (*cerveja*, *gelo*, *lixa*, *oleo*), pinos e cacapas mutantes.
* `src/ai/opponentAi.ts`: IA tatica com jogadas de tabela, uso de truques e mutacao de chefe no meio da partida (oponente 3D emerge apenas no turno dele).
* `src/render/scene3d.ts`: Renderizador Three.js com shader Bayer Dither 4x4, boteco brasileiro 3D vivo, truques 3D na moldura, giz interativo e camera orbital.
* `src/audio/sound.ts`: Sintetizador WebAudio procedural offline.
* `src/main.ts`: Maquina de estados do duelo por eliminacao tatica, Hub, Colecao, Balcao Clandestino e controles hibridos Touch + Mouse/Teclado.
