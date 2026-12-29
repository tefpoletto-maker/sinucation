"""Publica o projeto Sinucation no GitHub (branches main e gh-pages) via GitHub CLI."""

import base64
import concurrent.futures
import hashlib
import json
import os
import subprocess
import sys
import tempfile

OWNER = "tefpoletto-maker"
REPO = "sinucation"
FULL_REPO = f"{OWNER}/{REPO}"
REPO_DESC = "Sinucation: Roguelike 3D de sinuca mutante e boteco brasileiro (Tefo Games v0.8)"
HOMEPAGE_URL = f"https://{OWNER}.github.io/{REPO}/"

GH_CMD = os.path.expanduser(
    r"~\.gemini\config\plugins\github\skills\github\scripts\gh.cmd"
)

SKIP_DIRS = {".build_tools", "node_modules", "dist", ".git", "__pycache__"}
SKIP_EXTS = {".map", ".log", ".pyc"}
SKIP_FILES = {".DS_Store", "Thumbs.db"}


def gh_api(endpoint: str, method: str = "GET", payload: dict | None = None) -> tuple[int, str]:
    cmd = [GH_CMD, "api", "-X", method, endpoint]
    tmp_path = None
    try:
        if payload is not None:
            fd, tmp_path = tempfile.mkstemp(suffix=".json", prefix="gh_payload_")
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(payload, handle)
            cmd.extend(["--input", tmp_path])
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        out = proc.stdout.strip() if proc.returncode == 0 else (proc.stderr.strip() or proc.stdout.strip())
        return proc.returncode, out
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def ensure_repo() -> None:
    code, out = gh_api(f"repos/{FULL_REPO}", "GET")
    if code == 0:
        print(f"Repositorio existente: https://github.com/{FULL_REPO}")
        return
    print(f"Criando repositorio publico {FULL_REPO}...")
    code, out = gh_api(
        "user/repos",
        "POST",
        {
            "name": REPO,
            "description": REPO_DESC,
            "homepage": HOMEPAGE_URL,
            "private": False,
            "auto_init": True,
            "has_issues": True,
        },
    )
    if code != 0:
        raise RuntimeError(f"Falha ao criar repositorio: {out}")
    print(f"Repositorio criado: https://github.com/{FULL_REPO}")


def collect_files(base_dir: str) -> list[tuple[str, str]]:
    items: list[tuple[str, str]] = []
    for root, dirs, fnames in os.walk(base_dir):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for fn in sorted(fnames):
            if fn in SKIP_FILES:
                continue
            _, ext = os.path.splitext(fn)
            if ext.lower() in SKIP_EXTS:
                continue
            abs_p = os.path.join(root, fn)
            rel_p = os.path.relpath(abs_p, base_dir).replace("\\", "/")
            items.append((rel_p, abs_p))
    return items


def upload_blob_bytes(raw: bytes) -> str:
    b64 = base64.b64encode(raw).decode("ascii")
    code, out = gh_api(
        f"repos/{FULL_REPO}/git/blobs",
        "POST",
        {"content": b64, "encoding": "base64"},
    )
    if code != 0:
        raise RuntimeError(f"Falha ao enviar blob ({len(raw)} bytes): {out}")
    return json.loads(out)["sha"]


def upsert_branch(branch: str, tree_entries: list[dict], commit_msg: str) -> str:
    code, out = gh_api(
        f"repos/{FULL_REPO}/git/trees",
        "POST",
        {"tree": tree_entries},
    )
    if code != 0:
        raise RuntimeError(f"Falha ao criar tree para {branch}: {out}")
    tree_sha = json.loads(out)["sha"]

    ref_code, ref_out = gh_api(f"repos/{FULL_REPO}/git/ref/heads/{branch}", "GET")
    parents = []
    if ref_code == 0:
        parents = [json.loads(ref_out)["object"]["sha"]]

    c_code, c_out = gh_api(
        f"repos/{FULL_REPO}/git/commits",
        "POST",
        {"message": commit_msg, "tree": tree_sha, "parents": parents},
    )
    if c_code != 0:
        raise RuntimeError(f"Falha ao criar commit em {branch}: {c_out}")
    commit_sha = json.loads(c_out)["sha"]

    if ref_code == 0:
        u_code, u_out = gh_api(
            f"repos/{FULL_REPO}/git/refs/heads/{branch}",
            "PATCH",
            {"sha": commit_sha, "force": True},
        )
    else:
        u_code, u_out = gh_api(
            f"repos/{FULL_REPO}/git/refs",
            "POST",
            {"ref": f"refs/heads/{branch}", "sha": commit_sha},
        )
    if u_code != 0:
        raise RuntimeError(f"Falha ao atualizar ref {branch}: {u_out}")
    return commit_sha


def main() -> None:
    base_dir = os.path.dirname(os.path.abspath(__file__))
    commit_msg = (
        sys.argv[1]
        if len(sys.argv) > 1
        else "Publica Sinucation v0.8 (codigo completo e build web mobile/desktop)"
    )

    ensure_repo()
    files = collect_files(base_dir)
    print(f"Arquivos coletados: {len(files)}")

    unique_payloads: dict[str, bytes] = {}
    file_digest: dict[str, str] = {}
    for rel_p, abs_p in files:
        raw = open(abs_p, "rb").read()
        digest = hashlib.sha256(raw).hexdigest()
        unique_payloads[digest] = raw
        file_digest[rel_p] = digest

    empty_digest = hashlib.sha256(b"").hexdigest()
    unique_payloads[empty_digest] = b""

    digest_to_blob: dict[str, str] = {}
    print(f"Enviando {len(unique_payloads)} blobs unicos para {FULL_REPO}...")
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        fut_map = {
            pool.submit(upload_blob_bytes, raw): digest
            for digest, raw in unique_payloads.items()
        }
        done_count = 0
        for fut in concurrent.futures.as_completed(fut_map):
            digest = fut_map[fut]
            digest_to_blob[digest] = fut.result()
            done_count += 1
            if done_count % 15 == 0 or done_count == len(unique_payloads):
                print(f"  Progresso blobs: {done_count}/{len(unique_payloads)}")

    nojekyll_sha = digest_to_blob[empty_digest]

    main_tree = [
        {
            "path": rel_p,
            "mode": "100644",
            "type": "blob",
            "sha": digest_to_blob[file_digest[rel_p]],
        }
        for rel_p, _ in files
    ]
    if not any(e["path"] == ".nojekyll" for e in main_tree):
        main_tree.append(
            {"path": ".nojekyll", "mode": "100644", "type": "blob", "sha": nojekyll_sha}
        )

    pages_tree = [
        {
            "path": rel_p[len("www/") :],
            "mode": "100644",
            "type": "blob",
            "sha": digest_to_blob[file_digest[rel_p]],
        }
        for rel_p, _ in files
        if rel_p.startswith("www/") and len(rel_p) > len("www/")
    ]
    if not any(e["path"] == ".nojekyll" for e in pages_tree):
        pages_tree.append(
            {"path": ".nojekyll", "mode": "100644", "type": "blob", "sha": nojekyll_sha}
        )

    main_sha = upsert_branch("main", main_tree, commit_msg)
    print(f"Branch main atualizada: {main_sha[:8]} ({len(main_tree)} arquivos)")

    pages_sha = upsert_branch("gh-pages", pages_tree, f"{commit_msg} [gh-pages]")
    print(f"Branch gh-pages atualizada: {pages_sha[:8]} ({len(pages_tree)} arquivos)")


if __name__ == "__main__":
    main()
