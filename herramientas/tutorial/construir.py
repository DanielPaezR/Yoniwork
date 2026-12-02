import json, base64, io, sys
from PIL import Image
sys.path.insert(0, sys.argv[1]); D = sys.argv[1]
from pasos import CAPITULOS, PASOS, ORDEN_YONI, ORDEN_ENC, ORDEN_CLI, TEXTOS, QUIEN, META, RAMAS, QUIZ_ROL, CHECKLIST_ROL
pines = json.load(open(f'{D}/pines.json'))

def img64(n):
    import os
    ruta = f'{D}/capturas/{n}.jpg' if os.path.exists(f'{D}/capturas/{n}.jpg') else f'{D}/raw/{n}.png'
    im = Image.open(ruta).convert('RGB')
    im = im.resize((600, round(600 * im.height / im.width)), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, 'JPEG', quality=74, optimize=True, progressive=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()

base = {p[0]: p for p in PASOS}
imgs = {}

def paso(img, rol):
    _, cap, quien, titulo, intro, ps = base[img]
    t = TEXTOS.get(rol, {}).get(img, {})
    cambios = t.get('pines', {})
    lista = []
    for k, (ref, tit, texto) in enumerate(ps):
        if k in cambios: tit, texto = cambios[k]
        caja = None if isinstance(ref, list) else pines[img][ref]
        pos = ref[:2] if isinstance(ref, list) else (caja and [caja['x'], caja['y']])
        if not pos: print('SIN PIN', img, tit); continue
        # w y h: tamaño (en %) de lo que se señala, para enmarcarlo.
        w, h = (caja.get('w'), caja.get('h')) if caja else (ref[2:4] if len(ref) == 4 else (None, None))
        lista.append({'x': pos[0], 'y': pos[1], 'w': w, 'h': h, 'titulo': tit, 'texto': texto})
    if img not in imgs: imgs[img] = img64(img)
    return {'img': img, 'capitulo': cap, 'quien': quien, 'titulo': t.get('titulo', titulo), 'intro': t.get('intro', intro), 'pines': lista}

roles = {}
incluir = sys.argv[3].split(',') if len(sys.argv) > 3 else ['yoni', 'enc', 'cli']
for rol, orden in [(r, o) for r, o in [('yoni', ORDEN_YONI), ('enc', ORDEN_ENC), ('cli', ORDEN_CLI)] if r in incluir]:
    faltan = [p[0] for p in PASOS if p[0] not in sum([ORDEN_YONI, ORDEN_ENC, ORDEN_CLI], [])]
    if faltan: print('PASOS SIN ROL', faltan)
    indice = {img: i for i, img in enumerate(orden)}
    ramas = [{'titulo': r[0], 'sub': r[1], 'emoji': r[2], 'color': r[3], 'suave': r[4], 'pronto': len(r) > 6 and r[6],
              'hojas': [{'texto': h, 'paso': indice[img] if img else None} for h, img in r[5]]} for r in RAMAS[rol]]
    m = META[rol]
    roles[rol] = {**{k: v for k, v in m.items() if k != 'promesas'},
                  'promesas': [{'emoji': e, 'titulo': a, 'texto': b} for e, a, b in m['promesas']],
                  'pasos': [paso(img, rol) for img in orden], 'quien': QUIEN[rol], 'ramas': ramas,
                  'quiz': [{'pregunta': q, 'opciones': o, 'correcta': c, 'explica': e} for q, o, c, e in QUIZ_ROL[rol]],
                  'checklist': CHECKLIST_ROL[rol]}

datos = {'imgs': imgs, 'capitulos': {k: {'nombre': v[0], 'color': v[1]} for k, v in CAPITULOS.items()}, 'roles': roles}
html = open(f'{D}/plantilla.html').read().replace('/*DATOS*/', json.dumps(datos, ensure_ascii=False))
open(sys.argv[2], 'w').write(html)
print(' · '.join(f'{r}: {len(v["pasos"])} pasos' for r, v in roles.items()), '·', len(imgs), 'pantallas ·', round(len(html) / 1e6, 2), 'MB')
