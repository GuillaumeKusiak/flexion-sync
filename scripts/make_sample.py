"""Builds the anonymised sample sheet used in Sprint 1.

No real student data: names are placeholders ("Aluno 01"...). The layout follows
Eudes's description (one row per lesson in Google Sheets) and must be checked
against a real copy of the sheet (Needs Validation).
Run: python3 scripts/make_sample.py
"""
import csv, random, datetime as dt, pathlib

random.seed(20261023)
root = pathlib.Path(__file__).resolve().parent.parent
out = root / "data" / "amostra-agenda-2026-10.csv"

students = [f"Aluno {i:02d}" for i in range(1, 15)]
teachers = ["Prof. A", "Prof. B", "Prof. C"]
durations = [45, 60, 60, 60, 90]
slots = ["08:00", "09:30", "11:00", "14:00", "16:30", "18:00", "19:30"]

def add_min(hhmm, m):
    h, mi = map(int, hhmm.split(":"))
    t = h * 60 + mi + m
    return f"{t // 60:02d}:{t % 60:02d}"

rows = []
for s in students:
    per_week = random.choice([1, 1, 2, 2, 3])
    weekdays = random.sample(range(5), per_week)
    slot = random.choice(slots)
    dur = random.choice(durations)
    teacher = random.choice(teachers)
    day = dt.date(2026, 10, 1)
    while day.month in (10, 11) and day <= dt.date(2026, 11, 6):
        if day.weekday() in weekdays:
            rows.append([day.strftime("%d/%m/%Y"), slot, add_min(slot, dur), s, teacher, ""])
        day += dt.timedelta(days=1)

rows.sort(key=lambda r: (dt.datetime.strptime(r[0], "%d/%m/%Y"), r[1]))

# Real-life variations the parser must accept
rows[3][1] = rows[3][1].replace(":", "h")          # 08h00 style
rows[5][3] = "  " + rows[5][3].lower() + " "       # spacing / case
rows[8][5] = "reposição"                           # make-up lesson (PB-06 later)
rows[12][5] = "cancelada pelo aluno"               # still counted until PB-06
# Lesson stored as an instant in UTC: 01/11 00:30 UTC = 31/10 21:30 in São Paulo
rows.append(["2026-11-01T00:30:00Z", "", "22:30", "Aluno 07", "Prof. B", "hora em UTC"])

# Rows that must be rejected, with the reason shown to staff
bad = [
    ["14/10/2026", "18:00", "19:00", "", "Prof. A", "aluno não informado"],
    ["31/09/2026", "09:30", "10:30", "Aluno 02", "Prof. C", ""],
    ["20/10/2026", "19:00", "18:00", "Aluno 05", "Prof. A", ""],
    ["22/10/2026", "manhã", "11:00", "Aluno 09", "Prof. B", ""],
]
dup = list(rows[20])
for i, r in enumerate(bad):
    rows.insert(15 + i * 17, r)
rows.insert(22, dup)                                # exact duplicate

with out.open("w", newline="", encoding="utf-8") as f:
    w = csv.writer(f)
    w.writerow(["Data", "Início", "Fim", "Aluno", "Professor", "Observação"])
    w.writerows(rows)
print(f"{len(rows)} rows -> {out}")
