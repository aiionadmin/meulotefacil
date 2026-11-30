# Conexões — seed dados demo (EntityPicker)

Arquivo: `202611302100_conexoes_seed_dados_demo.sql`

Popula tabelas §3 a partir dos seeds de domínio + dados úteis dos `store_snapshots` (sem lixo de obras de teste). **Idempotente.** Não apaga dados reais.

## Aplicar na VPS

```bash
scp supabase/migrations/202611302100_conexoes_seed_dados_demo.sql root@VPS:/tmp/
ssh root@VPS 'docker exec -i supabase-db psql -U postgres -d postgres \
  < /tmp/202611302100_conexoes_seed_dados_demo.sql'
```

Não exige redeploy do Next (só schema/dados).

## Aceite

- `select count(*) from people / obras / developments / contas_bancarias / nucleos / cartorios / insumos` > 0
- REST autenticado nas mesmas tabelas → 200 com rows
- Hard-refresh no browser (Ctrl+Shift+R) para limpar cache de listas vazias

## Nota LA

Org LA usa UUID `22222222-2222-4222-8222-222222222222`. O seletor do app ainda usa o alias legado `org-demo-2` em alguns caminhos de UI — EntityPicker Supabase na empresa LA pode precisar desse alinhamento em código futuro.
