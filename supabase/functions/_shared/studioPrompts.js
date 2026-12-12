// Prompts base del Marketing Studio.
//
// Las fotos que suben los negocios son fotos de teléfono tomadas en la tienda:
// el producto en el piso, sombra del fotógrafo dentro del cuadro, el plástico
// de fábrica todavía puesto, el maniquí delante de toda la vidriera. El modelo
// de imagen, si no se le dice nada, "mejora" el producto: le cambia el color,
// le inventa herrajes, le estiliza la forma. Eso no sirve: el cliente recibe
// algo distinto a lo que le vendieron.
//
// De ahí la regla que ordena todo este archivo, y que conviene no perder de
// vista al editarlo:
//
//   CONSERVAR lo que el producto ES  ·  CORREGIR lo que la FOTO le hizo
//
// El material, el color, la textura, los herrajes y las proporciones son el
// producto y no se tocan. Las arrugas de doblado, el plástico, la sombra, el
// piso y el desorden del fondo son accidentes de la foto y sí se corrigen.
// Roma lo dijo exacto: la camisa salía arrugada. Esa arruga era del empaque,
// no de la camisa.

// Lo más importante que salió de las pruebas: el modelo solo conserva lo que se
// le nombra. A lo que no se nombra le aplica su idea de "mejor", y su idea de
// mejor es más brillante. Una cartera de Roma con herraje gunmetal casi negro
// salió con herraje cromado, con los dos modelos que probamos. Nombrándoselo,
// GPT Image 2.6 lo respeta.
//
// Por eso `details` no es opcional de verdad: antes de generar hay que mirar la
// foto y escribir qué es el producto (color exacto, material, acabado de los
// metales, textura). En el Studio ese paso lo hace un modelo de visión sobre la
// foto que ya está en product_media, y su texto entra aquí. Generar sin eso es
// lo que produce el "se parece pero no es".
const FINISHES =
  'Every metal part keeps the exact tone and finish it has in the reference ' +
  '(dark gunmetal, black chrome, antiqued brass, gold, silver, brushed or polished): ' +
  'never brighten, polish or convert a dark metal into silver or chrome.';

/** Lo que se le exige a toda imagen, sea cual sea el producto. */
const BASE_POSITIVE = [
  'Retouch this exact product photograph into professional commercial imagery.',
  'The product in the reference image is the real article being sold: reproduce it exactly.',
  'Preserve without any alteration: silhouette and proportions, colour and colour variations,',
  'material and weave, surface texture, stitching, seams, hardware, buckles, zippers, chains,',
  'buttons, prints, patterns and the position of every design element.',
  FINISHES,
  'Photographic quality: even, soft, diffuse studio lighting; neutral white balance;',
  'the whole product in sharp focus; true-to-life colour; natural contact shadow only.',
].join(' ');

// Muchos productos de reventa traen impresa la marca del fabricante ("FASHION &
// BAGS" en una de las carteras de Roma). Borrarla deja una foto que no coincide
// con lo que el cliente recibe; dejarla pone una marca ajena en la publicación.
// No hay respuesta correcta: la decide el negocio, así que es una opción.
const KEEP_MAKER_BRAND =
  'Keep the manufacturer name printed on the product exactly as it appears in the reference.';
const HIDE_MAKER_BRAND =
  'Remove the manufacturer name printed on the product, leaving the surface clean and untouched.';

/** Lo que nunca debe aparecer. Va como instrucción negativa explícita. */
const BASE_NEGATIVE = [
  'do not redesign, restyle, beautify or idealise the product',
  'do not change its colour, shade, tone or saturation',
  'do not alter its shape, proportions, length or cut',
  'do not add, remove or move hardware, pockets, buttons, seams or decorations',
  'do not invent patterns, textures or embroidery that are not in the reference',
  'do not turn dark metal into silver or chrome',
  'do not lighten or brighten any dark material',
  'no third-party brand names, logos, monograms or trademarks',
  'no text, no watermark, no caption, no price tag',
  'no human hands, no reflection of the photographer, no phone, no camera',
  'no harsh directional shadow, no blown highlights, no colour cast',
  'no floor tiles, no laminate flooring, no domestic furniture, no shop clutter',
  'no plastic wrapping, no packaging film, no price stickers, no hangers tag',
  'not blurry, not low resolution, not distorted perspective',
].join(', ');

/**
 * Qué corregir según el tipo de producto. La clave es `fix`: son los defectos
 * propios de cómo se fotografía cada cosa en una tienda real.
 */
export const CATEGORIES = {
  bolso: {
    label: 'Bolsos y carteras',
    fix: [
      'Remove the factory plastic film from handles and straps; show the bare material underneath.',
      'Give the bag its natural filled shape, standing upright, as if lightly stuffed for display.',
      'Smooth only the collapse and sag caused by storage; keep genuine grain, crinkle leather',
      'and quilting exactly as they are in the reference.',
      'Straighten the handle and the strap so they fall naturally.',
    ].join(' '),
  },
  prenda_puesta: {
    label: 'Ropa puesta en una persona',
    fix: [
      'The reference shows a person wearing the garment: produce the garment alone.',
      'Remove the person entirely — body, hands, arms, feet — along with any hanging price tag,',
      'its lanyard, and any phone interface element or icon left on the photograph.',
      'Lay the garment out as a clean flat front view showing its full length.',
    ].join(' '),
  },
  prenda_colgada: {
    label: 'Ropa en maniquí o colgada',
    fix: [
      'Present the garment on a clean, seamless invisible-mannequin form (ghost mannequin),',
      'with the collar, shoulders and cuffs holding their proper shape.',
      'Remove the visible mannequin, stand, hanger and any store fixture.',
      'Keep the fabric ribbing, knit and weave texture exactly as in the reference.',
    ].join(' '),
  },
  prenda_doblada: {
    label: 'Ropa doblada o sobre superficie',
    fix: [
      'The garment is creased from being folded in storage: press it flat and smooth.',
      'Remove every fold line, crease and wrinkle caused by packing and folding.',
      'Present it as freshly steamed and pressed, on an invisible-mannequin form so its real cut',
      'and length are visible.',
      'Keep the intended construction: pleats, darts, elastic gathering at the waist, belt loops',
      'and drawstrings stay exactly as designed.',
    ].join(' '),
  },
  calzado: {
    label: 'Calzado',
    fix: [
      'Show the shoe in three-quarter view, holding its proper shape as if worn.',
      'Remove scuffs from handling and the creases of the storage box; keep the real sole tread,',
      'stitching and material finish.',
    ].join(' '),
  },
  accesorio: {
    label: 'Accesorios',
    fix: [
      'Remove protective film and tags; keep every engraving, texture and finish exactly.',
    ].join(' '),
  },
  joyeria: {
    label: 'Joyería',
    fix: [
      'Macro product photography: crisp specular highlights on the metal, stones clean and bright.',
      'Keep the exact metal tone, the number and placement of stones and every engraving.',
    ].join(' '),
  },
};

/**
 * Para qué es la imagen. Cambia el encuadre, el fondo y el formato, no el
 * tratamiento del producto.
 */
export const USES = {
  catalogo: {
    label: 'Catálogo',
    aspect: '1:1',
    crop: '1:1',
    background: 'transparent',
    // Sin sombra: sobre fondo transparente el modelo la hornea como un borrón
    // blanco que se ve sucio en cuanto la imagen se pone sobre otro color.
    // La sombra se dibuja luego en CSS o al componer.
    scene: [
      'Isolated product on a fully transparent background, centred, with generous even margin,',
      'shot straight on at eye level with no perspective distortion.',
      'No shadow of any kind: the background must be cleanly and completely transparent.',
    ].join(' '),
  },
  ficha: {
    label: 'Ficha de producto',
    aspect: '3:4',
    crop: '4:5',
    background: 'opaque',
    scene: [
      'Isolated product centred on a seamless pale neutral studio backdrop (soft warm grey),',
      'soft gradient falloff, gentle contact shadow, generous margin around the product.',
    ].join(' '),
  },
  redes: {
    label: 'Redes sociales',
    aspect: '3:4',
    crop: '4:5',
    background: 'opaque',
    scene: [
      'Editorial lifestyle still life for a fashion brand social post.',
      'Place the product as the clear hero, slightly off-centre, in a tasteful minimal setting',
      'with natural daylight, soft shadows and a calm neutral palette.',
      'Leave deliberate empty negative space in the upper third of the frame for a logo overlay.',
      'Shallow depth of field on the background only; the product stays fully sharp.',
    ].join(' '),
  },
  historia: {
    label: 'Historia / Reel',
    aspect: '9:16',
    crop: '9:16',
    background: 'opaque',
    scene: [
      'Vertical editorial lifestyle composition for a social story.',
      'Product as hero in the lower two thirds, natural daylight, calm neutral palette,',
      'clean empty space in the top third for a logo and a short headline.',
    ].join(' '),
  },
};

/**
 * Arma el prompt final. `extra` es lo que escribe el negocio y va al final,
 * para que pueda pedir cosas sin poder deshacer las reglas de arriba.
 */
export function buildPrompt({
  productName = '', category = '', use = '', details = '', extra = '',
  palette = '', keepMakerBrand = true,
} = {}) {
  const cat = CATEGORIES[category] ?? CATEGORIES.accesorio;
  const u = USES[use] ?? USES.catalogo;

  const parts = [
    BASE_POSITIVE,
    // Lo que de verdad es este producto, leído de su foto. Va justo después de
    // las reglas generales y antes de la escena, porque es lo que el modelo
    // tiene que respetar por encima de cualquier idea estética suya.
    details ? `EXACT COLOUR AND MATERIAL: ${details}` : '',
    keepMakerBrand ? KEEP_MAKER_BRAND : HIDE_MAKER_BRAND,
    cat.fix,
    u.scene,
    palette ? `Colour accents in the scene may echo ${palette}, never on the product itself.` : '',
    extra ? `Additional direction: ${extra}` : '',
    `Strictly avoid: ${BASE_NEGATIVE}.`,
  ];

  return {
    prompt: parts.filter(Boolean).join(' '),
    // `aspect_ratio` es lo que acepta el modelo; `crop` es el formato final.
    // Seedream no tiene 4:5, que es lo que quiere Instagram: se genera en 3:4
    // y se recorta por arriba, que es justo donde el prompt reservó el aire.
    aspect_ratio: u.aspect,
    crop: u.crop,
    background: u.background,
    // El nombre no va al modelo: sirve para nombrar el archivo y la fila.
    label: `${productName} · ${u.label}`,
  };
}

export { BASE_POSITIVE, BASE_NEGATIVE };
