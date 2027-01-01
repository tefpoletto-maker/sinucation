# Diretrizes Obrigatorias do Projeto Sinucation (Tefo Games)

Toda alteracao futura de **gameplay, estetica 3D, UI, UX, mobile ou balanceamento** neste repositorio deve cumprir integralmente os requisitos abaixo e passar na trava automatica `python verify_diretrizes.py` executada por `python build_local.py`:

1. **Mobile-First Horizontal Forcado:** Manter `landscape` no `manifest.webmanifest`, `#app.force-landscape` (`90deg`) com remapeamento de toque/scroll para celulares em pe e `env(safe-area-inset-*)` nas bordas do HUD.
2. **Tipografia e Alvos de Toque:** `0` declaracoes `font-size < 10px` em CSS ou TS (`tabular-nums` em contadores); todos os botoes, chips e fechos `>= 32px` no mobile; centro da mesa e centro inferior sempre livres; controles secundarios agrupados em popovers (`#cam-popover`, `#spin-popover`).
3. **Semiotica 100% SVG e Zero Estado Oculto:** `0` glifos Unicode crus (`◀`, `▶`, `↺`, `↻`, `✕`, `★`, `›`) em controles; todos os icones via `src/ui/icons.ts`; todo modificador temporario ativo visivel em `#active-mods-strip`; todo elemento 2D/3D inspecionavel no `#inspector` com numeros fieis ao motor fisico (`src/physics/billiards.ts`).
4. **Pilares de Sessao e Loja:** Preservar Auto-Save Mid-Run (`sinucation_active_run_v1` em `localStorage`), toggle `1X / 2X` (`#btn-speed`) deterministico (`1/240s`) e deltas cromaticos `.shop-delta-box` (`+Verde` / `-Vermelho`) nas ofertas do Balcao Clandestino.
5. **Estetica Boteco 3D Low-Poly:** Manter contraste cromatico (Verde = aliado, Vermelho = rival + telegraph de mira, Branco = Bola 8), manchas no pano sem texto impresso, oponente e luminarias com desvio reativo de camera, e para todo novo item/truque incluir SVG + modelo 3D na moldura + animacao 3D de uso + ficha no `#inspector` e Colecao.
6. **Balanceamento Matematico:** Contadores de turnos (*Cadeado*, *Serra*) so decrementam na troca real de turno (`!keepTurn`); todo taco/bola/amuleto pago deve superar o item inicial gratis; validar alteracoes numericas via Monte Carlo (Regular `22%..30%` Win%, dispersao entre estrategias `< 2,5 pp`).
7. **Tipografia Editorial:** Nunca usar travessao (`U+2014`, `U+2013`), hifen solto entre espacos ou linha de tres hifens em codigo, UI ou documentacao.

Consulte a especificacao detalhada em `docs/06_DIRETRIZES_PERMANENTES_TEFO_GAMES.md` e o benchmark quantitativo em `docs/05_SERIE_REVISAO_ERGONOMIA_UX_E_BALANCEAMENTO_V10.md`.
