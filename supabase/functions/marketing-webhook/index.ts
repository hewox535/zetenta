// Recibe del proveedor el aviso de que una generación terminó, guarda la
// imagen en nuestro Storage y la agrega al álbum del producto.
//
//   POST /functions/v1/marketing-webhook
//   Lo llama el proveedor, no el navegador: NO lleva JWT de Supabase.
//   Hay que desplegarla con --no-verify-jwt (ver supabase/config.toml).
//
// Dos cosas gobiernan el diseño:
//
// 1. NO SE CREE LO QUE LE LLEGA. El cuerpo del aviso trae la URL de la imagen,
//    pero actuar sobre eso significaría que cualquiera que acierte un
//    request_id puede meterle una foto ajena al producto de un negocio. Así
//    que el aviso solo sirve de campanazo: con el request_id buscamos el
//    trabajo en nuestra tabla y le preguntamos al proveedor, con NUESTRA
//    clave, cuál es el estado de verdad. Lo que se guarda sale de esa
//    respuesta. Como efecto secundario, la función es segura incluso antes de
//    que el secreto de firma esté configurado.
//
// 2. LA IMAGEN SE COPIA. Las URLs del proveedor caducan a los siete días. Si
//    guardáramos el enlace, los catálogos se quedarían sin fotos sin que nadie
//    tocara nada.
//
// Secretos: HIGGSFIELD_API_KEY, SUPABASE_SERVICE_ROLE_KEY y, recomendado,
// HIGGSFIELD_WEBHOOK_SECRET (el "whsec_..." de la consola del proveedor).

import { createClient } from 'npm:@supabase/supabase-js@2';

const API = 'https://api.higgsfield.ai';
const BUCKET = 'product-media';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json' },
  });
}

// Standard Webhooks: la firma es HMAC-SHA256 de "<id>.<timestamp>.<cuerpo>"
// con el secreto en base64, y la cabecera puede traer varias separadas por
// espacio ("v1,<firma> v1,<otra>") mientras rotan el secreto.
async function firmaValida(secret: string, id: string, ts: string, raw: string, header: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(atob(secret.replace(/^whsec_/, '')), (c) => c.charCodeAt(0)),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${raw}`));
  const esperada = btoa(String.fromCharCode(...new Uint8Array(mac)));
  // Comparación en tiempo constante: una comparación normal filtra, por lo que
  // tarda, cuántos caracteres del principio acertó quien intenta adivinarla.
  const iguales = (a: string, b: string) => {
    if (a.length !== b.length) return false;
    let d = 0;
    for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return d === 0;
  };
  return header.split(' ').some((p) => iguales(p.replace(/^v1,/, ''), esperada));
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Usa POST.' }, 405);

  const raw = await req.text();

  // ---- Firma, cuando hay secreto configurado ----
  const secret = Deno.env.get('HIGGSFIELD_WEBHOOK_SECRET');
  const whId = req.headers.get('webhook-id') ?? '';
  const whTs = req.headers.get('webhook-timestamp') ?? '';
  const whSig = req.headers.get('webhook-signature') ?? '';
  if (secret) {
    if (!whId || !whTs || !whSig) return json({ error: 'Aviso sin firmar.' }, 401);
    // Cinco minutos de tolerancia: sin esto, quien capture un aviso válido
    // puede reenviarlo cuando quiera.
    if (Math.abs(Date.now() / 1000 - Number(whTs)) > 300) {
      return json({ error: 'Aviso fuera de tiempo.' }, 401);
    }
    if (!(await firmaValida(secret, whId, whTs, raw, whSig))) {
      return json({ error: 'Firma inválida.' }, 401);
    }
  }

  let aviso: Record<string, unknown> = {};
  try { aviso = JSON.parse(raw); } catch { return json({ error: 'Cuerpo ilegible.' }, 400); }
  const requestId = String(aviso.request_id ?? '');
  if (!requestId) return json({ error: 'Falta request_id.' }, 400);

  const apiKey = Deno.env.get('HIGGSFIELD_API_KEY');
  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  );

  try {
    const { data: job } = await db.from('marketing_jobs')
      .select('*').eq('request_id', requestId).single();
    // Un request_id que no es nuestro: se contesta 200 para que no lo
    // reintente dos horas, pero no se hace nada.
    if (!job) return json({ ok: true, nota: 'No es un trabajo de este proyecto.' });

    // Ya se procesó: el proveedor reintenta y avisa que pueden llegar
    // repetidos. Que la imagen exista es la prueba de que se hizo.
    if (job.media_id) return json({ ok: true, nota: 'Ya estaba guardada.' });

    // ---- La verdad la da el proveedor, no el aviso ----
    const statusUrl = job.status_url || `${API}/requests/${requestId}/status`;
    const res = await fetch(statusUrl, { headers: { Authorization: `Key ${apiKey}` } });
    if (!res.ok) {
      // 5xx para que reintente: puede ser un tropiezo momentáneo suyo.
      return json({ error: 'No se pudo confirmar el estado con el proveedor.' }, 502);
    }
    const real = await res.json();
    const estado = String(real.status ?? '');

    const patch: Record<string, unknown> = { status: estado, webhook_id: whId || null };
    if (real.expires_at) patch.expires_at = real.expires_at;

    // Ni las rechazadas por moderación ni las fallidas las cobra el proveedor.
    if (estado !== 'completed') {
      patch.error = typeof real.error === 'string' ? real.error
        : estado === 'nsfw' ? 'La imagen fue rechazada por la moderación del proveedor.'
        : null;
      await db.from('marketing_jobs').update(patch).eq('id', job.id);
      return json({ ok: true, status: estado });
    }

    const url = real?.images?.[0]?.url;
    if (!url) {
      await db.from('marketing_jobs').update({
        ...patch, status: 'failed', error: 'Terminó sin imagen.',
      }).eq('id', job.id);
      return json({ ok: true, nota: 'Terminó sin imagen.' });
    }

    // ---- Copiar la imagen a nuestro Storage ----
    const img = await fetch(url);
    if (!img.ok) return json({ error: 'No se pudo descargar la imagen.' }, 502);
    const tipo = img.headers.get('content-type') ?? 'image/png';
    const ext = tipo.includes('jpeg') ? 'jpg' : tipo.includes('webp') ? 'webp' : 'png';
    const bytes = new Uint8Array(await img.arrayBuffer());
    const path = `${job.business_id}/${job.product_id}/${crypto.randomUUID()}.${ext}`;

    const { error: upErr } = await db.storage.from(BUCKET)
      .upload(path, bytes, { contentType: tipo, upsert: false });
    if (upErr) return json({ error: `No se pudo guardar la imagen: ${upErr.message}` }, 500);

    // Va al final del álbum: la original sigue siendo la principal hasta que
    // el negocio decida otra cosa.
    const { data: ultima } = await db.from('product_media')
      .select('sort_order').eq('product_id', job.product_id)
      .order('sort_order', { ascending: false }).limit(1).maybeSingle();

    const { data: media, error: insErr } = await db.from('product_media').insert({
      business_id: job.business_id,
      product_id: job.product_id,
      variant_id: job.variant_id,
      bucket: BUCKET,
      path,
      sort_order: (ultima?.sort_order ?? -1) + 1,
      source: 'generated',
      generated_from: job.source_media_id,
      prompt: job.prompt,
      model: job.model,
      request_id: requestId,
      generated_at: new Date().toISOString(),
    }).select('id').single();

    if (insErr) {
      // El archivo ya subió: si no se puede anotar, se quita para no dejar
      // basura suelta en Storage que nadie va a reclamar.
      await db.storage.from(BUCKET).remove([path]);
      return json({ error: `No se pudo anotar la imagen: ${insErr.message}` }, 500);
    }

    await db.from('marketing_jobs')
      .update({ ...patch, media_id: media.id, error: null }).eq('id', job.id);

    return json({ ok: true, status: estado, media_id: media.id, path });
  } catch (e) {
    // 5xx a propósito: el proveedor reintenta hasta dos horas y así no se
    // pierde una imagen ya pagada por un tropiezo nuestro.
    return json({ error: `Error inesperado: ${(e as Error).message}` }, 500);
  }
});
