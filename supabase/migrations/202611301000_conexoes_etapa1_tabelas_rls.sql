-- Conexões Etapa 1 — tabelas §3 + FKs + campos padrão + RLS
-- Spec: docs/prompt-conexoes-meu-lote-facil.md §3, §9 etapa 1
-- Idempotente: seguro reaplicar. Não apaga dados.
-- organization_id = empresa_id (padrão já usado no app; aliases PT expõem empresa_id).

create extension if not exists "pgcrypto";

-- ===========================================================================
-- 0. Helpers — só recria se current_organization_ids já existir (Bloco A)
-- ===========================================================================
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'current_organization_ids'
  ) then
    execute $fn$
      create or replace function public.has_org_access(p_org uuid)
      returns boolean
      language sql
      stable
      security definer
      set search_path = public
      as $body$
        select exists (
          select 1 from public.current_organization_ids() o where o = p_org
        );
      $body$
    $fn$;
  end if;
end $$;

-- ===========================================================================
-- 1. Tabelas PT que hoje 404 no console (garantir existência)
-- ===========================================================================

create table if not exists public.obras (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  codigo text not null,
  nome text not null check (char_length(nome) <= 200),
  tipo text not null default 'loteamento',
  status text not null default 'em_orcamento',
  cliente_nome text,
  cliente_id uuid references public.people (id),
  development_id uuid references public.developments (id),
  area_total numeric(14,2),
  unidade text default 'm²',
  art text,
  cei_cno text,
  responsavel_tecnico text,
  responsavel_obra text,
  endereco jsonb default '{}'::jsonb,
  faturamento jsonb default '{}'::jsonb,
  exibir_lancamentos boolean not null default true,
  exibir_faturamentos boolean not null default true,
  exibir_compras boolean not null default true,
  fisico_pct numeric(5,2) default 0,
  orcado numeric(14,2) default 0,
  realizado numeric(14,2) default 0,
  bdi_pct numeric(8,4) default 0.25,
  visivel_para text[] not null default '{}',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz,
  unique (organization_id, codigo)
);

create table if not exists public.obra_visibilidade (
  obra_id uuid not null references public.obras (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  primary key (obra_id, user_id)
);

create table if not exists public.insumos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  codigo text not null,
  descricao text not null,
  grupo text not null default 'material',
  unidade text not null,
  tipo text,
  base text not null default 'SINAPI',
  custo_unitario numeric(14,4) default 0,
  favorito boolean not null default false,
  ativo boolean not null default true,
  observacoes text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, codigo)
);

create table if not exists public.composicoes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  codigo text not null,
  descricao text not null,
  unidade text not null,
  tipo text,
  base text not null default 'SINAPI',
  descricao_detalhada text,
  favorito boolean not null default false,
  ativo boolean not null default true,
  bdi_pct numeric(8,4) default 0.25,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, codigo)
);

create table if not exists public.composicao_itens (
  id uuid primary key default gen_random_uuid(),
  composicao_id uuid not null references public.composicoes (id) on delete cascade,
  insumo_id uuid not null references public.insumos (id),
  coeficiente numeric(14,6) not null default 1,
  ordem int default 0
);

create table if not exists public.quotations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  numero text not null,
  descricao text,
  request_id uuid,
  obra_id uuid references public.obras (id),
  centro_tipo text not null default 'obra',
  centro_label text not null default '',
  status text not null default 'em_aberto',
  prioridade boolean not null default false,
  necessidade date,
  solicitante text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  unique (organization_id, numero)
);

create table if not exists public.compras_config (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  cotacao_numero_inicial int not null default 1,
  oc_numero_inicial int not null default 1,
  permitir_oc_sem_cotacao boolean not null default false,
  fornecedor_documento_obrigatorio boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.planos_conta (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  nome text not null,
  fluxo text not null default 'despesas',
  grupo_resultados text not null default 'outros',
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  unique (organization_id, nome)
);

create table if not exists public.categorias_financeiras (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  nome text not null,
  plano_id uuid references public.planos_conta (id),
  classificacao_obra text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  unique (organization_id, nome)
);

create table if not exists public.naturezas_receita (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  nome text not null,
  ativo boolean not null default true,
  linha_resultados text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  unique (organization_id, nome)
);

create table if not exists public.contas_bancarias (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  nome text not null,
  banco text,
  agencia text,
  conta text,
  carteira text,
  convenio text,
  tipo text not null default 'corrente',
  proprietario text not null default 'empresa',
  data_inicial date not null default current_date,
  valor_inicial numeric(14,2) not null default 0,
  saldo numeric(14,2) not null default 0,
  ativa boolean not null default true,
  bloqueio_ate date,
  boleto boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  descricao text not null,
  favorecido text not null,
  categoria_id uuid references public.categorias_financeiras (id),
  competencia date not null default current_date,
  vencimento date not null default current_date,
  pagador text,
  conta_id uuid references public.contas_bancarias (id),
  valor numeric(14,2) not null,
  numero_doc text,
  forma text,
  condicao text,
  order_id uuid,
  observacoes text,
  status text not null default 'aberto',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.lancamento_centros (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references public.lancamentos (id) on delete cascade,
  centro_tipo text not null default 'empresa',
  obra_id uuid references public.obras (id),
  label text not null default '',
  valor numeric(14,2),
  pct numeric(8,4)
);

create table if not exists public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  lancamento_id uuid references public.lancamentos (id),
  parcela text,
  vencimento date not null default current_date,
  valor numeric(14,2) not null,
  valor_pago numeric(14,2) not null default 0,
  status text not null default 'em_aberto',
  favorecido text,
  descricao text,
  categoria_id uuid,
  conta_id uuid references public.contas_bancarias (id),
  centro_label text,
  forma text,
  condicao text,
  numero_doc text,
  pago_em date,
  conciliado boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.faturamentos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  descricao text not null,
  cliente text not null,
  natureza_id uuid references public.naturezas_receita (id),
  competencia date not null default current_date,
  vencimento date not null default current_date,
  centro_tipo text not null default 'empresa',
  obra_id uuid references public.obras (id),
  centro_label text not null default '',
  conta_id uuid references public.contas_bancarias (id),
  valor_bruto numeric(14,2) not null,
  impostos_retidos numeric(14,2) not null default 0,
  valor_liquido numeric(14,2) not null,
  forma text,
  vendedor text,
  status text not null default 'aberto',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.recebimentos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  faturamento_id uuid references public.faturamentos (id),
  origem text not null default 'faturamento',
  contrato_ref text,
  parcela text,
  vencimento date not null default current_date,
  valor numeric(14,2) not null,
  valor_recebido numeric(14,2) not null default 0,
  status text not null default 'em_aberto',
  cliente text,
  descricao text,
  natureza_id uuid,
  conta_id uuid references public.contas_bancarias (id),
  centro_label text,
  forma text,
  recebido_em date,
  conciliado boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.transferencias (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  data date not null default current_date,
  descricao text,
  de_conta_id uuid not null references public.contas_bancarias (id),
  para_conta_id uuid not null references public.contas_bancarias (id),
  valor numeric(14,2) not null,
  pago boolean not null default false,
  status text not null default 'ativo',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.pre_lancamentos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  descricao text not null,
  valor numeric(14,2) not null,
  centro_tipo text not null default 'empresa',
  obra_id uuid,
  centro_label text not null default '',
  solicitante text,
  status text not null default 'pendente',
  motivo_recusa text,
  lancamento_id uuid references public.lancamentos (id),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

-- budgets (já existe na fase 5–7; completar colunas e nullable)
create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  development_id uuid references public.developments (id),
  obra_id uuid references public.obras (id),
  codigo text not null,
  status text not null default 'rascunho',
  orcado numeric(14,2) default 0,
  realizado numeric(14,2) default 0,
  fisico_pct numeric(5,2) default 0,
  proposta_status text default 'em_elaboracao',
  bdi_pct numeric(8,4) default 0.25,
  bdi_modo text default 'fixo',
  preco numeric(14,2) default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  deleted_at timestamptz
);

-- ===========================================================================
-- 2. Completar colunas padrão / campos de negócio faltantes
-- ===========================================================================

alter table public.obras
  add column if not exists visivel_para text[] not null default '{}',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists updated_by uuid;

alter table public.insumos
  add column if not exists created_by uuid,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists ativo boolean not null default true;

alter table public.composicoes
  add column if not exists created_by uuid,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists ativo boolean not null default true;

alter table public.planos_conta
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists ativo boolean not null default true;

alter table public.categorias_financeiras
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists ativo boolean not null default true;

alter table public.naturezas_receita
  add column if not exists linha_resultados text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists ativo boolean not null default true;

alter table public.contas_bancarias
  add column if not exists agencia text,
  add column if not exists conta text,
  add column if not exists carteira text,
  add column if not exists convenio text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists ativa boolean not null default true;

alter table public.lancamentos
  add column if not exists status text not null default 'aberto',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now();

alter table public.pagamentos
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now();

alter table public.faturamentos
  add column if not exists status text not null default 'aberto',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now();

alter table public.recebimentos
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now();

-- origem com default evita 400 no dual-write sem o campo
do $$
begin
  alter table public.recebimentos alter column origem set default 'faturamento';
exception when others then null;
end $$;

alter table public.transferencias
  add column if not exists status text not null default 'ativo',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now();

alter table public.pre_lancamentos
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now();

alter table public.compras_config
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

alter table public.budgets
  add column if not exists obra_id uuid references public.obras (id),
  add column if not exists proposta_status text default 'em_elaboracao',
  add column if not exists bdi_pct numeric(8,4) default 0.25,
  add column if not exists bdi_modo text default 'fixo',
  add column if not exists preco numeric(14,2) default 0,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists created_by uuid,
  add column if not exists updated_at timestamptz not null default now();

-- budgets.development_id opcional (corrige 400 do dual-write sem empreendimento)
do $$
begin
  alter table public.budgets alter column development_id drop not null;
exception when others then null;
end $$;

-- ===========================================================================
-- 3. Tabelas §3 ainda inexistentes (físicas novas)
-- ===========================================================================

create table if not exists public.nucleos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  nome text not null,
  bairro text,
  cidade text not null,
  uf text not null default 'SP',
  slug text,
  modalidade text,
  tipo text,
  status text not null default 'ativo',
  ativo boolean not null default true,
  lotes int,
  area text,
  observacoes text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists nucleos_org_cidade_idx
  on public.nucleos (organization_id, cidade)
  where deleted_at is null;

create table if not exists public.indices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  codigo text not null,
  nome text not null,
  fonte text,
  ativo boolean not null default true,
  status text not null default 'ativo',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  unique (organization_id, codigo)
);

create table if not exists public.veiculos_comunicacao (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  nome text not null,
  tipo text,
  ativo boolean not null default true,
  status text not null default 'ativo',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  unique (organization_id, nome)
);

create table if not exists public.comissoes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  contract_id uuid references public.contracts (id),
  corretor_person_id uuid references public.people (id),
  corretor_nome text,
  venda_ref text,
  valor_previsto numeric(14,2) not null default 0,
  valor_liberado numeric(14,2) not null default 0,
  valor_pago numeric(14,2) not null default 0,
  status text not null default 'prevista',
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create index if not exists comissoes_org_idx on public.comissoes (organization_id);
create index if not exists comissoes_contract_idx on public.comissoes (contract_id);

create table if not exists public.medicoes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  obra_id uuid references public.obras (id),
  budget_id uuid references public.budgets (id),
  fornecedor_person_id uuid references public.people (id),
  fornecedor_nome text,
  numero int,
  competencia date,
  valor numeric(14,2) not null default 0,
  fisico_pct numeric(5,2) default 0,
  status text not null default 'rascunho',
  tipo text not null default 'obra'
    check (tipo in ('obra', 'contrato')),
  observacoes text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid
);

create index if not exists medicoes_obra_idx on public.medicoes (obra_id);
create index if not exists medicoes_org_idx on public.medicoes (organization_id);


create table if not exists public.cartorios (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  nome text not null,
  cidade text not null default '',
  uf text not null default 'SP',
  contato text,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.rdos (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  obra_id uuid not null references public.obras (id) on delete cascade,
  numero int not null default 1,
  data date not null default current_date,
  responsavel text not null default '',
  status text not null default 'rascunho',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.escrituras (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  contract_id uuid not null,
  cartorio_id uuid references public.cartorios (id),
  protocolo text not null default '',
  status text not null default 'em_andamento',
  data date,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.demandas (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  titulo text,
  status text not null default 'aberta',
  cliente_id uuid,
  corretor_id uuid,
  development_id uuid,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  emissao date not null default current_date,
  serie text,
  numero text,
  situacao text,
  emissor text,
  cnpj text,
  valor numeric(14,2) not null default 0,
  lancada boolean not null default false,
  lancamento_id uuid,
  meu_cnpj text,
  created_at timestamptz not null default now()
);

-- Ligar empreendimento a núcleo / conta padrão (FKs opcionais, sem apagar dados)
do $$
begin
  alter table public.developments
    add column if not exists nucleo_id uuid references public.nucleos (id);
  alter table public.developments
    add column if not exists cartorio_id uuid references public.cartorios (id);
  alter table public.developments
    add column if not exists conta_bancaria_id uuid references public.contas_bancarias (id);
exception when others then
  raise notice 'developments FK cols: %', SQLERRM;
end $$;



-- purchase_requests / purchase_orders (fase 5–7) — stub se ausentes
create table if not exists public.purchase_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  numero text not null,
  descricao text,
  development_id uuid references public.developments (id),
  solicitante text,
  necessidade date,
  urgente boolean not null default false,
  status text not null default 'rascunho',
  valor_estimado numeric(14,2) default 0,
  obra_id uuid,
  centro_tipo text default 'obra',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  unique (organization_id, numero)
);

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  numero text not null,
  request_id uuid,
  fornecedor text not null default '',
  development_id uuid,
  obra_id uuid,
  valor numeric(14,2) not null default 0,
  status text not null default 'aguardando',
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  unique (organization_id, numero)
);

-- Filhos de compras (caso Bloco E ainda não aplicado)
create table if not exists public.purchase_request_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.purchase_requests (id) on delete cascade,
  descricao text not null,
  unidade text not null default 'un',
  quantidade numeric(14,4) not null default 1,
  quantidade_cotada numeric(14,4) default 0,
  quantidade_comprada numeric(14,4) default 0,
  quantidade_recebida numeric(14,4) default 0,
  budget_node_id uuid,
  insumo_id uuid,
  status text default 'solicitado',
  previsao_entrega date,
  ordem int default 0
);

create table if not exists public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  request_item_id uuid,
  descricao text not null,
  unidade text not null default 'un',
  quantidade numeric(14,4) not null default 0,
  valor_orcamento numeric(14,2) default 0,
  ordem int default 0
);

create table if not exists public.quotation_suppliers (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  fornecedor text not null,
  contato text,
  email text,
  telefone text,
  qualificacao int default 0,
  public_token text unique,
  respondido boolean not null default false
);

create table if not exists public.quotation_prices (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  item_id uuid not null references public.quotation_items (id) on delete cascade,
  supplier_id uuid not null references public.quotation_suppliers (id) on delete cascade,
  preco_unitario numeric(14,4),
  quantidade_cotada numeric(14,4),
  prazo_dias int,
  vencedor boolean not null default false
);

create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.purchase_orders (id) on delete cascade,
  quotation_item_id uuid,
  descricao text not null,
  unidade text not null default 'un',
  quantidade numeric(14,4) not null,
  valor_unitario numeric(14,4) not null default 0,
  valor numeric(14,2) not null default 0,
  budget_node_id uuid,
  ordem int default 0
);

create table if not exists public.budget_nodes (
  id uuid primary key default gen_random_uuid(),
  budget_id uuid not null references public.budgets (id) on delete cascade,
  parent_id uuid references public.budget_nodes (id),
  codigo text not null default '',
  descricao text not null default '',
  unidade text,
  quantidade numeric(14,4) default 0,
  custo_unit numeric(14,4) default 0,
  orcado numeric(14,2) default 0,
  realizado numeric(14,2) default 0,
  ordem int default 0,
  kind text default 'item'
);

-- payment_plans / index_quotes / development_plants (se Bloco H/C ausente)
create table if not exists public.payment_plans (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  development_id uuid,
  nome text not null,
  entradas int not null default 1,
  prestacoes int not null default 0,
  moeda_ref text not null default 'BRL',
  moeda_residuo text not null default 'BRL',
  data_base date,
  series text,
  ativo boolean not null default true
);

create table if not exists public.index_quotes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  indice text not null,
  competencia text not null,
  fator numeric(12,6) not null,
  unique (organization_id, indice, competencia)
);

create table if not exists public.development_plants (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  development_id uuid not null references public.developments (id) on delete cascade,
  versao int not null default 1,
  folha int not null default 1,
  arquivo_url text not null default '',
  preview_url text,
  autor text,
  created_at timestamptz not null default now(),
  created_by uuid
);

-- ===========================================================================
-- 4. Aliases PT → tabelas EN (views; não duplicam dados)
-- ===========================================================================

alter table public.budget_nodes
  add column if not exists kind text default 'item';

do $$
declare
  pairs text[][] := array[
    array['usuarios', 'users'],
    array['perfis', 'profiles'],
    array['pessoas', 'people'],
    array['empreendimentos', 'developments'],
    array['quadras', 'blocks'],
    array['lotes', 'lots'],
    array['plantas_dxf', 'development_plants'],
    array['planos_pagamento', 'payment_plans'],
    array['indice_cotacoes', 'index_quotes'],
    array['propostas', 'proposals'],
    array['contratos', 'contracts'],
    array['parcelas', 'installments'],
    array['boletos', 'bank_slips'],
    array['remessas', 'remittance_files'],
    array['retornos', 'return_files'],
    array['reajustes', 'adjustment_runs'],
    array['operacoes_contrato', 'contract_operations'],
    array['processos_reurb', 'regularization_cases'],
    array['cobrancas', 'collection_cases'],
    array['acordos', 'agreements'],
    array['processos_judiciais', 'lawsuits'],
    array['orcamentos', 'budgets'],
    array['solicitacoes_compra', 'purchase_requests'],
    array['cotacoes', 'quotations'],
    array['ordens_compra', 'purchase_orders'],
    array['tarefas', 'tasks'],
    array['arquivos', 'files'],
    array['notificacoes', 'notifications'],
    array['auditoria', 'audit_log']
  ];
  p text[];
  src text;
  dst text;
begin
  foreach p slice 1 in array pairs
  loop
    dst := p[1];
    src := p[2];
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = src and table_type = 'BASE TABLE'
    ) and not exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = dst and table_type = 'BASE TABLE'
    ) then
      execute format('drop view if exists public.%I cascade', dst);
      execute format(
        'create view public.%I as select *, organization_id as empresa_id from public.%I',
        dst, src
      );
    end if;
  end loop;

  -- empresas: organizations usa id como empresa_id (sem organization_id)
  if exists (
    select 1 from information_schema.tables
    where table_schema='public' and table_name='organizations' and table_type='BASE TABLE'
  ) and not exists (
    select 1 from information_schema.tables
    where table_schema='public' and table_name='empresas' and table_type='BASE TABLE'
  ) then
    drop view if exists public.empresas cascade;
    create view public.empresas as
      select *, id as empresa_id from public.organizations;
  end if;

  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='person_roles') then
    drop view if exists public.pessoa_papeis cascade;
    create view public.pessoa_papeis as
      select person_id as pessoa_id, person_id, papel from public.person_roles;
  end if;

  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='contract_buyers') then
    drop view if exists public.contrato_promitentes cascade;
    create view public.contrato_promitentes as
      select *, contract_id as contrato_id, person_id as pessoa_id from public.contract_buyers;
  end if;

  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='purchase_request_items') then
    drop view if exists public.solicitacao_itens cascade;
    create view public.solicitacao_itens as
      select *, request_id as solicitacao_id from public.purchase_request_items;
  end if;

  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='quotation_suppliers') then
    drop view if exists public.cotacao_fornecedores cascade;
    create view public.cotacao_fornecedores as
      select *, quotation_id as cotacao_id from public.quotation_suppliers;
  end if;

  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='quotation_prices') then
    drop view if exists public.cotacao_precos cascade;
    create view public.cotacao_precos as
      select *, quotation_id as cotacao_id, supplier_id as fornecedor_id from public.quotation_prices;
  end if;

  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='purchase_order_items') then
    drop view if exists public.ordem_itens cascade;
    create view public.ordem_itens as
      select *, order_id as ordem_id from public.purchase_order_items;
  end if;

  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='lancamento_centros') then
    drop view if exists public.lancamento_rateios cascade;
    create view public.lancamento_rateios as
      select * from public.lancamento_centros;
  end if;

  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='budget_nodes') then
    drop view if exists public.orcamento_etapas cascade;
    drop view if exists public.orcamento_itens cascade;
    create view public.orcamento_etapas as
      select * from public.budget_nodes where coalesce(kind, 'item') in ('etapa', 'subetapa');
    create view public.orcamento_itens as
      select * from public.budget_nodes where coalesce(kind, 'item') = 'item';
  end if;
end $$;

-- ===========================================================================
-- 5. RLS por organization_id / perfil (has_org_access)
-- ===========================================================================

do $$
declare
  t text;
begin
  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'has_org_access'
  ) then
    raise notice 'has_org_access ausente — pulando políticas RLS (aplique Bloco A antes)';
    return;
  end if;
  foreach t in array array[
    'obras',
    'insumos',
    'composicoes',
    'quotations',
    'compras_config',
    'planos_conta',
    'categorias_financeiras',
    'naturezas_receita',
    'contas_bancarias',
    'lancamentos',
    'pagamentos',
    'faturamentos',
    'recebimentos',
    'transferencias',
    'pre_lancamentos',
    'budgets',
    'nucleos',
    'indices',
    'veiculos_comunicacao',
    'comissoes',
    'medicoes',
    'rdos',
    'cartorios',
    'escrituras',
    'demandas',
    'payment_plans',
    'index_quotes',
    'notas_fiscais'
  ]
  loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = t and table_type = 'BASE TABLE'
    ) then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists %I_org_all on public.%I', t, t);
      execute format(
        'create policy %I_org_all on public.%I for all using (public.has_org_access(organization_id)) with check (public.has_org_access(organization_id))',
        t, t
      );
    end if;
  end loop;
end $$;

-- Filhos sem organization_id (só se tabela + helper existirem)
do $$
begin
  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'has_org_access'
  ) then
    return;
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'composicao_itens'
  ) then
    alter table public.composicao_itens enable row level security;
    drop policy if exists composicao_itens_org on public.composicao_itens;
    create policy composicao_itens_org on public.composicao_itens
      for all using (
        exists (
          select 1 from public.composicoes c
          where c.id = composicao_id and public.has_org_access(c.organization_id)
        )
      )
      with check (
        exists (
          select 1 from public.composicoes c
          where c.id = composicao_id and public.has_org_access(c.organization_id)
        )
      );
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'lancamento_centros'
  ) then
    alter table public.lancamento_centros enable row level security;
    drop policy if exists lancamento_centros_org on public.lancamento_centros;
    create policy lancamento_centros_org on public.lancamento_centros
      for all using (
        exists (
          select 1 from public.lancamentos l
          where l.id = lancamento_id and public.has_org_access(l.organization_id)
        )
      )
      with check (
        exists (
          select 1 from public.lancamentos l
          where l.id = lancamento_id and public.has_org_access(l.organization_id)
        )
      );
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'obra_visibilidade'
  ) then
    alter table public.obra_visibilidade enable row level security;
    drop policy if exists obra_visibilidade_org on public.obra_visibilidade;
    create policy obra_visibilidade_org on public.obra_visibilidade
      for all using (
        exists (
          select 1 from public.obras o
          where o.id = obra_id and public.has_org_access(o.organization_id)
        )
      )
      with check (
        exists (
          select 1 from public.obras o
          where o.id = obra_id and public.has_org_access(o.organization_id)
        )
      );
  end if;
end $$;

comment on schema public is
  'Conexões Etapa 1: tabelas §3 + aliases PT + RLS org. organization_id = empresa_id.';
