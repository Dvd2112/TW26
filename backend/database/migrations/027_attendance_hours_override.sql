-- TW26 — migração: carga horária concedida manualmente pela organização
--
-- activity_attendance.hours_override: quando preenchida, substitui a duração
-- calculada (end_at - start_at) da atividade no certificado daquela pessoa.
-- NULL = usa o horário da atividade.
--
-- Idempotente.

BEGIN;

ALTER TABLE activity_attendance
    ADD COLUMN IF NOT EXISTS hours_override NUMERIC(4, 1)
        CHECK (hours_override IS NULL OR (hours_override >= 0 AND hours_override <= 99));

COMMIT;
