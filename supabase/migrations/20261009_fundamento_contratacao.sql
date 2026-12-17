alter table public.professores_contratos
  add column if not exists fundamento_contratacao text,
  add column if not exists docente_efetivo_relacionado text,
  add column if not exists afastamento_inicio date,
  add column if not exists afastamento_fim date;
