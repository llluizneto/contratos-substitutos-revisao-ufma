-- Run this complete file in the Supabase SQL Editor as postgres.
-- Preserves EVERY existing contract, its SIAPE, ID and business data.
begin;

-- Briefly block writers while seeding the registry and installing its trigger.
lock table public.professores_contratos in share row exclusive mode;

create schema if not exists contratos_privado;
revoke all on schema contratos_privado from public, anon, authenticated;

create table if not exists contratos_privado.siapes_registrados (
  matricula_siape bigint primary key,
  quantidade bigint not null check (quantidade > 0)
);
alter table contratos_privado.siapes_registrados enable row level security;
revoke all on contratos_privado.siapes_registrados from public, anon, authenticated;

-- Seed counts from the existing table, including multiple rows per SIAPE.
-- This is also safe to repeat; no contract row is modified.
insert into contratos_privado.siapes_registrados (matricula_siape, quantidade)
select matricula_siape, count(*)
from public.professores_contratos
where matricula_siape is not null
group by matricula_siape
on conflict (matricula_siape) do update set quantidade = excluded.quantidade;

delete from contratos_privado.siapes_registrados s
where not exists (
  select 1 from public.professores_contratos p
  where p.matricula_siape = s.matricula_siape
);

create or replace function contratos_privado.proteger_siape()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reservado bigint;
begin
  if TG_OP = 'UPDATE' then
    -- Editing any old row, including a historical duplicate, remains possible.
    if new.matricula_siape is not distinct from old.matricula_siape then
      return new;
    end if;
  end if;

  if TG_OP in ('INSERT', 'UPDATE') then
    if new.matricula_siape is not null then
      insert into contratos_privado.siapes_registrados (matricula_siape, quantidade)
      values (new.matricula_siape, 1)
      on conflict (matricula_siape) do nothing
      returning matricula_siape into reservado;

      -- The registry PK also arbitrates simultaneous writers under MVCC.
      if reservado is null then
        raise exception using
          errcode = '23505',
          constraint = 'professores_contratos_siape_guard',
          message = 'Esta matrícula SIAPE já existe. Edite o cadastro individual.';
      end if;
    end if;
  end if;

  if TG_OP in ('DELETE', 'UPDATE') then
    if old.matricula_siape is not null then
      -- Release the old key only after its final row has actually been removed.
      -- Recheck quantidade after any concurrent writer releases its row lock.
      update contratos_privado.siapes_registrados
      set quantidade = quantidade - 1
      where matricula_siape = old.matricula_siape and quantidade > 1;
      if not found then
        delete from contratos_privado.siapes_registrados
        where matricula_siape = old.matricula_siape and quantidade = 1;
      end if;
    end if;
  end if;

  if TG_OP = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function contratos_privado.proteger_siape() from public, anon, authenticated;
drop trigger if exists professores_contratos_siape_guard on public.professores_contratos;
-- AFTER handles both INSERT and the UPDATE branch of the existing UUID upsert.
create trigger professores_contratos_siape_guard
after insert or update or delete on public.professores_contratos
for each row execute function contratos_privado.proteger_siape();

-- Only the application's server (service_role) may call this bulk import RPC.
create or replace function public.import_new_contracts(p_rows jsonb)
returns setof public.professores_contratos
language plpgsql
security invoker
set search_path = ''
as $$
declare
  item jsonb;
  dados public.professores_contratos;
  salvo public.professores_contratos;
  restricao text;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'Envie uma lista de professores.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) < 1 or jsonb_array_length(p_rows) > 500 then
    raise exception 'Envie de 1 a 500 professores.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.professores_contratos'::regclass
      and tgname = 'professores_contratos_siape_guard' and tgenabled in ('O', 'A')
  ) then
    raise exception 'Proteção de SIAPE não instalada.' using errcode = '55000';
  end if;

  -- A consistent order reduces lock contention between overlapping batches.
  for item in select value from jsonb_array_elements(p_rows)
              order by (value->>'matricula_siape')::bigint
  loop
    if jsonb_typeof(item) <> 'object' or (item->>'matricula_siape') is null then
      raise exception 'SIAPE obrigatório.' using errcode = '22023';
    end if;
    dados := jsonb_populate_record(null::public.professores_contratos, item);
    if dados.matricula_siape <= 0 then
      raise exception 'SIAPE inválido.' using errcode = '22023';
    end if;
    -- Never updates, merges or deletes an existing contract.
    if exists (select 1 from public.professores_contratos p
               where p.matricula_siape = dados.matricula_siape) then
      continue;
    end if;
    begin
      insert into public.professores_contratos (
        powerapps_id, matricula_siape, processo, nome_servidor, cargo,
        data_ingresso_cargo, nome_uorg, jornada_trabalho, situacao_funcional,
        seis_meses, sit_seis_meses, doze_meses, sit_doze_meses,
        dezoito_meses, sit_dezoito_meses, sit_vinte_quatro_meses,
        vencimento, prazos, notificar_prazo, notificar_extincao,
        observacao, email_unidade, email_pessoal, gerador_vaga,
        fundamento_contratacao, docente_efetivo_relacionado,
        afastamento_inicio, afastamento_fim, nacionalidade_visitante, criado_por
      ) values (
        coalesce(dados.powerapps_id, pg_catalog.gen_random_uuid()), dados.matricula_siape,
        dados.processo, dados.nome_servidor, dados.cargo,
        dados.data_ingresso_cargo, dados.nome_uorg, dados.jornada_trabalho, dados.situacao_funcional,
        dados.seis_meses, dados.sit_seis_meses, dados.doze_meses, dados.sit_doze_meses,
        dados.dezoito_meses, dados.sit_dezoito_meses, dados.sit_vinte_quatro_meses,
        dados.vencimento, dados.prazos, dados.notificar_prazo, dados.notificar_extincao,
        dados.observacao, dados.email_unidade, dados.email_pessoal, dados.gerador_vaga,
        dados.fundamento_contratacao, dados.docente_efetivo_relacionado,
        dados.afastamento_inicio, dados.afastamento_fim, dados.nacionalidade_visitante, dados.criado_por
      ) returning * into salvo;
      return next salvo;
    exception when unique_violation then
      get stacked diagnostics restricao = constraint_name;
      if restricao not in ('professores_contratos_siape_guard', 'professores_contratos_siape_unique') then
        raise;
      end if;
      -- A concurrent import already owns the SIAPE. This row's INSERT is rolled back.
    end;
  end loop;
  return;
end;
$$;

revoke all on function public.import_new_contracts(jsonb) from public, anon, authenticated;
grant execute on function public.import_new_contracts(jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
