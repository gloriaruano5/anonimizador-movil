# Anonimizador para el móvil

Quita los datos personales de **fotos y PDF** dentro del propio teléfono: nombres, DNI, teléfonos, correos, cuentas, CIF, empresas… Hace una copia limpia para mandarla por WhatsApp o por correo. **Los documentos no se suben a ningún sitio.**

Es la versión de bolsillo del Anonimizador del ordenador, y usa el mismo detector: una prueba comprueba que los dos dicen exactamente lo mismo.

## Instalarla en el móvil (una sola vez)

### 1. Subirla a GitHub (desde el ordenador)

1. Entra en [github.com](https://github.com) con tu cuenta.
2. Arriba a la derecha, pulsa **+** y luego **New repository**.
3. En *Repository name* escribe `anonimizador-movil`. Marca **Public** y no toques nada más. Pulsa **Create repository**.
4. En la página que se abre, pulsa el enlace **uploading an existing file**.
5. Descomprime el ZIP en el ordenador y abre la carpeta `anonimizador-movil`. Selecciona **todo lo que hay dentro** (Ctrl + E) y arrástralo a la página de GitHub. Espera a que termine de subir.
6. Abajo, pulsa **Commit changes**.
7. Arriba, entra en **Settings** y, en el menú de la izquierda, en **Pages**. En *Branch* elige **main** y **/(root)**, y pulsa **Save**.
8. Espera uno o dos minutos y recarga la página. Arriba aparecerá la dirección de tu app, del estilo `https://tu-usuario.github.io/anonimizador-movil/`.

> El repositorio es público porque así GitHub lo publica gratis. Lo único que hay en él es el programa. Tus documentos y tus listas de palabras se quedan en tu teléfono y nunca pasan por GitHub.

### 2. Instalarla en el teléfono

1. Abre esa dirección en **Chrome**, en el móvil.
2. Pulsa el botón **Instalar** de arriba a la derecha. Si no aparece, usa el menú **⋮** y luego **Añadir a pantalla de inicio** o **Instalar aplicación**.
3. Ábrela una vez **con conexión**. Ese primer día baja unos 11 MB: el lector de fotos en español. Desde entonces funciona **sin conexión**.

## Cómo se usa

- **Documentos:** pulsa *Hacer una foto* o *Elegir fotos o PDF*, y luego *Limpiar*.
- **Qué tachar:** los interruptores deciden qué tipos de dato se tachan, y lo que apagues se quedará visible. En *Palabras que se tachan siempre* van los nombres, apellidos y empresas que tengan que desaparecer siempre, uno por línea. Todo se guarda solo, en el teléfono.
- **Limpios:** cada copia lleva su estado.
  - **Listo:** limpia y comprobada. *Ver* para mirarla, *Compartir* para mandarla, *Guardar* para dejarla en Descargas.
  - **Revisar:** no se ha podido limpiar del todo, y debajo dice por qué. No se hace copia a propósito.

### Para que las fotos salgan bien

Haz la foto **de frente**, con **buena luz** y con el papel entero dentro. Antes de leerla, la app le quita las sombras y le sube el contraste, pero tiene un límite. Si la foto se lee mal, la marca como **Revisar** y te pide que la repitas: con una foto borrosa se podría escapar un dato sin que nadie lo note.

## Qué hace por dentro

1. Lee el texto de cada página. Si el PDF tiene texto, lo saca de dentro del archivo; si es una foto o un escaneado, lo lee con el lector.
2. Busca los datos y los tapa con recuadros negros **sólidos**, que sustituyen los píxeles.
3. **Vuelve a leer la copia** y comprueba que no queda nada. Si encuentra algo, lo tapa y vuelve a leer, hasta tres veces. Si aun así queda algo, no hay copia: una copia a medio limpiar es peor que ninguna.
4. La copia es una imagen por página: no lleva texto escondido, ni metadatos, ni la ubicación GPS que suelen llevar las fotos. A cambio, el texto de la copia no se puede seleccionar.

La página le prohíbe al navegador conectarse a ningún sitio que no sea la propia app (`Content-Security-Policy` en `index.html`), y una prueba vigila que el código no lleve ninguna dirección de internet.

## Lo que no hace

- **Seudonimiza, no anonimiza.** Quita lo que sabe reconocer, pero el texto libre («el encargado del turno de noche de la nave 3») se le escapa.
- **El lector se equivoca leyendo.** Lo que no lee, no lo tacha. **Abre cada copia antes de mandarla.**
- **El nombre del archivo no se limpia.** La copia se llama como el original, con «(limpio)» al final.
- Word no, de momento. Para eso está la versión del ordenador.
- Como mucho 15 páginas por PDF. Para más, mejor el ordenador.

## Para quien la mantenga

- `js/deteccion.js` es una copia del detector de Python (`anonimizador/nucleo/patrones.py` y `deteccion.py`). Si se cambia uno, hay que cambiar el otro y regenerar `pruebas/esperado_python.json` con `pruebas/generar_esperado.py`.
- Antes de subir una versión nueva, ejecuta `python herramientas/hacer_sw.py`. Así los teléfonos saben que hay cambios y se los bajan.
- Pruebas:
  - `node --test pruebas/*.test.mjs`: el detector frente al de Python, el bloqueo de conexiones y el PDF.
  - `python pruebas/navegador/probar_motor.py <carpeta>`: el motor en Chromium. Relee las copias con otro lector (hacen falta `playwright`, `pymupdf` y `rapidocr-onnxruntime`).
  - `python pruebas/navegador/probar_app.py <documentos> <capturas>`: la app entera con tamaño de móvil, también sin conexión.
  - `pruebas/navegador/hacer_documentos.py` genera los documentos de prueba, todos inventados.

Librerías incluidas, cada una con su licencia en `vendor/`: [pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0) y [tesseract.js](https://tesseract.projectnaptha.com/) (Apache 2.0). La letra es Atkinson Hyperlegible (OFL).
