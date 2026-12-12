// Los prompts del Marketing Studio viven en el servidor, no aquí.
//
// El motivo no es de orden: es que cada generación se paga. Si el prompt se
// armara en el navegador, cualquiera con las herramientas de desarrollo abiertas
// podría mandar el texto que quisiera y nosotros pagaríamos la factura. La
// Edge Function recibe qué producto, para qué y la nota del negocio, y arma el
// prompt ella misma con estas mismas reglas.
//
// Esta reexportación existe para que la interfaz use las MISMAS etiquetas de
// categorías y usos que el servidor, sin copiarlas y que se separen con el
// tiempo. Es un archivo de JavaScript puro, sin nada de Deno, así que Vite lo
// empaqueta igual que cualquier otro módulo.
export { CATEGORIES, USES, buildPrompt } from '../../supabase/functions/_shared/studioPrompts.js';
