-- Lo que el Marketing Studio le pidió al proveedor y qué pasó con cada cosa.
--
-- Hace falta porque la generación es asíncrona: la función manda la petición y
-- contesta de una, y el resultado llega después por webhook. Para entonces hace
-- falta saber a qué producto pertenece esa imagen, con qué prompt se pidió y
-- quién la pidió. Sin esta tabla el aviso del proveedor llega y no se sabe
-- dónde ponerlo.
--
-- También es el libro de cuentas del consumo: cada fila es una generación
-- pedida, y su estado dice si se cobró. Las rechazadas por moderación (nsfw) y
-- las fallidas no las cobra el proveedor, así que tampoco se le cobran al
-- negocio.

create table if not exists marketing_jobs (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references businesses(id)      on delete cascade,
  product_id      uuid not null references products(id)        on delete cascade,
  variant_id      uuid          references product_variants(id) on delete set null,
  -- La foto de la que se partió. Si se borra, el trabajo queda igual: su valor
  -- es el histórico, no el archivo.
  source_media_id uuid          references product_media(id)   on delete set null,
  -- La fila de product_media que creó, cuando terminó bien.
  media_id        uuid          references product_media(id)   on delete set null,

  request_id      text not null unique,
  status          text not null default 'queued',
  model           text not null,
  purpose         text,
  category        text,
  prompt          text not null,
  error           text,

  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- Cuándo caduca el archivo en el proveedor: siete días. Pasada esa fecha la
  -- URL deja de servir, por eso el webhook copia la imagen a Storage.
  expires_at      timestamptz,

  constraint marketing_jobs_status_check
    check (status in ('queued','in_progress','completed','failed','nsfw','canceled'))
);

comment on table marketing_jobs is
  'Generaciones de imagen pedidas por el Marketing Studio y su resultado.';
comment on column marketing_jobs.request_id is
  'Identificador en el proveedor. Único: el webhook puede llegar repetido y se deduplica por aquí.';
comment on column marketing_jobs.status is
  'queued, in_progress, completed, failed, nsfw o canceled. failed y nsfw no los cobra el proveedor.';

create index if not exists marketing_jobs_business_idx on marketing_jobs (business_id, created_at desc);
create index if not exists marketing_jobs_product_idx  on marketing_jobs (product_id, created_at desc);
create index if not exists marketing_jobs_pendientes_idx on marketing_jobs (created_at)
  where status in ('queued','in_progress');

-- ---------------------------------------------------------------------------
-- RLS: cada negocio ve lo suyo. Pedir una generación exige el mismo permiso
-- que subir una foto a mano, porque el resultado es exactamente eso: una foto
-- más del producto.
--
-- No hay política de UPDATE ni de DELETE a propósito: el estado lo mueve el
-- webhook, que entra con la service role y se salta RLS. Un negocio no puede
-- marcar como fallida una generación que sí se cobró.
-- ---------------------------------------------------------------------------
alter table marketing_jobs enable row level security;

drop policy if exists marketing_jobs_select on marketing_jobs;
create policy marketing_jobs_select on marketing_jobs for select
  using (business_id = current_business_id() or is_platform_admin());

drop policy if exists marketing_jobs_insert on marketing_jobs;
create policy marketing_jobs_insert on marketing_jobs for insert
  with check (
    business_id = current_business_id()
    and has_inventory_perm('inv_edit_media')
    and exists (
      select 1 from products p
       where p.id = marketing_jobs.product_id and p.business_id = current_business_id()
    )
  );

create or replace function public.marketing_jobs_touch()
returns trigger language plpgsql as $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $function$;

drop trigger if exists marketing_jobs_touch on marketing_jobs;
create trigger marketing_jobs_touch before update on marketing_jobs
  for each row execute function public.marketing_jobs_touch();
