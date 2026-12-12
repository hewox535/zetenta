-- Fotos generadas por el Marketing Studio, dentro del mismo álbum del producto.
--
-- Una imagen generada no es otra cosa que una foto del producto: va en
-- product_media como todas, sale en la ficha y en el catálogo sin que nada más
-- cambie, y hereda las mismas políticas de RLS (hace falta inv_edit_media para
-- subirla, igual que para subir una foto a mano).
--
-- Lo único que se agrega es de dónde salió, porque de eso dependen tres cosas:
-- poder repetir una generación que gustó, poder reclamarle al proveedor un
-- cobro, y poder distinguir a simple vista la foto real de la retocada.
--
-- La regla que ordena el diseño: LA ORIGINAL NUNCA SE PIERDE. Una generada es
-- siempre una FILA NUEVA que apunta a la foto de la que salió; jamás se escribe
-- encima de la original. Poner una generada como principal es reordenar
-- sort_order, no reemplazar nada. Abajo hay un trigger que lo hace cumplir,
-- porque "que no lo haga la aplicación" dura hasta que alguien lo olvide.

alter table product_media
  add column if not exists source         text not null default 'upload',
  add column if not exists generated_from uuid,
  add column if not exists prompt         text,
  add column if not exists model          text,
  add column if not exists request_id     text,
  add column if not exists generated_at   timestamptz;

comment on column product_media.source is
  'upload = foto que subió el negocio. generated = imagen del Marketing Studio.';
comment on column product_media.generated_from is
  'La foto original de la que se generó esta imagen. Null si se generó sin partir de una.';
comment on column product_media.prompt is
  'El prompt completo con el que se generó, para poder repetirla tal cual.';
comment on column product_media.model is
  'Modelo que la generó, por ejemplo gpt_image_2_6.';
comment on column product_media.request_id is
  'Identificador del trabajo en el proveedor, para cuadrar el consumo y reclamar un cobro.';

do $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid='public.product_media'::regclass
                    AND conname='product_media_source_check') THEN
    ALTER TABLE product_media
      ADD CONSTRAINT product_media_source_check CHECK (source IN ('upload','generated'));
  END IF;

  -- Una foto subida a mano no tiene prompt ni modelo ni origen: si los tiene,
  -- alguien está marcando mal las filas y el histórico deja de servir.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid='public.product_media'::regclass
                    AND conname='product_media_generada_coherente') THEN
    ALTER TABLE product_media
      ADD CONSTRAINT product_media_generada_coherente CHECK (
        source = 'generated'
        OR (prompt IS NULL AND model IS NULL AND request_id IS NULL
            AND generated_from IS NULL AND generated_at IS NULL)
      );
  END IF;

  -- ON DELETE SET NULL a propósito, no RESTRICT: product_media ya se borra en
  -- cascada cuando se borra el producto, y un RESTRICT sobre sí misma haría
  -- fallar ese borrado. Quien protege a la original es el trigger de abajo.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid='public.product_media'::regclass
                    AND conname='product_media_generated_from_fkey') THEN
    ALTER TABLE product_media
      ADD CONSTRAINT product_media_generated_from_fkey
      FOREIGN KEY (generated_from) REFERENCES product_media(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Que la original siga siendo la original.
--
-- El modo de fallar que de verdad importa no es que alguien borre la foto: es
-- que "usar como foto principal" se implemente escribiendo encima de la fila
-- que ya existía. Ahí el negocio pierde para siempre cómo se ve el producto de
-- verdad, y nadie se entera hasta que un cliente reclama.
-- ---------------------------------------------------------------------------
create or replace function public.product_media_conserva_original()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
BEGIN
  IF OLD.source = 'upload' AND NEW.source <> 'upload' THEN
    RAISE EXCEPTION 'Una foto original no se convierte en generada: la generada va en una fila nueva'
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.source = 'upload' AND NEW.path IS DISTINCT FROM OLD.path THEN
    RAISE EXCEPTION 'No se reemplaza el archivo de una foto original (%): agrega una fila nueva', OLD.path
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $function$;

drop trigger if exists product_media_conserva_original on product_media;
create trigger product_media_conserva_original
  before update on product_media
  for each row execute function public.product_media_conserva_original();

-- Para listar las generadas de un producto y para encontrar las que salieron de
-- una foto concreta.
create index if not exists product_media_generadas_idx
  on product_media (product_id, created_at desc) where source = 'generated';
create index if not exists product_media_generated_from_idx
  on product_media (generated_from) where generated_from is not null;

-- Comprobación: nada de lo que ya existía cambió de sitio.
do $$
DECLARE sin_marcar int; rotas int;
BEGIN
  SELECT count(*) INTO sin_marcar FROM product_media WHERE source IS NULL;
  IF sin_marcar > 0 THEN
    RAISE EXCEPTION 'Quedaron % filas sin source', sin_marcar;
  END IF;
  SELECT count(*) INTO rotas FROM product_media
   WHERE source = 'upload' AND (prompt IS NOT NULL OR model IS NOT NULL OR generated_from IS NOT NULL);
  IF rotas > 0 THEN
    RAISE EXCEPTION '% filas subidas a mano quedaron con datos de generación', rotas;
  END IF;
  RAISE NOTICE 'product_media: % filas, todas marcadas como originales.',
    (SELECT count(*) FROM product_media);
END $$;
