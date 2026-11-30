"""Builds anonymised .xlsx files with the same layout as Eudes's Google Sheet
(one column per day, 12 rows per time slot, status by fill colour, struck names
in groups). All names are invented. No real student data.

  data/exemplo-2026-10.xlsx       full month used by the demo
  tests/fixtures/mini.xlsx        small month with hand-checked expected counts
Run: python3 scripts/make_fixtures.py
"""
import datetime as dt, pathlib, random
from openpyxl import Workbook
from openpyxl.styles import PatternFill, Font, Alignment
from openpyxl.styles.colors import Color
from openpyxl.cell.rich_text import CellRichText, TextBlock
from openpyxl.cell.text import InlineFont

root = pathlib.Path(__file__).resolve().parent.parent
GREEN, RED_DARK, RED_LIGHT = "6AA84F", None, "E06666"   # dark red is the theme colour accent2
BLUE, YELLOW, FUCHSIA, ORANGE = "B4C6E7", "FFFF00", "FF00FF", "F7CAAC"
SLOTS = ["7h10 - 8h", "8h - 8h50", "9h - 9h50", "10h - 10h50", "11h - 11h50", "12h - 12h50",
         "13h10 - 14h", "14h - 14h50", "15h - 15h50", "16h - 16h50", "17h - 17h50", "18h - 18h50",
         "19h10 - 20h", "20h - 20h50"]

def fill(c):
    if c == "THEME_RED":
        return PatternFill("solid", fgColor=Color(theme=5), bgColor=Color(theme=5))
    return PatternFill("solid", fgColor=c, bgColor=c)

def serial(d):
    return (d - dt.date(1899, 12, 30)).days

def new_sheet(first_day, ndays):
    wb = Workbook()
    ws = wb.active
    ws.title = str(first_day.year)
    for i in range(ndays):
        ws.cell(1, 3 + i, serial(first_day + dt.timedelta(days=i))).number_format = 'ddd dd/mm'
    for b, label in enumerate(SLOTS):
        r = 2 + b * 12
        ws.cell(r, 1, int(label.split("h")[0]))
        for k in range(12):
            ws.cell(r + k, 2, k * 5)
    return wb, ws

def put(ws, day_idx, slot_idx, text, colour, label=None, offset=2):
    col = 3 + day_idx
    r = 2 + slot_idx * 12
    lab = ws.cell(r, col, label or SLOTS[slot_idx])
    if colour:
        lab.fill = fill(colour)
    cell = ws.cell(r + offset, col)
    cell.value = text
    cell.alignment = Alignment(wrap_text=True)
    if colour:
        cell.fill = fill(colour)
    ws.merge_cells(start_row=r + offset, end_row=r + 11, start_column=col, end_column=col)

def rich(*parts):
    """parts: (text, struck)"""
    return CellRichText(*[TextBlock(InlineFont(strike=True), t) if s else t for t, s in parts])

def mini():
    wb, ws = new_sheet(dt.date(2026, 10, 1), 5)   # Thu 1 to Mon 5 Oct
    # day 0
    put(ws, 0, 0, "Ana Souza \np12", GREEN)
    put(ws, 0, 1, "Bruno Lima", RED_LIGHT)                       # not held
    put(ws, 0, 2, "Ana Souza \n(viagem)", "THEME_RED")           # not held, theme colour
    put(ws, 0, 5, "Almoço", ORANGE)                              # not a lesson
    put(ws, 0, 7, rich(("Turma Alfa \nCarla, ", False), ("Diego", True), (" e Elisa \np5", False)), GREEN)
    put(ws, 0, 9, "Aula", BLUE)                                  # Eudes's own class
    # day 1
    put(ws, 1, 0, "Ana Souza \np14", GREEN)
    put(ws, 1, 1, "Bruno Lima \nfaltou, não avisou", "THEME_RED")
    put(ws, 1, 3, "Reunião com Fulano", GREEN)                   # meeting, not a lesson
    put(ws, 1, 4, "Clara Mendes \nCosta p3", GREEN)              # name on two lines
    put(ws, 1, 6, "Clara Mendes Costa", GREEN, label="13h20 - 14h10", offset=4)   # shifted slot
    put(ws, 1, 8, "Dentista", FUCHSIA)                           # personal
    # day 2
    put(ws, 2, 0, "Bruno Lima \np20", BLUE)                      # to confirm
    put(ws, 2, 2, "Elias Rocha", YELLOW)                         # extra lesson, to confirm
    put(ws, 2, 4, "Elias Rocha \n\"Intrigue au Cirque\" p16", GREEN)   # note with capitals
    put(ws, 2, 7, rich(("Turma Alfa \n", False), ("Carla, Diego e ", True), ("Elisa", False)), GREEN)
    put(ws, 2, 10, "Fabio Nunes e Gil Prado", GREEN)
    # day 3: a note cell without colour and without a name
    put(ws, 3, 1, "anotação solta", None)
    put(ws, 3, 3, "Fabio Nunes e Gil Prado \np8", RED_LIGHT)
    # day 4
    put(ws, 4, 0, "Clara Mendes \np5", GREEN)                    # short form of Clara Mendes Costa
    put(ws, 4, 12, "Ana Souza", GREEN)
    out = root / "tests" / "fixtures" / "mini.xlsx"
    out.parent.mkdir(parents=True, exist_ok=True)
    wb.save(out)
    print("written", out)

def month():
    random.seed(2026_10)
    first = dt.date(2026, 10, 1)
    wb, ws = new_sheet(first, 31)
    people = ["Ana Souza", "Bruno Lima", "Clara Mendes Costa", "Davi Ramos", "Eva Pinto", "Felipe Araújo",
              "Gabriela Torres", "Hugo Barros", "Íris Campos", "Júlia Freitas", "Lucas Moraes", "Marina Dias",
              "Nina Castro", "Otávio Reis", "Paula Gomes", "Rafael Teixeira"]
    groups = [("Turma Alfa", ["Carla", "Diego", "Elisa", "Fábio"]), ("Turma Beta", ["Gil", "Helena", "Igor"]),
              ("Lia Duarte e Mateus Vaz", None)]
    plan = {}
    for p in people + [g[0] for g in groups]:
        days = random.sample(range(5), random.choice([1, 1, 2, 2, 3]))
        plan[p] = (days, random.choice([0, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13]))
    used = set()
    for i in range(31):
        d = first + dt.timedelta(days=i)
        if d.weekday() >= 5:
            continue
        put(ws, i, 5, "Almoço", ORANGE)
        if d.weekday() == 4:
            put(ws, i, 11, "Aula", BLUE)
        for p, (days, slot) in plan.items():
            if d.weekday() not in days or (i, slot) in used or slot == 5:
                continue
            used.add((i, slot))
            roll = random.random()
            colour = GREEN if roll < .72 else (RED_LIGHT if roll < .78 else "THEME_RED") if roll < .9 else BLUE if roll < .96 else YELLOW
            note = random.choice(["", "", "\np%d" % random.randint(10, 120), "\ncahier p%d e%d" % (random.randint(5, 60), random.randint(1, 15))])
            if colour in ("THEME_RED", RED_LIGHT) and random.random() < .5:
                note = random.choice(["\n(viagem)", "\nfaltou, não avisou", "\n(médico)", "\ncancelou na véspera"])
            g = next((x for x in groups if x[0] == p), None)
            if g and g[1]:
                absent = random.sample(g[1], random.choice([0, 0, 1]))
                parts = [(p + " \n", False)]
                for k, m in enumerate(g[1]):
                    sep = "" if k == len(g[1]) - 1 else (" e " if k == len(g[1]) - 2 else ", ")
                    parts.append((m, m in absent))
                    if sep:
                        parts.append((sep, False))
                if note:
                    parts.append((" " + note, False))
                put(ws, i, slot, rich(*parts), colour)
            else:
                put(ws, i, slot, p + " " + note, colour)
        if i in (6, 20):
            put(ws, i, 9, "Consulta médica", FUCHSIA)
    out = root / "data" / "exemplo-2026-10.xlsx"
    wb.save(out)
    print("written", out)

mini()
month()
