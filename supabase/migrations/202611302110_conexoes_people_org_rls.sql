-- RLS em people / person_roles / organizations (tabelas com RLS sem policy = REST vazio).
-- Idempotente.

begin;

alter table public.people enable row level security;
alter table public.person_roles enable row level security;
alter table public.organizations enable row level security;

drop policy if exists people_org_all on public.people;
create policy people_org_all on public.people
  for all
  using (has_org_access(organization_id))
  with check (has_org_access(organization_id));

drop policy if exists person_roles_org on public.person_roles;
create policy person_roles_org on public.person_roles
  for all
  using (
    exists (
      select 1 from public.people p
      where p.id = person_roles.person_id
        and has_org_access(p.organization_id)
    )
  )
  with check (
    exists (
      select 1 from public.people p
      where p.id = person_roles.person_id
        and has_org_access(p.organization_id)
    )
  );

drop policy if exists organizations_member_all on public.organizations;
create policy organizations_member_all on public.organizations
  for all
  using (
    has_org_access(id)
    or exists (
      select 1 from public.user_organizations uo
      where uo.organization_id = organizations.id
        and uo.user_id = auth.uid()
    )
  )
  with check (has_org_access(id));

-- developments / lots also often read by EntityPicker
alter table public.developments enable row level security;
drop policy if exists developments_org_all on public.developments;
create policy developments_org_all on public.developments
  for all
  using (has_org_access(organization_id))
  with check (has_org_access(organization_id));

alter table public.lots enable row level security;
drop policy if exists lots_org_all on public.lots;
create policy lots_org_all on public.lots
  for all
  using (has_org_access(organization_id))
  with check (has_org_access(organization_id));

commit;
