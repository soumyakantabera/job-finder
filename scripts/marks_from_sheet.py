# Turns an "Apply" sheet into marks for the site: python3 scripts/marks_from_sheet.py sheet.xlsx marks.sql
import openpyxl, re, sys
ws = openpyxl.load_workbook(sys.argv[1])['Apply']
rules = [('adecco.com', 'adecco', r'/([^/]+)/?$'), ('randstad.it', 'randstad', r'_([^_/]+)/?$'), ('manpower.it', 'manpower', r'/(\d+)/?$'),
         ('synergie-italia.it', 'synergie', r'-(\d+)/?$'), ('michaelpage.it', 'michaelpage', r'/ref/(jn-[\d-]+)'), ('hays.com', 'hays', r'_(\d+)/?$')]
out = {}
for r in ws.iter_rows(min_row=6):
    url = r[5].hyperlink.target if r[5].hyperlink else None
    if not url: continue
    status, notes = str(r[8].value or '').strip().lower(), str(r[10].value or '').strip().upper()
    mark = 'applied' if status == 'applied' else 'skipped' if notes.startswith(('SKIPPED', 'CLOSED')) else 'saved'
    for host, src, rx in rules:
        m = host in url and re.search(rx, url.split('?')[0])
        if m: out[f'{src}:{m[1].lower()}'] = (mark, str(r[7].value or '')[:10])
with open(sys.argv[2], 'w') as f:
    for i, (m, on) in out.items():
        assert re.fullmatch(r'[a-z]+:[a-z0-9-]+', i), i
        f.write(f"INSERT INTO marks VALUES ('{i}','{m}',{repr(on) if re.fullmatch(r'[0-9-]{10}', on) else "datetime('now')"}) ON CONFLICT(id) DO NOTHING;\n")
from collections import Counter; print(len(out), Counter(out.values()))
