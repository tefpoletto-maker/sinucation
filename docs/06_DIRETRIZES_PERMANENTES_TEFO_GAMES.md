# 06 · Diretrizes Permanentes de Gameplay, Estetica, Ergonomia, UI, UX e Balanceamento (Tefo Games)

Este documento institucionaliza as diretrizes obrigatorias do **Sinucation** a partir da `v1.1`. Toda nova feature, bola mutante, taco, truque, amuleto, mesa, rival, ajuste visual ou mudanca de interface deve obedecer a estes contratos antes de ser publicada.

## 1. Contrato Ergonomico, Tipografico e de Interface (Mobile-First & Desktop)

| Regra Obrigatoria | Criterio Tecnico Verificavel | Base Teorica Tefo Games |
| :- | :- | :- |
| **Paisagem Horizontal + Safe Areas** | `manifest.webmanifest` `landscape`, `#app.force-landscape` (`90deg`) com scroll touch remapeado e `env(safe-area-inset-*)` nas 4 bordas | Ergonomia Mobile Bimanual |
| **Zero Micro-Fontes (`>= 10,0px`)** | `0` declaracoes `font-size < 10px` em `www/index.html` e `src/**/*.ts`; `tabular-nums` em contadores | Legibilidade Mobile & WCAG |
| **Alvos de Toque (`>= 32px`)** | Todo botao, icone utilitario, fecho e `.deck-chip` com `min-height >= 32px` no mobile (`690x390`) | Lei de Fitts / Apple HIG / Material |
| **Agrupamento Cognitivo (`4 +- 1`)** | Centro inferior 100% aberto; opcoes secundarias recolhidas em `#cam-popover` e `#spin-popover` | Cowan (`4 +- 1`) & Lei de Hick |
| **Semiotica 100% Vetorial SVG** | `0` glifos Unicode crus (`◀ ▶ ↺ ↻ ✕ ★ ›`) em controles; todos os icones em `src/ui/icons.ts` | Nielsen (*Reconhecimento*) |
| **Zero Estado Oculto** | Todo buff/debuff/perigo temporario visivel em `#active-mods-strip` (`0px` quando vazio) | Celia Hodent (*The Gamer's Brain*) |
| **Telegraphing do Rival** | Linha vermelha pulsante de mira do rival em `enemy_thinking` + mini-icones de truques dele no card VS | *Slay the Spire* / *8 Ball Pool* |
| **Fidelidade Numerica Total** | Todo numero exibido no `#inspector` e no Guia coincide com `src/physics/billiards.ts` e `catalog.ts` | Honestidade de Significantes |
| **Pilares de Sessao e Decisao** | Auto-Save Mid-Run (`sinucation_active_run_v1`), velocidade `1X/2X` (`#btn-speed`) e `.shop-delta-box` na Loja | Biblia de Game Design Tefo Games |

## 2. Contrato de Direcao Estetica e Diegese 3D

1. **Identidade Boteco Raiz Low-Poly Clandestino:** Combinar atmosfera tensa low-poly dithering (*Buckshot Roulette* / *CloverPit*) com elementos autenticos de bar brasileiro (*Capote*: Cao Caramelo, gato nos engradados, mesa amarela de litrao, caca-niquel, azulejo, giz azul de quina).
2. **Codigo Cromatico Invariavel:**
   * **Verde (`#22c55e` / `#4ade80`):** Bolas do jogador, aura dos truques do jogador, fusis de vida do jogador e deltas positivos.
   * **Vermelho (`#ef4444`):** Bolas do rival, aura dos truques do rival, linha telegraph de mira inimiga, fusis do rival e alertas de falta/Serra.
   * **Branco (`#ffffff`):** Bola 8 decisiva.
   * **Ciano (`#22d3ee` / `#38bdf8`):** Bola na Mao, clones da Branca Tripla e Passe Fantasma.
3. **Manchas Sem Texto Impresso:** Superficies no feltro (`beer`, `ice`, `sandpaper`, `oil`) jamais carregam palavras escritas na textura; diferenciam-se por cor/padrao visual e explicam-se no `#inspector`.
4. **Checklist de Novo Item / Truque / Mutacao:**
   * Icone vetorial dedicado em `src/ui/icons.ts`.
   * Representacao 3D na moldura ou mesa + animacao 3D propria de ativacao em `src/render/scene3d.ts`.
   * Entrada completa no `#inspector` (o que e + o que afeta matematicamente no jogo) e na aba correspondente de `GUIA E COLECAO`.
   * Desvio dinamico preservado: nenhum novo elemento de cenario ou UI pode bloquear a visao da mesa.

## 3. Contrato de Gameplay e Balanceamento Matematico

1. **Fidelidade de Turnos:** Qualquer efeito com duracao em turnos (`lockedTurns`, `sawActiveTurns` ou futuros efeitos) so pode decrementar quando o turno efetivamente troca de dono (`!keepTurn`).
2. **Progressao de Valor:** Todo Taco, Bola Mutante ou Amuleto pago no Balcao Clandestino deve apresentar desempenho superior ao equipamento basico gratuito em simulacao isolada.
3. **Tetos Anti-Quebra:** Efeitos de dano direto ou adicao de bolas devem possuir limite explicito (`max 1` no saco para *Polvora* e *Parasita*; teto de `6` bolas ativas por grupo para *Bola Clandestina*).
4. **Faixas Alvo de Simulacao Monte Carlo:**
   * Vitoria Global (campanha de 4 mesas): `24% a 30%` (Jogador Regular `22% a 30%`, Iniciante `7% a 14%`, Veterano `42% a 52%`).
   * Dispersao maxima entre as 3 filosofias taticas (*Agressiva*, *Controle*, *Economia/Sabotagem*): `< 2,5 pp`.
   * Protagonismo da Bola 8: `>= 65%` das vitorias decididas encacapando a Bola 8 limpa.

## 4. Trava Automatizada de Build (`verify_diretrizes.py`)

O script `verify_diretrizes.py` e executado automaticamente dentro de `python build_local.py`. Qualquer regressao tipografica (`< 10px`), glifo Unicode cru, ID DOM orfao, pilar mobile removido ou travessao proibido (`U+2014`, `U+2013`, hifen entre espacos ou tres hifens) interrompe o build imediatamente com diagnostico exato.
