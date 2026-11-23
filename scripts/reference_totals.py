"""Independent re-calculation of October totals, written separately from the
JavaScript code, used to cross-check PB-02 while the daughters' manual
totals are not yet available. Output: data/totais-referencia-2026-10.csv
"""
import csv, pathlib, datetime as dt, re, unicodedata
from zoneinfo import ZoneInfo

root = pathlib.Path(__file__).resolve().parent.parent
src = root / "data" / "amostra-agenda-2026-10.csv"
out = root / "data" / "totais-referencia-2026-10.csv"
SP = ZoneInfo("America/Sao_Paulo")

def key(name):
    n = unicodedata.normalize("NFD", " ".join(name.split())).encode("ascii", "ignore").decode()
    return n.lower()

def minutes(t):
    m = re.fullmatch(r"(\d{1,2})[:h](\d{2})", t.strip())
    return int(m[1]) * 60 + int(m[2]) if m else None

totals, names, seen = {}, {}, set()
with src.open(encoding="utf-8") as f:
    for r in csv.DictReader(f):
        d, s, e, who = r["Data"].strip(), r["Início"], r["Fim"], r["Aluno"]
        if not who.strip():
            continue
        if "T" in d:
            local = dt.datetime.fromisoformat(d.replace("Z", "+00:00")).astimezone(SP)
            day, start = local.date(), local.hour * 60 + local.minute
        else:
            try:
                day = dt.datetime.strptime(d, "%d/%m/%Y").date()
            except ValueError:
                continue
            start = minutes(s)
        end = minutes(e)
        if start is None or end is None or end <= start:
            continue
        sig = (day, start, end, key(who))
        if sig in seen:
            continue
        seen.add(sig)
        if (day.year, day.month) != (2026, 10):
            continue
        k = key(who)
        names.setdefault(k, " ".join(who.split()).title().replace("Aluno", "Aluno"))
        totals[k] = totals.get(k, 0) + end - start

with out.open("w", newline="", encoding="utf-8") as f:
    w = csv.writer(f, delimiter=";")
    w.writerow(["Aluno", "Horas"])
    for k in sorted(totals):
        h = totals[k] / 60
        w.writerow([names[k], f"{h:.2f}".replace(".", ",")])
print(f"{len(totals)} students -> {out}")
