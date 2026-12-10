-- Historial de inventario: guardar el stock antes y después de cada movimiento.
--
-- Hasta ahora un movimiento solo decía "salida 1" o "ajuste 5", sin contra qué.
-- En los ajustes era francamente confuso, porque la cantidad del ajuste no es una
-- diferencia sino el stock que queda (apply_inventory_movement hace
-- "SET stock = NEW.quantity"): "ajuste 5" podía ser subir de 2 a 5 o bajar de 40 a 5.
--
-- El trigger ya calculaba el stock resultante para validarlo; solo faltaba
-- guardarlo. Se guardan los dos extremos y no una diferencia porque el ajuste no
-- tiene diferencia, y porque así la fila se lee sola sin recalcular nada.

alter table inventory_movements
  add column if not exists stock_before numeric,
  add column if not exists stock_after  numeric;

comment on column inventory_movements.stock_before is
  'Stock de la variante en esa sucursal justo antes de este movimiento.';
comment on column inventory_movements.stock_after is
  'Stock que quedó después. En los ajustes es igual a quantity.';

-- ---------------------------------------------------------------------------
-- El trigger, igual que estaba pero anotando los dos extremos.
-- ---------------------------------------------------------------------------
create or replace function public.apply_inventory_movement()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
DECLARE
  new_stock numeric;
  old_stock numeric;
BEGIN
  INSERT INTO variant_stock (business_id, variant_id, branch_id, stock)
    VALUES (NEW.business_id, NEW.variant_id, NEW.branch_id, 0)
    ON CONFLICT (variant_id, branch_id) DO NOTHING;

  -- Con FOR UPDATE: entre leer el stock previo y escribirlo no se puede colar
  -- otra venta de la misma variante en la misma sucursal.
  SELECT stock INTO old_stock FROM variant_stock
   WHERE variant_id = NEW.variant_id AND branch_id = NEW.branch_id FOR UPDATE;

  IF NEW.type = 'in' THEN
    UPDATE variant_stock SET stock = stock + NEW.quantity
      WHERE variant_id = NEW.variant_id AND branch_id = NEW.branch_id RETURNING stock INTO new_stock;
  ELSIF NEW.type = 'out' THEN
    UPDATE variant_stock SET stock = stock - NEW.quantity
      WHERE variant_id = NEW.variant_id AND branch_id = NEW.branch_id RETURNING stock INTO new_stock;
  ELSE
    UPDATE variant_stock SET stock = NEW.quantity
      WHERE variant_id = NEW.variant_id AND branch_id = NEW.branch_id RETURNING stock INTO new_stock;
  END IF;
  IF new_stock IS NULL THEN RAISE EXCEPTION 'Variant not found'; END IF;
  -- Sobreventa (negativo) solo si el movimiento viene de un pedido.
  IF new_stock < 0 AND NEW.order_id IS NULL THEN RAISE EXCEPTION 'Insufficient stock'; END IF;

  UPDATE inventory_movements
     SET stock_before = old_stock, stock_after = new_stock
   WHERE id = NEW.id;

  -- Totales consolidados (lo que lee la UI actual).
  UPDATE product_variants SET stock = COALESCE(
    (SELECT sum(stock) FROM variant_stock WHERE variant_id = NEW.variant_id), 0)
   WHERE id = NEW.variant_id;
  UPDATE products SET stock = COALESCE(
    (SELECT sum(vs.stock) FROM variant_stock vs
       JOIN product_variants pv ON pv.id = vs.variant_id
      WHERE pv.product_id = NEW.product_id), 0)
   WHERE id = NEW.product_id;
  RETURN NEW;
END $function$;

-- ---------------------------------------------------------------------------
-- Relleno de lo ya registrado.
--
-- No se puede dar por hecho que cada variante arrancó en 0: hay negocios de los
-- primeros meses cuyo stock inicial se cargó directo en variant_stock, sin un
-- movimiento de entrada que lo respalde. Reproducir desde 0 ahí daría un
-- histórico falso, que es peor que no tenerlo.
--
-- Así que, para cada variante y sucursal, solo se escribe lo que se puede
-- reconstruir con certeza, comprobándolo contra el stock de hoy:
--   1. Si reproducir desde 0 termina en el stock actual, la cadena entera es
--      buena y se rellena completa.
--   2. Si no, se intenta desde el último ajuste: un ajuste fija el stock en
--      absoluto, así que a partir de ahí la cadena vuelve a ser fiable aunque el
--      principio no lo sea. De ese ajuste se rellena stock_after (su cantidad) y
--      se deja stock_before en nulo, que es lo honesto: no sabemos qué había.
--   3. Si tampoco cuadra, se deja toda esa variante en nulo.
-- La interfaz muestra "—" donde no hay dato; de aquí en adelante el trigger los
-- anota siempre.
-- ---------------------------------------------------------------------------
do $$
DECLARE
  par record;
  m record;
  antes numeric;
  despues numeric;
  corrido numeric;
  arranque timestamptz;
  cuadra boolean;
  completos int := 0; parciales int := 0; sin_datos int := 0; filas int := 0;
BEGIN
  FOR par IN
    SELECT DISTINCT im.variant_id, im.branch_id, vs.stock AS stock_real
      FROM inventory_movements im
      JOIN variant_stock vs
        ON vs.variant_id = im.variant_id AND vs.branch_id IS NOT DISTINCT FROM im.branch_id
  LOOP
    -- 1) ¿cuadra reproduciéndolo entero desde 0?
    corrido := 0;
    FOR m IN SELECT type, quantity FROM inventory_movements
              WHERE variant_id = par.variant_id AND branch_id IS NOT DISTINCT FROM par.branch_id
              ORDER BY created_at, id
    LOOP
      corrido := CASE m.type WHEN 'in' THEN corrido + m.quantity
                             WHEN 'out' THEN corrido - m.quantity
                             ELSE m.quantity END;
    END LOOP;
    cuadra := (corrido = par.stock_real);
    arranque := NULL;

    -- 2) si no, desde el último ajuste
    IF NOT cuadra THEN
      SELECT max(created_at) INTO arranque FROM inventory_movements
       WHERE variant_id = par.variant_id AND branch_id IS NOT DISTINCT FROM par.branch_id
         AND type = 'adjustment';
      IF arranque IS NOT NULL THEN
        corrido := NULL;
        FOR m IN SELECT type, quantity FROM inventory_movements
                  WHERE variant_id = par.variant_id AND branch_id IS NOT DISTINCT FROM par.branch_id
                    AND created_at >= arranque
                  ORDER BY created_at, id
        LOOP
          corrido := CASE WHEN corrido IS NULL THEN m.quantity
                          WHEN m.type = 'in' THEN corrido + m.quantity
                          WHEN m.type = 'out' THEN corrido - m.quantity
                          ELSE m.quantity END;
        END LOOP;
        cuadra := (corrido = par.stock_real);
      END IF;
    END IF;

    IF NOT cuadra THEN
      sin_datos := sin_datos + 1;
      CONTINUE;
    END IF;
    IF arranque IS NULL THEN completos := completos + 1; ELSE parciales := parciales + 1; END IF;

    -- 3) escribir la parte fiable
    antes := CASE WHEN arranque IS NULL THEN 0 ELSE NULL END;
    FOR m IN SELECT id, type, quantity FROM inventory_movements
              WHERE variant_id = par.variant_id AND branch_id IS NOT DISTINCT FROM par.branch_id
                AND (arranque IS NULL OR created_at >= arranque)
              ORDER BY created_at, id
    LOOP
      despues := CASE WHEN antes IS NULL THEN m.quantity
                      WHEN m.type = 'in' THEN antes + m.quantity
                      WHEN m.type = 'out' THEN antes - m.quantity
                      ELSE m.quantity END;
      UPDATE inventory_movements SET stock_before = antes, stock_after = despues WHERE id = m.id;
      antes := despues;
      filas := filas + 1;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'Relleno del historial: % variantes/sucursal completas, % desde su último ajuste, % sin reconstruir. % movimientos con stock.',
    completos, parciales, sin_datos, filas;
END $$;

-- Comprobación: donde se rellenó, el stock del último movimiento tiene que ser
-- el stock de hoy. Si no, el relleno mentiría y es mejor no aplicar nada.
do $$
DECLARE descuadres int;
BEGIN
  SELECT count(*) INTO descuadres
  FROM variant_stock vs
  JOIN LATERAL (
    SELECT im.stock_after FROM inventory_movements im
     WHERE im.variant_id = vs.variant_id AND im.branch_id IS NOT DISTINCT FROM vs.branch_id
       AND im.stock_after IS NOT NULL
     ORDER BY im.created_at DESC, im.id DESC LIMIT 1
  ) ult ON true
  WHERE ult.stock_after <> vs.stock;

  IF descuadres > 0 THEN
    RAISE EXCEPTION 'El relleno no cuadra con variant_stock en % combinaciones variante/sucursal', descuadres;
  END IF;
END $$;

-- El historial de un producto se consulta por producto y fecha.
create index if not exists inventory_movements_product_fecha_idx
  on inventory_movements (product_id, created_at desc);
