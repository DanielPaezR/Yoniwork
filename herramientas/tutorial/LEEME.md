# Tutorial de YoniWork

El tutorial que se ve en la app (Más → "Cómo se usa" y los botones "?") sale
de aquí. Hay dos: el de Yoni y el de los encargados. El de los encargados no
trae las pantallas del jefe.

- `pasos.py`: los textos. Cada pantalla con sus puntos numerados, el orden
  de cada rol, los textos que cambian por rol, el mapa, la prueba y la lista
  para arrancar.
- `plantilla.html`: la página del tutorial (portada, mapa, recorrido y final).
- `capturas/`: las pantallas (con datos de ejemplo) y `pines.json`, dónde va
  cada número.
- `construir.py`: arma los dos archivos que sirve el backend.

## Cambiar un texto

```bash
python3 construir.py . ../../backend/tutoriales/yoni.html yoni
python3 construir.py . ../../backend/tutoriales/encargados.html enc
```

Para cambiar qué pantalla abre el botón "?", mira `frontend/src/servicios/ayuda.js`.

## Volver a tomar las capturas (si una pantalla cambió)

Se necesita la app corriendo en local con datos de ejemplo (usuarios yoni,
laura y una mesa V3 con QR). `capturas.cjs` y `capturas2.cjs` reciben una
carpeta de trabajo y guardan en `<carpeta>/doc/raw/*.png` y
`<carpeta>/doc/pines.json`; el token del QR de la mesa va en
`<carpeta>/tokv3.txt`. `fotosdemo.cjs` sube fotos de ejemplo a los platos. `capturas3.cjs` toma
las 3 pantallas de la agenda directo en `capturas/` (en PNG: pasarlas a JPG de
720 px de ancho) y actualiza `pines.json`.
Después se copian las PNG a `capturas/` como JPG y se vuelve a construir.
