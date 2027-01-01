import os
import subprocess
import sys
import verify_diretrizes

verify_diretrizes.run_checks()

ROOT = os.path.dirname(os.path.abspath(__file__))
ESBUILD = os.path.join(ROOT, ".build_tools", "esbuild", "package", "esbuild.exe")
THREE_ENTRY = os.path.join(ROOT, ".build_tools", "three", "package", "build", "three.module.js")
THREE_ADDONS = os.path.join(ROOT, ".build_tools", "three", "package", "examples", "jsm")
ENTRY = os.path.join(ROOT, "src", "main.ts")
OUT = os.path.join(ROOT, "www", "assets", "app.js")

os.makedirs(os.path.dirname(OUT), exist_ok=True)

cmd = [
    ESBUILD,
    ENTRY,
    "--bundle",
    "--format=esm",
    "--target=es2022",
    f"--alias:three={THREE_ENTRY}",
    f"--alias:three/addons={THREE_ADDONS}",
    f"--outfile={OUT}",
    "--sourcemap",
]

res = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True)
if res.stdout:
    print(res.stdout)
if res.stderr:
    print(res.stderr, file=sys.stderr)
sys.exit(res.returncode)
