# Builds worker/places.json: town name -> [[province, lat, lon]]
# python3 scripts/places.py main.csv italy_geo.json worker/places.json
# main.csv: opendatasicilia/comuni-italiani. italy_geo.json: MatteoHenryChinaski/Comuni-Italiani-2018 (better coordinates).
import csv, json, re, sys, unicodedata
def n(s): return re.sub(r'[^a-z0-9]+',' ',''.join(c for c in unicodedata.normalize('NFD',s) if not unicodedata.combining(c)).lower()).strip()
geo={str(r['istat']).zfill(6):(float(r['lat']),float(r['lng'])) for r in json.load(open(sys.argv[2])) if r.get('lat') and r.get('lng')}
towns, prov = {}, {}
for r in csv.DictReader(open(sys.argv[1], encoding='utf-8')):
    la,lo = geo.get(r['pro_com_t']) or (float(r['lat'] or 0), float(r['long'] or 0))
    if not (35<la<48 and 6<lo<19): print('skipped', r['comune']); continue
    p=[round(la,3), round(lo,3)]
    for part in {n(r['comune']), *(n(x) for x in r['comune'].split('/'))}:
        towns.setdefault(part, []).append([r['sigla'] or 'NA', *p])
    prov[n(r['den_prov'])]=r['sigla'] or 'NA'
for a,b in {'monza brianza':'MB','monza e brianza':'MB','monza e della brianza':'MB','reggio emilia':'RE','forli cesena':'FC'}.items(): prov[a]=b
# capital of each province, for ads that only name the province
cap={}
for name,sig in prov.items():
    for k in (name, name.split(' ')[0]):
        hit=[t for t in towns.get(k,[]) if t[0]==sig]
        if hit: cap.setdefault(sig,hit[0][1:])
cap['MB']=[t for t in towns['monza']][0][1:]; cap['FC']=towns['forli'][0][1:]; 
if 'reggio nell emilia' in towns: cap['RE']=towns['reggio nell emilia'][0][1:]; towns['reggio emilia']=towns['reggio nell emilia']
json.dump({'towns':towns,'prov':prov,'cap':cap}, open(sys.argv[3],'w'), separators=(',',':'))
print(len(towns), len(prov), len(cap), sorted(set(prov.values())-set(cap)))
