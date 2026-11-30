# Conexões Etapa 1 — aplicar migrations no Supabase self-hosted

**Não faz deploy do app.** Só schema no Postgres do Supabase na VPS.

## Arquivo principal

`202611301000_conexoes_etapa1_tabelas_rls.sql` — idempotente: cria/completa tabelas §3, aliases PT, RLS.

Migrations anteriores (`20261125*` / `20261127*`) também devem estar aplicadas; esta Etapa 1 cobre os gaps de 404 mesmo se Bloco D/E/G não rodaram.

## Como aplicar (VPS)

Com SSH (chave `ramael-digitalocean` / `id_ed25519` no ambiente):

```bash
ssh -i ~/.ssh/id_ed25519 root@104.248.188.34

# Copiar o SQL (ou git pull no repo de migrations) e aplicar no container do DB:
docker exec -i supabase-db psql -U postgres -d postgres \
  < /caminho/para/202611301000_conexoes_etapa1_tabelas_rls.sql
```

Alternativa: Studio em `http://104.248.188.34:8000` → SQL Editor → colar e rodar o arquivo.

Credenciais/secrets: `cd /opt/supabase && sh run.sh secrets` (nunca colar no chat).

## Aceite

1. Abrir o app logado.
2. Console do navegador: **nenhum** 404/400 em  
   `obras`, `insumos`, `composicoes`, `quotations`, `compras_config`, `planos_conta`, `categorias_financeiras`, `naturezas_receita`, `contas_bancarias`, `lancamentos`, `pagamentos`, `recebimentos`, `faturamentos`, `transferencias`, `pre_lancamentos`, `budgets`.
3. Smoke: `select count(*) from obras;` (e demais) no SQL Editor — deve responder sem erro de relação inexistente.

## Nota

`organization_id` no schema físico = `empresa_id` do prompt. Views PT expõem `empresa_id`.
