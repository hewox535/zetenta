// Cálculos del comprobante de retención de IVA.
// Igual que Excel: los valores se mantienen sin redondear y solo se redondean
// al mostrarlos (money); redondear pasos intermedios desvía los totales un céntimo.

export function calcLine(line) {
  const total = Number(line.total_with_vat) || 0;
  const exempt = Number(line.exempt_amount) || 0;
  const vatRate = Number(line.vat_rate) || 0;
  const retentionRate = Number(line.retention_rate) || 0;

  const base = (total - exempt) / (1 + vatRate / 100);
  const vat = base * (vatRate / 100);
  const withheld = vat * (retentionRate / 100);
  return { base, vat, withheld };
}

export function calcTotals(lines) {
  let totalPurchase = 0;
  let totalWithheld = 0;
  for (const l of lines) {
    totalPurchase += Number(l.total_with_vat) || 0;
    totalWithheld += calcLine(l).withheld;
  }
  return { totalPurchase, totalWithheld, totalPayable: totalPurchase - totalWithheld };
}

const fmt = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function money(n) {
  return fmt.format(Number(n) || 0);
}

// Bolívares con separadores es-VE y sufijo "Bs" (para el módulo de pedidos).
export function bs(n) {
  return `Bs ${fmt.format(Number(n) || 0)}`;
}

// Dólares con prefijo "$".
export function usd(n) {
  return `$${fmt.format(Number(n) || 0)}`;
}

// yyyy-mm-dd → dd/mm/yyyy
// Fechas y horas siempre en la hora de Venezuela, sin importar la zona del
// equipo. Una fecha sola ('2026-11-28', p. ej. spent_on) se muestra tal cual;
// un instante (created_at, '…T01:15:00Z') se pasa a Caracas: una venta de las
// 9:15 p. m. del 27 es del 27, aunque en UTC ya sea el 28.
export const TZ_VE = 'America/Caracas';
const isDateOnly = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const partsVE = (v) => Object.fromEntries(
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ_VE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(v)).map((x) => [x.type, x.value]),
);

export function formatDate(iso) {
  if (!iso) return '';
  if (isDateOnly(iso)) {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
  const p = partsVE(iso);
  return `${p.day}/${p.month}/${p.year}`;
}

// Hora de Caracas: "2:35 p. m."
export function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('es-VE', { timeZone: TZ_VE, hour: 'numeric', minute: '2-digit', hour12: true });
}

// ¿Este instante cae hoy en Caracas?
export function isTodayVE(iso) {
  return !!iso && formatDate(iso) === formatDate(new Date().toISOString());
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

// Etiqueta legible de una variante a partir de sus atributos, ordenada por eje
// para que coincida con variant_label del servidor. { Color:'Azul', Talla:'M' } → 'Azul · M'
export function variantLabel(attributes, axes) {
  const attrs = attributes || {};
  const keys = axes && axes.length ? axes : Object.keys(attrs).sort();
  return keys.map((k) => attrs[k]).filter(Boolean).join(' · ');
}

// Oferta de un producto: un % de descuento (offer_percent) o un precio fijo
// (offer_price) para todas sus variantes; nunca las dos a la vez.
export const hasOffer = (product) =>
  Number(product?.offer_price) > 0 || Number(product?.offer_percent) > 0;

// Etiqueta corta de la oferta: "−20%" o "$5,00".
export const offerTag = (product) =>
  (Number(product?.offer_price) > 0 ? usd(product.offer_price) : `−${Number(product?.offer_percent)}%`);

// Precio con la oferta del producto aplicada (redondeado a céntimos, igual
// que create_order en el servidor). Sin oferta devuelve el mismo precio.
export function offerPrice(price, product) {
  const p = Number(price) || 0;
  const fixed = Number(product?.offer_price) || 0;
  if (fixed > 0) return fixed;
  const off = Number(product?.offer_percent) || 0;
  return off > 0 && off < 100 ? Math.round(p * (1 - off / 100) * 100) / 100 : p;
}

// Misma fórmula que public.price_with_markup (en centavos para no arrastrar
// errores de coma flotante).
export function priceWithMarkup(cost, percent, round) {
  const cents = Math.round(cost * (100 + percent));
  if (round === 'int') return Math.ceil(cents / 100);
  if (round === '99') return (Math.ceil((cents + 1) / 100) * 100 - 1) / 100;
  return cents / 100;
}
