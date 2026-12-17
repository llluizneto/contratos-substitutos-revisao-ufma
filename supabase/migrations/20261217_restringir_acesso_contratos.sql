begin;

alter table public.professores_contratos enable row level security;

drop policy if exists "Leitura autenticada" on public.professores_contratos;
drop policy if exists "Equipe autenticada edita contratos" on public.professores_contratos;
drop policy if exists "Acesso pela API do SACOPS" on public.professores_contratos;

create policy "Acesso pela API do SACOPS"
on public.professores_contratos as restrictive
for all to anon, authenticated
using (false)
with check (false);

revoke all on table public.professores_contratos from public, anon, authenticated;
grant select, insert, update, delete on table public.professores_contratos to service_role;

alter function public.touch_updated_at() set search_path = '';

commit;
