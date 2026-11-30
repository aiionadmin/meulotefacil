-- Conexões — seed/migração demo para tabelas §3 (EntityPicker / listas).
-- Idempotente: ON CONFLICT DO NOTHING / WHERE NOT EXISTS. Não apaga dados reais.
-- Org canônica MLF: aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa
-- Org LA (emitente): 22222222-2222-4222-8222-222222222222
-- Fonte: store_snapshots (obras/carteira) + seeds domínio (fase1/carteira/obras/financeiro).
-- Aplicar: docker exec -i supabase-db psql -U postgres -d postgres < este_arquivo.sql

begin;

-- ---------------------------------------------------------------------------
-- 0. Orgs MLF (já existe) + LA
-- ---------------------------------------------------------------------------
insert into public.organizations (
  id, razao_social, nome_fantasia, cnpj, telefone, email
)
values (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'Meu Lote Fácil Ltda',
  'Meu Lote Fácil',
  '12.345.678/0001-90',
  '(19) 99146-1834',
  'contato@meulotefacil.com.br'
)
on conflict (id) do nothing;

insert into public.organizations (
  id, razao_social, nome_fantasia, cnpj, telefone, email
)
values (
  '22222222-2222-4222-8222-222222222222',
  'LA Regularizações Ltda',
  'LA',
  '22.930.670/0001-40',
  '(19) 99164-5334',
  'contato@laregularizacoes.com.br'
)
on conflict (id) do nothing;

-- Admin/financeiro/vendas enxergam também a org LA (RLS has_org_access)
insert into public.user_organizations (user_id, organization_id)
select u.id, '22222222-2222-4222-8222-222222222222'::uuid
from public.users u
where u.email in (
  'admin@meulotefacil.com.br',
  'financeiro@meulotefacil.com.br',
  'vendas@meulotefacil.com.br'
)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 1. Pessoas + papéis (MLF)
-- ---------------------------------------------------------------------------
insert into public.people (id, organization_id, tipo, status, nome, documento, celular, email)
values
  ('cccccccc-cccc-cccc-cccc-ccccccccccc0', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'fisica', 'ativo', 'Ana Souza', '321.654.987-00', '(19) 99111-2200', 'ana.souza@email.com'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'fisica', 'ativo', 'Bruno Lima', '123.456.789-00', '(19) 99100-1001', 'bruno@email.com'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc2', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'juridica', 'ativo', 'Construtora Horizonte Ltda', '12.345.678/0001-90', '(19) 3232-4400', 'compras@horizonte.com'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc3', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'fisica', 'ativo', 'Ana Paula Corretores', '987.654.321-00', '(19) 98888-2200', 'ana@corretores.com'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc4', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'fisica', 'ativo', 'Carla Corretora', '111.222.333-44', '(19) 97777-1100', 'carla@corretores.com'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc5', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'juridica', 'ativo', 'Distribuidora Sul Materiais', '55.666.777/0001-88', '(19) 3200-5500', 'vendas@sulmateriais.com'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc6', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'fisica', 'ativo', 'Eng. Paula Mendes', '444.555.666-77', '(19) 96666-3300', 'paula.eng@email.com'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc7', '22222222-2222-4222-8222-222222222222', 'fisica', 'ativo', 'Diego Comprador LA', '222.333.444-55', '(19) 95555-4400', 'diego@email.com')
on conflict (id) do nothing;

insert into public.person_roles (person_id, papel) values
  ('cccccccc-cccc-cccc-cccc-ccccccccccc0', 'comprador'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc0', 'cliente'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'comprador'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'cliente'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc2', 'fornecedor'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc3', 'corretor'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc4', 'corretor'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc5', 'fornecedor'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc6', 'profissional'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc7', 'comprador'),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc7', 'cliente')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 2. Núcleos + cartórios
-- ---------------------------------------------------------------------------
insert into public.nucleos (
  id, organization_id, nome, bairro, cidade, uf, slug, modalidade, tipo, status, ativo, lotes
)
values
  ('10000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Jardim Lisa II Parte (1ª fase)', 'Jardim Lisa II Parte (1ª fase)', 'Campinas', 'SP',
   'jardim-lisa-ii-parte-1a-fase-campinas', 'REURB-S', 'Loteamento', 'em_registro', true, 105),
  ('10000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Vila Universal (1ª fase)', 'Vila Universal (1ª fase)', 'Campinas', 'SP',
   'vila-universal-1a-fase-campinas', 'REURB-S', 'Loteamento', 'concluido', true, 80),
  ('10000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Portal da Mata I', 'Portal da Mata I', 'Campinas', 'SP',
   'portal-da-mata-i-campinas', 'REURB-E', 'Loteamento', 'em_andamento', true, 120),
  ('10000000-0000-4000-8000-000000000004', '22222222-2222-4222-8222-222222222222',
   'Jardins do Sol', 'Jardins do Sol', 'Valinhos', 'SP',
   'jardins-do-sol-valinhos', 'loteamento', 'Loteamento', 'ativo', true, 120)
on conflict (id) do nothing;

insert into public.cartorios (id, organization_id, nome, cidade, uf, contato)
values
  ('c1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '1º RI Campinas', 'Campinas', 'SP', '(19) 3000-0000'),
  ('c1000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '3º RI de Campinas', 'Campinas', 'SP', '(19) 3000-0003'),
  ('c1000000-0000-4000-8000-000000000003', '22222222-2222-4222-8222-222222222222',
   'RI de Valinhos', 'Valinhos', 'SP', '(19) 3800-1000')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Contas bancárias (+ espelho bank_accounts legado)
-- ---------------------------------------------------------------------------
insert into public.contas_bancarias (
  id, organization_id, nome, banco, agencia, conta, tipo, proprietario,
  data_inicial, valor_inicial, saldo, ativa, boleto
)
values
  ('f0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Conta Operacional', 'Itaú', '1234', '56789-0', 'corrente', 'empresa',
   '2026-01-01', 85000, 85000, true, true),
  ('f0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Caixa Escritório', 'Caixa', null, null, 'caixa', 'empresa',
   '2026-01-01', 2500, 2500, true, false),
  ('f0000000-0000-4000-8000-000000000003', '22222222-2222-4222-8222-222222222222',
   'Conta Regularizações', 'Bradesco', '2200', '112233-4', 'corrente', 'empresa',
   '2026-01-01', 12000, 12000, true, false)
on conflict (id) do nothing;

insert into public.bank_accounts (
  id, organization_id, nome, banco, tipo, saldo_inicial, data_inicial, boleto, legacy_id
)
values
  ('f0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Conta Operacional', 'Itaú', 'corrente', 85000, '2026-01-01', true, 'cta-1'),
  ('f0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'Caixa Escritório', 'Caixa', 'caixa', 2500, '2026-01-01', false, 'cta-2'),
  ('f0000000-0000-4000-8000-000000000003', '22222222-2222-4222-8222-222222222222',
   'Conta Regularizações', 'Bradesco', 'corrente', 12000, '2026-01-01', false, 'cta-3')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Empreendimentos (developments)
-- ---------------------------------------------------------------------------
insert into public.developments (
  id, organization_id, codigo, nome, tipo, status, cidade, uf,
  area_total, qtd_quadras, qtd_lotes, nucleo_id, cartorio_id, conta_bancaria_id, legacy_id
)
values
  ('a0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'HOR', 'Residencial Horizonte', 'loteamento', 'em_andamento', 'Campinas', 'SP',
   50000, 4, 80,
   '10000000-0000-4000-8000-000000000001',
   'c1000000-0000-4000-8000-000000000002',
   'f0000000-0000-4000-8000-000000000001',
   'dev-horizonte'),
  ('a0000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222',
   'JDS', 'Jardins do Sol', 'loteamento', 'em_andamento', 'Valinhos', 'SP',
   82000, 6, 120,
   '10000000-0000-4000-8000-000000000004',
   'c1000000-0000-4000-8000-000000000003',
   'f0000000-0000-4000-8000-000000000003',
   'dev-jardins'),
  ('a0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   '009', 'MIRASSOL', 'loteamento', 'em_andamento', 'Campinas', 'SP',
   12000, 2, 40, null,
   'c1000000-0000-4000-8000-000000000001',
   'f0000000-0000-4000-8000-000000000001',
   'dev-gm172sb')
on conflict (id) do nothing;

-- Atualiza FKs do Horizonte se já existia sem núcleo/cartório
update public.developments d
set
  nucleo_id = coalesce(d.nucleo_id, '10000000-0000-4000-8000-000000000001'),
  cartorio_id = coalesce(d.cartorio_id, 'c1000000-0000-4000-8000-000000000002'),
  conta_bancaria_id = coalesce(d.conta_bancaria_id, 'f0000000-0000-4000-8000-000000000001'),
  legacy_id = coalesce(d.legacy_id, 'dev-horizonte'),
  updated_at = now()
where d.id = 'a0000000-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------------
-- 5. Lotes (amostra coerente — não reimporta 175 do snapshot)
-- ---------------------------------------------------------------------------
insert into public.lots (
  id, organization_id, development_id, quadra, lote, area, valor, valor_m2,
  status, bloqueia_venda, bloqueia_financeiro, legacy_id
)
values
  ('b0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'a0000000-0000-4000-8000-000000000001', 'A', '01', 250, 185000, 740,
   'vendido', true, false, 'lot-h-a01'),
  ('b0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'a0000000-0000-4000-8000-000000000001', 'A', '02', 250, 185000, 740,
   'disponivel', false, false, 'lot-h-a02'),
  ('b0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'a0000000-0000-4000-8000-000000000001', 'A', '03', 300, 220000, 733.33,
   'reservado', true, false, 'lot-h-a03'),
  ('b0000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'a0000000-0000-4000-8000-000000000001', 'B', '01', 250, 190000, 760,
   'disponivel', false, false, 'lot-h-b01'),
  ('b0000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'a0000000-0000-4000-8000-000000000001', 'B', '02', 250, 190000, 760,
   'juridico', true, true, 'lot-h-b02'),
  ('b0000000-0000-4000-8000-000000000006', '22222222-2222-4222-8222-222222222222',
   'a0000000-0000-4000-8000-000000000002', 'C', '01', 300, 240000, 800,
   'vendido', true, false, 'lot-j-c01'),
  ('b0000000-0000-4000-8000-000000000007', '22222222-2222-4222-8222-222222222222',
   'a0000000-0000-4000-8000-000000000002', 'C', '02', 300, 240000, 800,
   'disponivel', false, false, 'lot-j-c02'),
  ('b0000000-0000-4000-8000-000000000008', '22222222-2222-4222-8222-222222222222',
   'a0000000-0000-4000-8000-000000000002', 'C', '03', 320, 265000, 828.13,
   'disponivel', false, false, 'lot-j-c03')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 6. Obras (somente nomes coerentes; ignora lixo do snapshot OBR-004..007)
-- ---------------------------------------------------------------------------
insert into public.obras (
  id, organization_id, codigo, nome, tipo, status, cliente_nome, cliente_id,
  development_id, area_total, unidade, responsavel_tecnico, responsavel_obra,
  fisico_pct, orcado, realizado, bdi_pct, visivel_para,
  exibir_lancamentos, exibir_faturamentos, exibir_compras, endereco
)
values
  ('d0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'OBR-001', 'Infraestrutura Residencial Horizonte', 'infraestrutura', 'em_andamento',
   'Meu Lote Fácil Ltda', 'cccccccc-cccc-cccc-cccc-ccccccccccc2',
   'a0000000-0000-4000-8000-000000000001', 50000, 'm²', 'Eng. Marcos', 'Eng. Paula Mendes',
   42, 185000, 78000, 0.25, array['Administrador','Comercial','Obras'],
   true, true, true, '{"cidade":"Campinas","estado":"SP","bairro":"Barão Geraldo"}'::jsonb),
  ('d0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'OBR-002', 'Obra independente — muro perimetral', 'construcao', 'em_orcamento',
   'Condomínio Recanto', null, null, 1200, 'm²', null, 'Eng. Paula Mendes',
   0, 48000, 0, 0.22, array['Administrador'],
   true, false, true, '{"cidade":"Valinhos","estado":"SP"}'::jsonb),
  ('d0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'OBR-003', 'MIRASSOL', 'infraestrutura', 'em_andamento',
   'Cliente', null, 'a0000000-0000-4000-8000-000000000003', null, 'm²', null, null,
   0, 0, 0, 0.25, array['Administrador','Obras'],
   true, true, true, '{}'::jsonb)
on conflict (id) do nothing;

-- Se código já existir com outro id, não duplica
insert into public.obras (
  organization_id, codigo, nome, tipo, status, development_id, visivel_para
)
select
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'OBR-001',
  'Infraestrutura Residencial Horizonte', 'infraestrutura', 'em_andamento',
  'a0000000-0000-4000-8000-000000000001', array['Administrador']
where not exists (
  select 1 from public.obras
  where organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and codigo = 'OBR-001'
);

-- ---------------------------------------------------------------------------
-- 7. Insumos (+ composição mínima)
-- ---------------------------------------------------------------------------
insert into public.insumos (
  id, organization_id, codigo, descricao, grupo, unidade, base, custo_unitario, favorito, ativo
)
values
  ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'MAT-001', 'Cimento CP-II 50kg', 'material', 'sc', 'SINAPI', 38.5, true, true),
  ('e0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'MO-001', 'Pedreiro', 'mao_de_obra', 'h', 'SINAPI', 28, false, true),
  ('e0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'EQ-001', 'Betoneira 400L', 'equipamento', 'h', 'própria', 45, false, true),
  ('e0000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
   'MAT-002', 'Areia média m³', 'material', 'm³', 'SINAPI', 95, false, true)
on conflict (id) do nothing;

insert into public.composicoes (
  id, organization_id, codigo, descricao, unidade, base, favorito, ativo, bdi_pct
)
values (
  'e1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'CMP-001', 'Concreto fck 20 MPa', 'm³', 'SINAPI', true, true, 0.25
)
on conflict (id) do nothing;

insert into public.composicao_itens (composicao_id, insumo_id, coeficiente)
select 'e1000000-0000-4000-8000-000000000001', i.id, v.coef
from (values
  ('MAT-001', 7::numeric),
  ('MAT-002', 0.5),
  ('MO-001', 2),
  ('EQ-001', 0.4)
) as v(codigo, coef)
join public.insumos i
  on i.organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and i.codigo = v.codigo
where not exists (
  select 1 from public.composicao_itens ci
  where ci.composicao_id = 'e1000000-0000-4000-8000-000000000001'
    and ci.insumo_id = i.id
);

-- ---------------------------------------------------------------------------
-- 8. Categorias / planos mínimos (financeiro EntityPicker)
-- ---------------------------------------------------------------------------
insert into public.planos_conta (id, organization_id, nome, fluxo, grupo_resultados, ativo)
select '13000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
       'Materiais', 'despesas', 'Despesas Variáveis', true
where not exists (
  select 1 from public.planos_conta
  where organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and nome = 'Materiais'
);

insert into public.categorias_financeiras (id, organization_id, nome, plano_id, classificacao_obra, ativo)
select '14000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
       'Materiais', p.id, 'Materiais', true
from public.planos_conta p
where p.organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and p.nome = 'Materiais'
  and not exists (
    select 1 from public.categorias_financeiras c
    where c.organization_id = p.organization_id and c.nome = 'Materiais'
  );

insert into public.naturezas_receita (id, organization_id, nome, ativo)
select '15000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
       'Contrato', true
where not exists (
  select 1 from public.naturezas_receita
  where organization_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and nome = 'Contrato'
);

-- ---------------------------------------------------------------------------
-- 9. Índices / veículos (listas auxiliares)
-- ---------------------------------------------------------------------------
insert into public.indices (id, organization_id, codigo, nome, fonte, ativo)
select v.id, v.org, v.codigo, v.nome, v.fonte, true
from (values
  ('11000000-0000-4000-8000-000000000001'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'IGPM', 'IGP-M', 'FGV'),
  ('11000000-0000-4000-8000-000000000002'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'IPCA', 'IPCA', 'IBGE'),
  ('11000000-0000-4000-8000-000000000003'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'INCC', 'INCC', 'FGV')
) as v(id, org, codigo, nome, fonte)
where not exists (
  select 1 from public.indices i
  where i.organization_id = v.org and i.codigo = v.codigo
);

insert into public.veiculos_comunicacao (id, organization_id, nome, tipo, ativo)
select v.id, v.org, v.nome, v.tipo, true
from (values
  ('12000000-0000-4000-8000-000000000001'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'WhatsApp', 'digital'),
  ('12000000-0000-4000-8000-000000000002'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'Indicação', 'offline'),
  ('12000000-0000-4000-8000-000000000003'::uuid, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'Placa na obra', 'offline')
) as v(id, org, nome, tipo)
where not exists (
  select 1 from public.veiculos_comunicacao x
  where x.organization_id = v.org and x.nome = v.nome
);

commit;

-- Smoke counts
select 'organizations' t, count(*)::int n from public.organizations
union all select 'people', count(*) from public.people
union all select 'person_roles', count(*) from public.person_roles
union all select 'developments', count(*) from public.developments
union all select 'lots', count(*) from public.lots
union all select 'obras', count(*) from public.obras
union all select 'insumos', count(*) from public.insumos
union all select 'contas_bancarias', count(*) from public.contas_bancarias
union all select 'nucleos', count(*) from public.nucleos
union all select 'cartorios', count(*) from public.cartorios
order by 1;
