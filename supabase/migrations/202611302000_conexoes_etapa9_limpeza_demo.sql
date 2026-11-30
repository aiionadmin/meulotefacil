-- Etapa 9 / §8 — limpeza de dados de demonstração e teste listados no prompt.
-- Idempotente. Sem deploy VPS neste PR (aplicar depois).
-- Critérios estáveis no código: pessoa "TESTE CLAUDE - apagar", SC "aaaaaaaa",
-- contrato numero 1003. org-demo-2 e obras "sem sentido" = residual (sem critério
-- seguro no repo / IDs seed ainda em uso).

begin;

-- Pessoa de teste (tabela people / Etapas 1–3)
delete from public.people
where nome ilike 'TESTE CLAUDE%apagar%'
   or nome ilike 'TESTE CLAUDE - apagar';

-- Solicitação de compra com número literal de teste
delete from public.purchase_request_items
where request_id in (
  select id from public.purchase_requests
  where numero = 'aaaaaaaa' or numero ilike 'aaaaaaaa%'
);

delete from public.quotation_items
where quotation_id in (
  select q.id from public.quotations q
  where q.request_id in (
    select id from public.purchase_requests
    where numero = 'aaaaaaaa' or numero ilike 'aaaaaaaa%'
  )
);

delete from public.quotation_suppliers
where quotation_id in (
  select q.id from public.quotations q
  where q.request_id in (
    select id from public.purchase_requests
    where numero = 'aaaaaaaa' or numero ilike 'aaaaaaaa%'
  )
);

delete from public.quotations
where request_id in (
  select id from public.purchase_requests
  where numero = 'aaaaaaaa' or numero ilike 'aaaaaaaa%'
);

delete from public.purchase_orders
where request_id in (
  select id from public.purchase_requests
  where numero = 'aaaaaaaa' or numero ilike 'aaaaaaaa%'
);

delete from public.purchase_requests
where numero = 'aaaaaaaa' or numero ilike 'aaaaaaaa%';

-- Contrato 1003 (+ parcelas e boletos)
delete from public.bank_slips
where contract_id in (
  select id from public.contracts where numero::text = '1003'
);

delete from public.installments
where contract_id in (
  select id from public.contracts where numero::text = '1003'
);

delete from public.contract_buyers
where contract_id in (
  select id from public.contracts where numero::text = '1003'
);

delete from public.contract_lots
where contract_id in (
  select id from public.contracts where numero::text = '1003'
);

delete from public.contracts
where numero::text = '1003';

commit;
