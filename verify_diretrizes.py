"""
Trava automatizada das Diretrizes Permanentes Tefo Games para o Sinucation.
Executada automaticamente em todo build (build_local.py) para impedir regressoes
de ergonomia, tipografia, semiotica SVG, pilares mobile e estilo editorial.
"""

import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent


def run_checks() -> dict:
    errors: list[str] = []

    html_path = ROOT / "www/index.html"
    main_path = ROOT / "src/main.ts"
    icons_path = ROOT / "src/ui/icons.ts"
    cat_path = ROOT / "src/data/catalog.ts"
    scene_path = ROOT / "src/render/scene3d.ts"
    manifest_path = ROOT / "www/manifest.webmanifest"

    html = html_path.read_text(encoding="utf-8")
    ts_main = main_path.read_text(encoding="utf-8")
    ts_icons = icons_path.read_text(encoding="utf-8")
    ts_cat = cat_path.read_text(encoding="utf-8")
    ts_scene = scene_path.read_text(encoding="utf-8")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))

    # 1. Piso tipografico >= 10.0px em CSS e TS inline
    font_rules = []
    for label, text in [("www/index.html", html), ("src/main.ts", ts_main)]:
        for match in re.finditer(r"font-size:\s*([0-9.]+)px", text):
            val = float(match.group(1))
            font_rules.append(val)
            if val < 10.0:
                errors.append(f"[TIPOGRAFIA] {label} contem font-size {val}px (< 10.0px)")

    # 2. Zero glifos Unicode crus em controles interativos
    banned_glyphs = ["\u25c0", "\u25b6", "\u21ba", "\u21bb", "\u2715", "\u2605", "\u203a"]
    for label, text in [("www/index.html", html), ("src/main.ts", ts_main)]:
        for g in banned_glyphs:
            if g in text:
                errors.append(f"[SEMIOTICA] {label} contem glifo Unicode cru {g!r}; use src/ui/icons.ts")

    # 3. Zero travessoes em UI copy e diretrizes (ignora bloco <style> p/ permitir CSS calc(100% - 4px))
    html_no_style = re.sub(r"<style>.*?</style>", "", html, flags=re.DOTALL)
    for label, text in [
        ("www/index.html", html_no_style),
        ("src/data/catalog.ts", ts_cat),
        ("AGENTS.md", (ROOT / "AGENTS.md").read_text(encoding="utf-8")),
        ("docs/05", (ROOT / "docs/05_SERIE_REVISAO_ERGONOMIA_UX_E_BALANCEAMENTO_V10.md").read_text(encoding="utf-8")),
        ("docs/06", (ROOT / "docs/06_DIRETRIZES_PERMANENTES_TEFO_GAMES.md").read_text(encoding="utf-8")),
    ]:
        for dash in ["\u2014", "\u2013", " - ", "---"]:
            if dash in text:
                errors.append(f"[EDITORIAL] {label} contem travessao proibido {dash!r}")

    # 4. Consistencia de IDs DOM entre main.ts e index.html
    ids_used = set(re.findall(r"getElementById\('([^']+)'\)", ts_main))
    ids_defined = set(re.findall(r'id="([^"]+)"', html)) | set(re.findall(r'id="([^"]+)"', ts_main))
    missing_ids = sorted(ids_used - ids_defined)
    if missing_ids:
        errors.append(f"[DOM] IDs referenciados em main.ts ausentes do HTML: {missing_ids}")

    # 5. Pilares Mobile-First & UX Tefo Games obrigatorios
    if manifest.get("orientation") != "landscape":
        errors.append("[MOBILE] manifest.webmanifest deve manter orientation='landscape'")
    if "force-landscape" not in html or "safe-area-inset-left" not in html:
        errors.append("[MOBILE] index.html deve preservar #app.force-landscape e env(safe-area-inset-*)")
    if "sinucation_active_run_v1" not in ts_main:
        errors.append("[SESSAO] Auto-Save Mid-Run (sinucation_active_run_v1) ausente em src/main.ts")
    if "btn-speed" not in html or "fastSim" not in ts_main:
        errors.append("[RITMO] Toggle de velocidade 1X/2X (#btn-speed / fastSim) ausente")
    if "active-mods-strip" not in html or "syncActiveModifiersStrip" not in ts_main:
        errors.append("[HUD] Faixa zero-estado-oculto (#active-mods-strip) ausente")
    if "shop-delta-box" not in html or "buildShopOfferDeltaHtml" not in ts_main:
        errors.append("[LOJA] Comparador de deltas (.shop-delta-box) ausente")
    if "isEnemyTelegraph" not in ts_scene:
        errors.append("[TELEGRAPH] Telegraph visual de mira do rival ausente em src/render/scene3d.ts")

    if errors:
        for err in errors:
            print(err, file=sys.stderr)
        raise SystemExit(1)

    summary = {
        "status": "OK",
        "font_rules_checked": len(font_rules),
        "min_font_px": min(font_rules) if font_rules else 0,
        "dom_ids_verified": len(ids_used),
    }
    print("DIRETRIZES_TEFO_GAMES_OK:", json.dumps(summary))
    return summary


if __name__ == "__main__":
    run_checks()
