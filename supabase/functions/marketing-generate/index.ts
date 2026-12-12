// API: pide al proveedor una imagen de producto para el Marketing Studio.
//
//   POST /functions/v1/marketing-generate
//   Authorization: Bearer <access_token del usuario>   (+ header apikey)
//   Body JSON: {
//     product_id: uuid,
//     media_id?: uuid,          // la foto del producto de la que partir
//     variant_id?: uuid,
//     purpose?: 'catalogo' | 'ficha' | 'redes' | 'historia'   (por defecto catalogo)
//     category?: 'bolso' | 'prenda_colgada' | 'prenda_doblada' | ...
//     details?: string,         // color, material y acabado reales de ESTA foto
//     extra?: string,           // la nota que escribe el negocio
//     keep_maker_brand?: boolean,
//     dry_run?: boolean         // arma todo y no gasta: devuelve el prompt y el cuerpo
//   }
//
//   202 → { request_id, status, job_id, prompt, cost_hint }
//   200 → { dry_run: true, prompt, endpoint, body }   (con dry_run)
//   4xx/5xx → JSON { error, detail? }
//
// El prompt se arma AQUÍ, no en el navegador: cada generación se paga, así que
// el cliente dice qué producto y para qué, nunca el texto que se envía.
//
// La generación es asíncrona. Esta función deja el trabajo en marketing_jobs y
// contesta; la imagen llega después al webhook, que la copia a Storage y la
// inserta en product_media. Las URLs del proveedor caducan a los siete días,
// por eso no se guardan como si fueran definitivas.
//
// Secretos: HIGGSFIELD_API_KEY (formato "<id>:<secret>", tal cual lo pide su
// cabecera Authorization) y, opcional, HIGGSFIELD_IMAGE_ENDPOINT.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildPrompt, CATEGORIES, USES } from '../_shared/studioPrompts.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
  });
}

const API = 'https://api.higgsfield.ai';

// Marketing Studio Image: "creates and edits campaign images up to 4K from
// text or images", $0,016 por imagen. Es el modelo de imagen con edición que
// la API REST sí expone; GPT Image 2.6, que fue el que mejor respetó el
// acabado del metal en las pruebas por MCP, devuelve model_not_found por REST.
const MODEL = 'marketing_studio_image';

// OJO: el path REST de este modelo no está en la documentación pública de
// Higgsfield, que solo publica el patrón /{proveedor}/{modelo}/{variante} y los
// ejemplos de Soul, Kling y Minimax. Por eso se puede corregir sin tocar
// código, con el secreto HIGGSFIELD_IMAGE_ENDPOINT, y si el path no existe la
// función lo dice con todas sus letras en vez de fallar en silencio.
//
// Se lee en CADA petición y no una vez al arrancar: una constante de módulo la
// evalúa el isolate al cargarse, así que cambiar el secreto no surtía efecto
// hasta que el isolate se reciclaba. Costaba un rato de confusión y lecturas
// falsas, y leerlo aquí no cuesta nada.
// La regla, comprobada contra la API: el path es la URL del catálogo sin
// "/models". open.higgsfield.ai/models/marketing-studio/image ->
// api.higgsfield.ai/marketing-studio/image.
const endpointPath = () =>
  Deno.env.get('HIGGSFIELD_IMAGE_ENDPOINT') ?? '/marketing-studio/image';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Usa POST.' }, 405);

  try {
    const apiKey = Deno.env.get('HIGGSFIELD_API_KEY');
    if (!apiKey) return json({ error: 'Falta el secreto HIGGSFIELD_API_KEY.' }, 500);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } },
    );

    // ---- Usuario y negocio ----
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData?.user) {
      return json({ error: 'Token inválido: se necesita el access_token de un usuario.' }, 401);
    }
    const { data: profile } = await supabase
      .from('profiles').select('business_id').eq('id', userData.user.id).single();
    if (!profile?.business_id) {
      return json({ error: 'El usuario no tiene un negocio asociado.' }, 403);
    }

    // ---- Entrada ----
    const body = await req.json().catch(() => null);
    if (!body?.product_id) return json({ error: 'Falta "product_id".' }, 400);

    const has = (o: object, k: unknown) => typeof k === 'string' && Object.hasOwn(o, k);
    const purpose: string = has(USES, body.purpose) ? body.purpose : 'catalogo';
    const category: string = has(CATEGORIES, body.category) ? body.category : 'accesorio';
    const extra = typeof body.extra === 'string' ? body.extra.slice(0, 500) : '';
    const details = typeof body.details === 'string' ? body.details.slice(0, 1000) : '';

    // RLS ya limita la consulta al negocio del usuario: si el producto no
    // aparece, o no existe o no es suyo, y en ambos casos la respuesta es la
    // misma para no confirmar que existe en otro negocio.
    const { data: product } = await supabase
      .from('products').select('id, name, business_id').eq('id', body.product_id).single();
    if (!product) return json({ error: 'Producto no encontrado.' }, 404);

    // ---- La foto de la que partimos ----
    let sourceUrl: string | null = null;
    let sourceMediaId: string | null = null;
    if (body.media_id) {
      const { data: media } = await supabase
        .from('product_media').select('id, bucket, path, product_id')
        .eq('id', body.media_id).single();
      if (!media) return json({ error: 'La foto indicada no existe.' }, 404);
      if (media.product_id !== product.id) {
        return json({ error: 'Esa foto no es de ese producto.' }, 400);
      }
      // Firmada y no pública: así sigue funcionando si algún día el bucket deja
      // de serlo, y el enlace que sale de aquí caduca en una hora.
      const { data: signed, error: signErr } = await supabase
        .storage.from(media.bucket).createSignedUrl(media.path, 3600);
      if (signErr || !signed?.signedUrl) {
        return json({ error: `No se pudo leer la foto original: ${signErr?.message ?? 'sin URL'}` }, 500);
      }
      sourceUrl = signed.signedUrl;
      sourceMediaId = media.id;
    }

    // ---- El prompt, armado aquí ----
    const built = buildPrompt({
      productName: product.name,
      category,
      use: purpose,
      details: details || undefined,
      extra: extra || undefined,
      keepMakerBrand: body.keep_maker_brand !== false,
    });

    const ENDPOINT = endpointPath();
    const webhook = `${Deno.env.get('SUPABASE_URL')}/functions/v1/marketing-webhook`;
    const url = `${API}${ENDPOINT}?hf_webhook=${encodeURIComponent(webhook)}`;
    const payload: Record<string, unknown> = {
      prompt: built.prompt,
      aspect_ratio: built.aspect_ratio,
      resolution: '2k',   // en minúsculas: la API rechaza '2K'
      num_images: 1,
    };
    if (built.background === 'transparent') payload.background = 'transparent';
    if (sourceUrl) payload.image_url = sourceUrl;

    if (body.dry_run) {
      return json({
        dry_run: true, endpoint: `${API}${ENDPOINT}`, model: MODEL,
        prompt: built.prompt, aspect_ratio: built.aspect_ratio,
        crop: built.crop, background: built.background,
        tiene_foto_de_origen: Boolean(sourceUrl),
      });
    }

    // ---- Al proveedor ----
    // La clave de idempotencia evita que un reintento del navegador, o un
    // doble clic, compre la misma imagen dos veces.
    const idem = crypto.randomUUID();
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Key ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idem,
      },
      body: JSON.stringify(payload),
    });

    const raw = await res.text();
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(raw); } catch { /* algunos errores no vienen en JSON */ }

    if (!res.ok) {
      // Mensajes en español para la interfaz, con el motivo real detrás.
      if (res.status === 404) {
        return json({
          error: 'La dirección del modelo no existe en el proveedor. Corrige el secreto '
               + 'HIGGSFIELD_IMAGE_ENDPOINT con el path que aparece en su consola.',
          endpoint: `${API}${ENDPOINT}`, detail: raw.slice(0, 300),
        }, 502);
      }
      if (res.status === 403) {
        return json({ error: 'El saldo del proveedor no alcanza para generar la imagen.' }, 402);
      }
      if (res.status === 429) {
        const d = (data?.detail ?? {}) as Record<string, unknown>;
        return json({
          error: 'Hay demasiadas generaciones en cola. Intenta de nuevo en un momento.',
          retry_after_seconds: d.retry_after_seconds ?? res.headers.get('Retry-After'),
        }, 429);
      }
      if (res.status === 423 || res.status === 503) {
        return json({ error: 'El modelo no está disponible ahora mismo. Intenta más tarde.' }, 503);
      }
      return json({ error: 'El proveedor rechazó la petición.', detail: raw.slice(0, 300) }, 502);
    }

    const requestId = String(data.request_id ?? '');
    if (!requestId) {
      return json({ error: 'El proveedor no devolvió un identificador de la petición.', detail: raw.slice(0, 300) }, 502);
    }

    // ---- Queda anotado, para que el webhook sepa dónde va la imagen ----
    const expiresAfter = Number(data.expires_after ?? 0);
    const { data: job, error: jobErr } = await supabase.from('marketing_jobs').insert({
      business_id: profile.business_id,
      product_id: product.id,
      variant_id: body.variant_id ?? null,
      source_media_id: sourceMediaId,
      request_id: requestId,
      status: String(data.status ?? 'queued'),
      model: MODEL,
      purpose,
      category,
      prompt: built.prompt,
      created_by: userData.user.id,
      // Se guarda la que manda él, no una armada a mano: su documentación
      // avisa de que puede cambiarla.
      status_url: typeof data.status_url === 'string' ? data.status_url : null,
      expires_at: expiresAfter ? new Date(Date.now() + expiresAfter * 1000).toISOString() : null,
    }).select('id').single();

    // Si no se pudo anotar, la imagen se está generando igual y alguien la está
    // pagando: se dice, en vez de perderla en silencio.
    if (jobErr) {
      return json({
        error: 'La imagen se está generando pero no se pudo registrar el trabajo. '
             + 'Guarda este identificador para reclamarla: ' + requestId,
        request_id: requestId, detail: jobErr.message,
      }, 500);
    }

    return json({
      job_id: job.id,
      request_id: requestId,
      status: data.status ?? 'queued',
      prompt: built.prompt,
    }, 202);
  } catch (e) {
    return json({ error: `Error inesperado: ${(e as Error).message}` }, 500);
  }
});
