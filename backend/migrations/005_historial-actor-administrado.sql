-- T013 · Actor ADMINISTRADO en el historial (research D11, FR-028; data-model.md › evento.actor_tipo).
-- Solo se reemplaza la restricción: no se toca ninguna fila, así que la cadena de huellas de los
-- eventos anteriores sigue intacta.

-- Up Migration

ALTER TABLE historial.evento DROP CONSTRAINT evento_actor_tipo_valido;
ALTER TABLE historial.evento ADD CONSTRAINT evento_actor_tipo_valido
  CHECK (actor_tipo IN ('USUARIO', 'SISTEMA', 'ANONIMO', 'ADMINISTRADO'));

-- Down Migration

ALTER TABLE historial.evento DROP CONSTRAINT evento_actor_tipo_valido;
ALTER TABLE historial.evento ADD CONSTRAINT evento_actor_tipo_valido
  CHECK (actor_tipo IN ('USUARIO', 'SISTEMA', 'ANONIMO'));
