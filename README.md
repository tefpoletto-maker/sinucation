# Sinucation (v0.9)

**Estudio:** Tefo Games (subdivisao Cames)
**Plataformas:** Mobile (Google Play Store via Capacitor, Horizontal Paisagem Forcado) e Desktop (Mouse e Teclado)
**Teste Remoto (GitHub Pages):** https://tefpoletto-maker.github.io/sinucation/

Roguelike 3D low-poly de sinuca mutante e sabotagem diegetica, unindo tensao tatica de mesa estilo *Buckshot Roulette*, *CloverPit* e *Balatro* com ambientacao noturna de boteco brasileiro (*Capote*: azulejo engordurado, porta de aco meia-aberta com transeuntes bebados, cao caramelo, gato de rua e 28 modelos 3D CC0).

## Destaques da Versao v0.9 (Mobile-First)

* **Tela Horizontal Garantida no Celular:** Manifesto PWA e Capacitor travados em paisagem, botao de Tela Cheia e rotacao automatica `90deg` caso o navegador mobile abra com trava vertical.
* **Camera Touch Livre, Caminhada 1a Pessoa e 9 Angulos:** Modo `ANDAR/CAM` com joystick analogico virtual para caminhar livremente pelo boteco (em camera orbital ou 1a pessoa no nivel dos olhos), arraste de 1 dedo fora da mesa, pinca/pan de 2 dedos e 9 atalhos de angulos (`SUL`, `TACO`, `TOPO`, `OESTE`, `NORTE`, `LESTE`, `↺45°`, `BAR`, `↻45°`).
* **Caixa de Efeito Retratil:** Fica minimizada por padrao em um botao compacto com mini-branca ao vivo e abre o pad ampliado apenas ao clicar.
* **Oponente Vivo e Luminarias Inteligentes:** O rival permanece presente no boteco fora da vez dele, recua para o fundo segurando seu taco, caminha ate a mesa na vez dele e desvia lateralmente quando o jogador ou a camera se aproximam. As luminarias suspensas tambem se elevam e se afastam da linha de visao em angulos altos ou proximos.
* **Inspecao Mobile Universal:** Tocar ou segurar sobre qualquer bola, mancha na mesa, cacapa, pino, tabela especial, truque 3D, vida, moeda, taco, oponente ou mascote abre uma janela explicando detalhes e o que o elemento afeta no jogo.
* **14 Truques com Animacoes 3D Exclusivas na Mesa:** Cada um dos 14 truques executa uma coreografia 3D propria sobre o pano ao ser usado (*Coice do Capeta*, *Branca Tripla*, *Mao Boba*, *Passe Fantasma*, *Bola Clandestina*, *Copo Sujo* com mancha aleatoria despejada na hora, *Pano de Bar* esfregando e limpando as manchas, *Serra de Ferro*, *Cadeado*, *Apagao de Fumaca*, *Ima de Bolso*, *Dose de Cachaca*, *Giz Batizado* e *Cigarro Solto*). As manchas na mesa nao exibem rotulos de texto, sendo diferenciadas pela cor e textura organica ou ao tocar para abrir a caixa de detalhes.

## Como Rodar Localmente (100% Offline)

1. Clique duas vezes em `jogar_local.bat` (ou rode `python -m http.server 8173 --directory www`).
2. Acesse `http://127.0.0.1:8173` no navegador (PC ou celular na mesma rede).

## Como Recompilar e Publicar

* **Compilar bundle local:** `python build_local.py`
* **Publicar no GitHub (`main` e `gh-pages`):** `python gh_publish.py "mensagem"`
