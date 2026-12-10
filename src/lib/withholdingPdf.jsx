import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import WithholdingPrint from '../components/WithholdingPrint';
import carlitoRegularUrl from '../assets/fonts/Carlito-Regular.ttf?url';
import carlitoBoldUrl from '../assets/fonts/Carlito-Bold.ttf?url';

// Descarga del comprobante de retención en PDF.
//
// El PDF no se vuelve a dibujar a mano: se lee del comprobante ya renderizado
// (la posición, los bordes, el relleno y el texto de cada celda) y se vuelca en
// vectores. Así el archivo sale idéntico al formato oficial que se ve en
// pantalla y al que salía por "Imprimir", y no puede desfasarse si algún día se
// toca WithholdingPrint o su CSS.

// Carlito: mismas métricas que la Calibri del formato oficial. La incrustamos en
// el PDF (jsPDF la reduce a los caracteres usados: +~25 KB) para que el archivo no
// dependa de las fuentes del equipo que lo abra. Es la misma que el CSS carga para
// la vista y la impresión, así que los tres salen idénticos.
const FONT = 'Carlito';

const MM = 72 / 25.4;   // mm → pt
const PX = 72 / 96;     // px de CSS → pt
const PAGE = { w: 1008, h: 612 };           // legal horizontal (@page del CSS)
const MARGIN = { x: 22 * MM, y: 16 * MM };  // = padding de .comprobante al imprimir
// Ancho en px de CSS del área útil: el mismo que usa el navegador al imprimir,
// para que los tamaños de letra (fijos en px) queden en la misma proporción.
const STAGE_W = (PAGE.w - 2 * MARGIN.x) / PX;

// ---------------------------------------------------------------- utilidades

const toBase64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

let fontData = null;
async function loadFont() {
  fontData ||= Promise.all([carlitoRegularUrl, carlitoBoldUrl].map(async (url) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`no se pudo cargar la fuente (${res.status})`);
    return toBase64(await res.arrayBuffer());
  })).catch((e) => { fontData = null; throw e; });
  return fontData;
}

// Registra Carlito en el documento. Si por lo que sea no se pudo traer, el PDF se
// hace igual con la Helvetica del propio formato PDF: más vale un comprobante con
// otra letra que ningún comprobante.
async function embedFont(doc) {
  try {
    const [regular, bold] = await loadFont();
    doc.addFileToVFS('Carlito-Regular.ttf', regular);
    doc.addFont('Carlito-Regular.ttf', FONT, 'normal');
    doc.addFileToVFS('Carlito-Bold.ttf', bold);
    doc.addFont('Carlito-Bold.ttf', FONT, 'bold');
    return FONT;
  } catch {
    return 'helvetica';
  }
}

function parseColor(v) {
  const m = /rgba?\(([^)]+)\)/.exec(v || '');
  if (!m) return null;
  const p = m[1].split(',').map(parseFloat);
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}

// Métricas reales de cada fuente, para colocar la línea base exactamente donde
// la puso el navegador (y no "a ojo" a partir del alto de la caja).
let measureCtx = null;
const metrics = new Map();
function fontMetrics(font) {
  if (metrics.has(font)) return metrics.get(font);
  measureCtx ||= document.createElement('canvas').getContext('2d');
  measureCtx.font = font;
  const m = measureCtx.measureText('Hxy');
  const asc = m.fontBoundingBoxAscent;
  const desc = m.fontBoundingBoxDescent;
  const out = Number.isFinite(asc) && Number.isFinite(desc) ? { asc, desc } : null;
  metrics.set(font, out);
  return out;
}

function baselineOf(line, cs) {
  const h = line.bottom - line.top;
  const fm = fontMetrics(cs.font);
  if (!fm) return line.top + h * 0.78;
  return line.top + (h - (fm.asc + fm.desc)) / 2 + fm.asc;
}

// Las líneas que el navegador pintó para un nodo de texto. Se mide palabra por
// palabra con un Range y se agrupan por altura: así salen bien tanto los <br>
// del texto legal como el ajuste de línea de las cabeceras de la tabla.
function lineBoxes(node) {
  const text = node.nodeValue;
  const range = document.createRange();
  const lines = [];
  for (const m of text.matchAll(/\S+/g)) {
    range.setStart(node, m.index);
    range.setEnd(node, m.index + m[0].length);
    const r = range.getBoundingClientRect();
    if (!r.width && !r.height) continue;
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.top - r.top) < 1) {
      last.words.push(m[0]);
      last.right = Math.max(last.right, r.right);
      last.bottom = Math.max(last.bottom, r.bottom);
    } else {
      lines.push({ words: [m[0]], left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
  }
  return lines.map((l) => ({ ...l, text: l.words.join(' ') }));
}

const SIDES = [
  ['Top', (r) => [r.left, r.top, r.right, r.top]],
  ['Right', (r) => [r.right, r.top, r.right, r.bottom]],
  ['Bottom', (r) => [r.left, r.bottom, r.right, r.bottom]],
  ['Left', (r) => [r.left, r.top, r.left, r.bottom]],
];

// ------------------------------------------------------------------- dibujo

function drawSheet(doc, host, font) {
  const sheet = host.querySelector('table.sheet');
  if (!sheet) return;
  const base = sheet.getBoundingClientRect();
  const X = (v) => MARGIN.x + (v - base.left) * PX;
  const Y = (v) => MARGIN.y + (v - base.top) * PX;

  const cells = [...sheet.querySelectorAll('td, th')]
    .map((el) => ({ el, cs: getComputedStyle(el), r: el.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0.5 && r.height > 0.5);

  // Primero todos los rellenos, luego todos los bordes: si no, el fondo de una
  // celda taparía el borde que comparte con la anterior.
  for (const { cs, r } of cells) {
    const bg = parseColor(cs.backgroundColor);
    if (!bg || bg.a < 0.01) continue;
    doc.setFillColor(bg.r, bg.g, bg.b);
    doc.rect(X(r.left), Y(r.top), r.width * PX, r.height * PX, 'F');
  }

  for (const { cs, r } of cells) {
    for (const [side, pts] of SIDES) {
      const w = parseFloat(cs[`border${side}Width`]) || 0;
      if (w < 0.1 || cs[`border${side}Style`] === 'none') continue;
      const col = parseColor(cs[`border${side}Color`]);
      if (!col || col.a < 0.01) continue;
      const [x1, y1, x2, y2] = pts(r);
      doc.setDrawColor(col.r, col.g, col.b);
      doc.setLineWidth(w * PX);
      doc.line(X(x1), Y(y1), X(x2), Y(y2));
    }
  }

  for (const { el, cs, r } of cells) {
    const lines = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      const style = getComputedStyle(n.parentElement);
      for (const line of lineBoxes(n)) lines.push({ ...line, cs: style });
    }
    if (!lines.length) continue;

    // El texto legal desborda sus columnas a propósito y el formato oficial lo
    // recorta en el borde de la caja del Nro.: hay que recortarlo igual aquí.
    const clips = cs.overflow !== 'visible';
    if (clips) {
      doc.saveGraphicsState();
      doc.rect(X(r.left), Y(r.top), r.width * PX, r.height * PX, null); // null = solo la ruta, sin pintarla
      doc.clip();
      doc.discardPath();
    }
    for (const line of lines) {
      const col = parseColor(line.cs.color) || { r: 0, g: 0, b: 0 };
      doc.setTextColor(col.r, col.g, col.b);
      doc.setFont(font, Number(line.cs.fontWeight) >= 600 ? 'bold' : 'normal');
      doc.setFontSize(parseFloat(line.cs.fontSize) * PX);
      const ta = line.cs.textAlign;
      const align = ta === 'right' || ta === 'end' ? 'right' : ta === 'center' ? 'center' : 'left';
      const x = align === 'right' ? line.right : align === 'center' ? (line.left + line.right) / 2 : line.left;
      // El formato apreta las letras (letter-spacing negativo) para acercarse al
      // ancho de la Calibri del sheet; sin trasladarlo, los rótulos de la tabla
      // de operaciones se salen de su casilla.
      const ls = parseFloat(line.cs.letterSpacing);
      doc.text(line.text, X(x), Y(baselineOf(line, line.cs)), {
        align, baseline: 'alphabetic', charSpace: Number.isFinite(ls) ? ls * PX : 0,
      });
    }
    if (clips) doc.restoreGraphicsState();
  }

  return { X, Y };
}

async function toDataUrl(src) {
  try {
    const blob = await (await fetch(src, { mode: 'cors' })).blob();
    return await new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
  } catch {
    return null; // sin sello es mejor que sin comprobante
  }
}

async function drawSello(doc, host, map) {
  const img = host.querySelector('img.sello');
  if (!img?.src || !map) return;
  const data = await toDataUrl(img.src);
  if (!data) return;
  const r = img.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const opacity = parseFloat(getComputedStyle(img).opacity) || 1;
  doc.saveGraphicsState();
  if (opacity < 1) doc.setGState(new doc.GState({ opacity }));
  doc.addImage(data, map.X(r.left), map.Y(r.top), r.width * PX, r.height * PX);
  doc.restoreGraphicsState();
}

// Monta el comprobante fuera de la vista, con el mismo ancho que tendría al
// imprimir, lo mide y lo desmonta.
async function withStage(business, withholding, fn) {
  const host = document.createElement('div');
  host.className = 'ret-pdf-stage';
  host.style.width = `${STAGE_W}px`;
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<WithholdingPrint business={business} withholding={withholding} />));
    // Medir antes de que la fuente esté lista daría las cajas de línea de la
    // fuente de reserva, que es más ancha.
    try {
      await Promise.all([document.fonts.load(`400 10.5px ${FONT}`), document.fonts.load(`700 10.5px ${FONT}`)]);
    } catch { /* si falla, se mide con lo que haya */ }
    const img = host.querySelector('img.sello');
    if (img && !img.complete) await new Promise((res) => { img.onload = res; img.onerror = res; });
    return await fn(host);
  } finally {
    root.unmount();
    host.remove();
  }
}

// --------------------------------------------------------------------- API

// Nombre con el que se guarda el comprobante, el mismo que ya usaba la vista
// al imprimir: "137 Inversiones XYZ 15-07-2026".
export function withholdingDocTitle(w) {
  const seq = String(Number(String(w.number || '').slice(-8)) || w.number || '');
  const date = (w.issue_date || '').split('-').reverse().join('-');
  return [seq, w.supplier_name, date].filter(Boolean).join(' ');
}

const safeName = (s) => s.replace(/[/\\:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);

export async function withholdingPdf(business, withholding) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'legal', orientation: 'landscape', compress: true });
  doc.setProperties({ title: withholdingDocTitle(withholding) });
  const font = await embedFont(doc);
  await withStage(business, withholding, async (host) => {
    const map = drawSheet(doc, host, font);
    await drawSello(doc, host, map);
  });
  return doc;
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function downloadWithholdingPdf(business, withholding) {
  const doc = await withholdingPdf(business, withholding);
  saveBlob(doc.output('blob'), `${safeName(withholdingDocTitle(withholding))}.pdf`);
}

// Varios comprobantes: un .zip con un PDF por comprobante. onProgress recibe
// cuántos van hechos para poder decirlo en el botón.
export async function downloadWithholdingsZip(business, list, onProgress) {
  const { zipSync } = await import('fflate');
  const files = {};
  for (let i = 0; i < list.length; i++) {
    onProgress?.(i, list.length);
    const doc = await withholdingPdf(business, list[i]);
    let name = `${safeName(withholdingDocTitle(list[i]))}.pdf`;
    for (let n = 2; files[name]; n++) name = `${safeName(withholdingDocTitle(list[i]))} (${n}).pdf`;
    files[name] = new Uint8Array(doc.output('arraybuffer'));
    await new Promise((r) => setTimeout(r, 0)); // deja respirar a la interfaz
  }
  onProgress?.(list.length, list.length);
  // Los PDF ya vienen comprimidos: guardarlos sin recomprimir es instantáneo.
  const zip = zipSync(files, { level: 0 });
  const today = new Date().toISOString().slice(0, 10);
  saveBlob(new Blob([zip], { type: 'application/zip' }), `retenciones-${today}.zip`);
}
