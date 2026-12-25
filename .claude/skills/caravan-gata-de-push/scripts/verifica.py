#!/usr/bin/env python3
"""Verificări înainte de push pentru Caravan. Doar citește, nu modifică nimic."""
import base64
import re
import shutil
import subprocess
import sys
from pathlib import Path


def git(*args):
    return subprocess.run(["git", *args], capture_output=True, text=True, errors="replace")


_rad = git("rev-parse", "--show-toplevel")
if _rad.returncode:
    sys.exit("Nu pot verifica: rulează scriptul din folderul proiectului (Git: " + _rad.stderr.strip() + ")")
RAD = Path(_rad.stdout.strip())
probleme = []


def text(cale):
    return (RAD / cale).read_text(encoding="utf-8", errors="ignore")


def g(*args):
    return git("-C", str(RAD), *args)


fisiere = [f for f in g("ls-files", "-co", "--exclude-standard", "-z").stdout.split("\0")
           if f and (RAD / f).is_file()]
cod = [f for f in fisiere if not f.startswith(("vendor/", ".claude/"))
       and f.endswith((".js", ".css", ".html", ".sql", ".ts", ".md", ".json", ".toml", ".txt"))]

# 1. Conflicte
for f in g("diff", "--name-only", "--diff-filter=U").stdout.split("\n"):
    if f:
        probleme.append(f"CONFLICT nerezolvat: {f}")
for f in cod:
    if re.search(r"^(<{7} |>{7} )", text(f), re.M):
        probleme.append(f"CONFLICT, au rămas semne în fișier: {f}")

# 2. Chei secrete, în fișiere și în commiturile care pleacă (nu afișează cheia)
SECRETE = re.compile(
    r"sb_secret_[A-Za-z0-9_-]{10,}|sk_(?:live|test)_[A-Za-z0-9]{10,}|whsec_[A-Za-z0-9]{10,}"
    r"|-----BEGIN [A-Z ]*PRIVATE KEY|VAPID_PRIVATE_KEY[\"']?\s*[=:]\s*[\"']?[A-Za-z0-9_-]{43}\b")
JWT = re.compile(r"eyJ[A-Za-z0-9_-]+\.(eyJ[A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+")


def are_secret(continut):
    if SECRETE.search(continut):
        return True
    for corp in JWT.findall(continut):
        try:
            if b"service_role" in base64.urlsafe_b64decode(corp + "=" * (-len(corp) % 4)):
                return True
        except ValueError:
            pass
    return False


for f in fisiere:
    if not f.startswith("vendor/") and (RAD / f).stat().st_size < 2_000_000 and are_secret(text(f)):
        probleme.append(f"CHEIE SECRETĂ posibilă: {f}")

if g("rev-parse", "-q", "--verify", "origin/main").returncode:
    print("Notă: origin/main lipsește, commiturile care pleacă nu au fost verificate de chei.")
else:
    for c in g("rev-list", "origin/main..HEAD").stdout.split():
        adaugate = [l[1:] for l in g("show", "-m", "--format=", c).stdout.splitlines() if l.startswith("+")]
        if are_secret("\n".join(adaugate)):
            probleme.append(f"CHEIE SECRETĂ posibilă în commitul {c[:7]}: rămâne în istoric chiar dacă a fost ștearsă apoi")

# 3. Sintaxă JS
if shutil.which("node"):
    for f in cod:
        if f.endswith(".js"):
            r = subprocess.run(["node", "--check", str(RAD / f)], capture_output=True, text=True)
            if r.returncode:
                linii = r.stderr.strip().splitlines()
                probleme.append(f"SINTAXĂ {f}: {linii[0] if linii else 'eroare'}")
else:
    print("Notă: Node lipsește, sintaxa JS nu a fost verificată.")

# Aceleași verificări pe varianta din commit, dacă diferă de cea de pe disc
for f in g("diff", "--name-only", "-z", "HEAD").stdout.split("\0"):
    if not f or f.startswith(("vendor/", ".claude/")):
        continue
    r = g("show", f"HEAD:{f}")
    if r.returncode:
        continue
    if re.search(r"^(<{7} |>{7} )", r.stdout, re.M):
        probleme.append(f"CONFLICT în commit: {f}; reparația nu e salvată")
    if f.endswith(".js") and shutil.which("node"):
        if subprocess.run(["node", "--check", "-"], input=r.stdout, capture_output=True, text=True).returncode:
            probleme.append(f"SINTAXĂ în commit: {f}; reparația nu e salvată")

# 4. Versiuni ?v=: fișierul s-a schimbat după ce a primit numărul actual?
REF = re.compile(r"[\"'](?:\./)?([\w./-]+\.(?:js|css))\?v=(\d+)")


def introdus(ref, pagina):
    """Commitul în care pagina a primit numărul; -m --first-parent vede și numerele puse la un merge."""
    baza = ["log", "-1", "--format=%h", f"-S{ref}"]
    return (g(*baza, "--", pagina).stdout.strip()
            or g(*baza, "-m", "--first-parent", "--", pagina).stdout.strip())


versiuni = {}
for pagina in [f for f in cod if f.endswith(".html") and "/" not in f]:
    salvat = set(REF.findall(g("show", f"HEAD:{pagina}").stdout))
    acum = set(REF.findall(text(pagina)))
    for f, v in sorted(acum):
        versiuni.setdefault(f, {})[pagina] = int(v)
        if not (RAD / f).is_file():
            probleme.append(f"LIPSEȘTE {f}, cerut de {pagina}")
        elif g("cat-file", "-e", f"HEAD:{f}").returncode:
            probleme.append(f"NEADĂUGAT în commit: {f}, cerut de {pagina}")
    for f, v in sorted(salvat | acum):
        if (f, v) not in salvat:
            continue  # numărul e nou, încă nesalvat în commit
        c = introdus(f"{f}?v={v}", pagina)
        if not c:
            probleme.append(f"VERSIUNE {f}: nu pot afla când a apărut ?v={v} în {pagina}; verifică manual")
        elif g("diff", "--quiet", c, "HEAD", "--", f).returncode == 1:
            sfat = "" if (f, v) in acum else "; numărul nou există, dar nu e salvat în commit"
            probleme.append(f"VERSIUNE {f}: schimbat după ?v={v} din {pagina} (commit {c}){sfat}")
        elif (f, v) in acum and g("diff", "--quiet", "HEAD", "--", f).returncode == 1:
            probleme.append(f"VERSIUNE {f}: modificare nesalvată, fără număr nou în {pagina} (acum v={v})")
for f, pagini in versiuni.items():
    if len(set(pagini.values())) > 1:
        lista = ", ".join(f"{p} v={v}" for p, v in pagini.items())
        probleme.append(f"VERSIUNI DIFERITE {f}: {lista}. Următorul număr bun: {max(pagini.values()) + 1}")

print("\n".join(probleme) if probleme else "Totul e în regulă.")
sys.exit(1 if probleme else 0)
