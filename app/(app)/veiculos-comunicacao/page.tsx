"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ModuleHeader,
  StatusPill,
  KpiGrid,
} from "@/components/app/ModulePage";
import { Field, FormDialog, notify } from "@/components/app/ModuleToolkit";
import { ProcessList } from "@/components/app/ProcessList";
import { downloadCsv } from "@/lib/export/list-export";
import { useNovoParam } from "@/lib/ui/use-novo-param";
import {
  ensureVeiculosPadrao,
  listVeiculos,
  newCadastroId,
  upsertVeiculo,
  type VeiculoRow,
} from "@/lib/cadastros/repo";

type Veiculo = VeiculoRow & { vendas?: number };

export default function VeiculosComunicacaoPage() {
  const [itens, setItens] = useState<Veiculo[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useNovoParam();
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    await ensureVeiculosPadrao().catch(() => undefined);
    const rows = await listVeiculos();
    setItens(rows.map((r) => ({ ...r, vendas: 0 })));
    setLoading(false);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Veículos de comunicação"
        description="H13 — origem da venda; lista filtrável (C14/C15). Fonte: Supabase."
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                downloadCsv(
                  "veiculos-comunicacao.csv",
                  ["nome", "tipo", "ativo"],
                  itens.map((v) => [
                    v.nome,
                    v.tipo ?? "",
                    v.ativo !== false ? "sim" : "nao",
                  ])
                );
                notify("Relatório exportado");
              }}
            >
              Excel
            </Button>
            <Button size="sm" onClick={() => setOpen(true)}>
              Novo veículo
            </Button>
          </>
        }
      />
      <KpiGrid
        items={[
          {
            label: "Ativos",
            value: itens.filter((v) => v.ativo !== false).length,
          },
          { label: "Total", value: itens.length },
        ]}
      />
      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <ProcessList
          storageKey="veiculos-comms"
          exportName="veiculos-comunicacao"
          rows={itens}
          empty="Nenhum veículo."
          bulkActions={[
            {
              label: "Ativar seleção",
              onClick: async (ids) => {
                const next = itens.map((v) =>
                  ids.includes(v.id) ? { ...v, ativo: true } : v
                );
                setItens(next);
                await Promise.all(
                  next
                    .filter((v) => ids.includes(v.id))
                    .map((v) => upsertVeiculo(v))
                );
                notify(`${ids.length} ativado(s)`);
              },
            },
            {
              label: "Desativar seleção",
              onClick: async (ids) => {
                const next = itens.map((v) =>
                  ids.includes(v.id) ? { ...v, ativo: false } : v
                );
                setItens(next);
                await Promise.all(
                  next
                    .filter((v) => ids.includes(v.id))
                    .map((v) => upsertVeiculo(v))
                );
                notify(`${ids.length} desativado(s)`);
              },
            },
          ]}
          columns={[
            {
              key: "nome",
              label: "Nome",
              filter: { type: "text" },
              getValue: (v) => v.nome,
            },
            {
              key: "tipo",
              label: "Tipo",
              filter: { type: "text" },
              getValue: (v) => v.tipo ?? "",
            },
            {
              key: "ativo",
              label: "Ativo",
              filter: {
                type: "status",
                options: [
                  { value: "sim", label: "Sim" },
                  { value: "nao", label: "Não" },
                ],
              },
              getValue: (v) => (v.ativo !== false ? "sim" : "nao"),
              render: (v) => (
                <StatusPill tone={v.ativo !== false ? "ok" : "neutral"}>
                  {v.ativo !== false ? "Sim" : "Não"}
                </StatusPill>
              ),
            },
          ]}
        />
      )}
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Novo veículo"
        onSubmit={async () => {
          if (!nome.trim()) {
            notify("Nome obrigatório");
            return;
          }
          const row: Veiculo = {
            id: newCadastroId(),
            nome: nome.trim(),
            tipo: tipo.trim() || undefined,
            ativo: true,
            vendas: 0,
          };
          const res = await upsertVeiculo(row);
          if (!res.ok && !res.skipped) {
            notify("Falha ao gravar", res.error ?? "erro");
            return;
          }
          setItens((list) => [row, ...list]);
          notify("Veículo criado", row.nome);
          setNome("");
          setTipo("");
          setOpen(false);
        }}
      >
        <Field label="Nome *">
          <Input value={nome} onChange={(e) => setNome(e.target.value)} />
        </Field>
        <Field label="Tipo">
          <Input
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            placeholder="digital, indicação…"
          />
        </Field>
      </FormDialog>
    </div>
  );
}
