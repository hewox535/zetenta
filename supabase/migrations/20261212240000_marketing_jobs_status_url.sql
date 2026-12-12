-- La dirección de consulta del trabajo, tal como la devuelve el proveedor.
--
-- Su documentación pide no construir esa URL a mano sino guardar la que viene
-- en la respuesta, porque pueden cambiarla. Hace falta porque el webhook no se
-- cree lo que le llega: antes de guardar nada va y le pregunta al proveedor
-- cuál es el estado de verdad. Así un aviso falsificado no puede meterle una
-- imagen ajena a un producto, ni siquiera mientras el secreto de firma no esté
-- configurado.
alter table marketing_jobs
  add column if not exists status_url text,
  -- El último aviso procesado. El proveedor reintenta durante dos horas y
  -- avisa que pueden llegar repetidos.
  add column if not exists webhook_id text;

comment on column marketing_jobs.status_url is
  'URL de consulta que devolvió el proveedor. No se arma a mano: él puede cambiarla.';
comment on column marketing_jobs.webhook_id is
  'Cabecera webhook-id del último aviso procesado, para no repetir trabajo.';
