// Choques de clases CSS entre archivos.
//
// Vite junta todos los .css en una sola hoja global: si dos módulos usan la misma clase
// (p. ej. `.inv-row` en inventario y en facturas), el que carga después le pisa el diseño al
// otro sin que nada avise. Así se rompió el inventario en escritorio tras PR #78.
//
// Este chequeo falla si una clase aparece como raíz de un selector en más de un archivo .css.
// Cada módulo debe usar su propio prefijo (inv- inventario, fac- facturas, fs- facturación,
// fin- finanzas, st- estadísticas…). Si un archivo de verdad necesita ajustar una clase de
// otro, se anota abajo con el motivo.
//
// Uso: npm run check:css   (también corre con npm run lint)
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED = {
  'fm-foot': 'pie de FinModal: descuentos e inventario ajustan su variante',
  'fm-body': 'cuerpo de FinModal: facturación ajusta etiquetas de sus formularios (.fm-body .fs-*)',
  'totals-row': 'fila de totales: estadísticas la reutiliza',
  'inv-card': 'inventario: index.css tiene estilos previos a inventory.css',
  'inv-card-name': 'inventario: index.css tiene estilos previos a inventory.css',
  'inv-var-row': 'inventario: index.css tiene estilos previos a inventory.css',
  'inv-var-info': 'inventario: index.css tiene estilos previos a inventory.css',
  'fin-delta': 'variación vs. período anterior: estadísticas usa la de finanzas',
};

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const files = [];
const walk = (dir) => {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.css')) files.push(p);
  }
};
walk(path.join(root, 'src'));

const owners = new Map();
for (const file of files) {
  const css = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector] of css.matchAll(/([^{}]+)\{/g)) {
    const sel = selector.trim();
    if (sel.startsWith('@') || /^(from|to|\d)/.test(sel)) continue;
    for (const part of sel.split(',')) {
      const m = part.trim().match(/^\.([a-zA-Z][\w-]*)/);
      if (!m) continue;
      if (!owners.has(m[1])) owners.set(m[1], new Set());
      owners.get(m[1]).add(path.relative(root, file));
    }
  }
}

const clashes = [...owners].filter(([cls, set]) => set.size > 1 && !ALLOWED[cls]);
if (clashes.length) {
  console.error(`✗ ${clashes.length} clase(s) CSS definidas en más de un archivo (una pisa a la otra):\n`);
  for (const [cls, set] of clashes) console.error(`  .${cls}\n    ${[...set].join('\n    ')}\n`);
  console.error('Usa un prefijo propio del módulo. Si el ajuste es intencional, agrégalo a ALLOWED en scripts/check-css.mjs con el motivo.');
  process.exit(1);
}
console.log(`✓ CSS sin choques de clases entre archivos (${files.length} archivos, ${owners.size} clases).`);
