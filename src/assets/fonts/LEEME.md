# Carlito

Carlito (SIL Open Font License 1.1, ver `OFL.txt`) tiene las **mismas métricas que
Calibri**: mismos anchos de carácter, mismo interlineado. El comprobante de retención
replica un formato oficial hecho en Calibri, así que con Carlito se ve igual en
cualquier equipo, tenga o no Calibri instalada (los Mac no la traen).

Se usa en dos sitios, y por eso tiene que ser la misma fuente en los dos:

- `src/index.css` la declara con `@font-face` para `.comprobante`, así la vista y la
  impresión dejan de depender de las fuentes del equipo.
- `src/lib/withholdingPdf.jsx` la incrusta en el PDF que se descarga.

## Por qué están recortadas

Las originales (<https://github.com/google/fonts/tree/main/ofl/carlito>) pesan 628 KB
y 682 KB porque traen cirílico y griego. Aquí están recortadas a latino con:

```sh
pyftsubset Carlito-Regular.ttf --output-file=Carlito-Regular.ttf \
  --unicodes="U+0000-00FF,U+0100-017F,U+2018-201F,U+2026,U+20A0-20BF,U+2122,U+2212,U+00B0,U+00BA,U+00AA" \
  --layout-features='' --no-hinting --desubroutinize --drop-tables+=GSUB,GPOS,GDEF,DSIG
```

Quedan en 36 KB y 34 KB, con acentos, ñ, €, $, º, ª y el signo menos tipográfico.
Si alguna vez hace falta un carácter fuera de ese rango, vuelve a recortar desde la
original ampliando `--unicodes`; no edites estos archivos a mano.
