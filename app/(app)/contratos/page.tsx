"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  ModuleHeader,
  KpiGrid,
  StatusPill,
} from "@/components/app/ModulePage";
import {
  DetailRow,
  DetailSheet,
  notify,
} from "@/components/app/ModuleToolkit";
import { ProcessBoard } from "@/components/kanban/ProcessBoard";
import { labelFormaPagamentoVenda } from "@/lib/domain/venda-pagamento";
import { formatBRL } from "@/lib/masks/br";
import { aReceberContratos } from "@/lib/indicators/receivables";
import { useEmpresa } from "@/lib/empresa/context";
import { useCarteira } from "@/lib/store/carteira-store";
import { useClientCard } from "@/lib/client/client-card-context";
import type { Contract } from "@/lib/domain/carteira-types";
import { carteiraContratoHref } from "@/lib/financeiro/ficha-links";
import {
  FichaFinanceiraButton,
  FichaNavLinks,
} from "@/components/app/FichaNavLinks";
import {
  EMPTY_GEO_EMP,
  GeoEmpFilters,
  developmentIdsMatching,
  type GeoEmpFilterValues,
} from "@/components/app/GeoEmpFilters";


const STATUS_COLS = [
  { id: "ativo", label: "Ativo" },
  { id: "quitado", label: "Quitado" },
  { id: "cancelado", label: "Cancelado" },
  { id: "renegociado", label: "Renegociado" },
  { id: "transferido", label: "Transferido" },
  { id: "trocado", label: "Trocado" },
];

export default function ContratosPage() {
  return (
    <Suspense
      fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}
    >
      <ContratosInner />
    </Suspense>
  );
}

function ContratosInner() {
  const { state, saldoDevedor, registrarOperacao } = useCarteira();
  const { filterByDevelopmentEmpresa } = useEmpresa();
  const { openClient } = useClientCard();
  const search = useSearchParams();
  const abrirId = search.get("abrir") ?? "";
  const [selected, setSelected] = useState<Contract | null>(null);
  const [geo, setGeo] = useState<GeoEmpFilterValues>({ ...EMPTY_GEO_EMP });
  const contracts = useMemo(() => {
    let list = filterByDevelopmentEmpresa(
      state.contracts,
      state.developments
    );
    const ids = developmentIdsMatching(state.developments, geo);
    if (ids) list = list.filter((c) => ids.has(c.developmentId));
    return list;
  }, [
    filterByDevelopmentEmpresa,
    state.contracts,
    state.developments,
    geo,
  ]);

  useEffect(() => {
    if (!abrirId) return;
    const c = state.contracts.find((x) => x.id === abrirId);
    if (c) setSelected(c);
  }, [abrirId, state.contracts]);
  const installments = useMemo(
    () => filterByDevelopmentEmpresa(
      state.installments.map((i) => {
        const c = state.contracts.find((x) => x.id === i.contractId);
        return { ...i, developmentId: c?.developmentId };
      }),
      state.developments
    ),
    [
      filterByDevelopmentEmpresa,
      state.installments,
      state.contracts,
      state.developments,
    ]
  );

  const ativos = contracts.filter((c) => c.status === "ativo").length;
  const aReceber = aReceberContratos(installments);

  const toCard = useCallback(
    (c: Contract) => ({
      id: c.id,
      columnId: c.status,
      title: `${c.numero} · ${c.compradorNome}`,
      subtitle: `${c.empNome} · ${c.quadra}/${c.lote}`,
      badge: formatBRL(c.preco),
      meta: c.status,
    }),
    []
  );

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Contratos"
        description="Nascem da proposta aprovada (C12). Kanban por situação."
        actions={
          <>
            <FichaFinanceiraButton href="/carteira" />
            <Button size="sm" variant="outline" asChild>
              <Link href="/vendas">Propostas</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/vendas/nova">Nova venda</Link>
            </Button>
          </>
        }
      />

      <GeoEmpFilters
        developments={state.developments}
        value={geo}
        onChange={setGeo}
      />

      <KpiGrid
        items={[
          { label: "Contratos", value: contracts.length },
          { label: "Ativos", value: ativos },
          { label: "A receber de contratos", value: formatBRL(aReceber) },
        ]}
      />

      <ProcessBoard
        storageKey="contratos"
        columns={STATUS_COLS}
        rows={contracts}
        toCard={toCard}
        columnTotals={(_, items) =>
          items.reduce((a, c) => a + c.preco, 0)
        }
        onOpen={(id) => {
          const c = state.contracts.find((x) => x.id === id) ?? null;
          setSelected(c);
          if (c) {
            openClient({
              nome: c.compradorNome,
              personId: c.compradorId,
              contractId: c.id,
              tab: "contrato",
            });
          }
        }}
        onMove={() => {
          notify("Altere situação pela ficha / operação");
          return false;
        }}
        exportName="contratos"
        listColumns={[
          {
            key: "numero",
            label: "Nº",
            filter: { type: "text" },
            getValue: (c) => c.numero,
          },
          {
            key: "cliente",
            label: "Cliente",
            filter: { type: "text" },
            getValue: (c) => c.compradorNome,
          },
          {
            key: "lote",
            label: "Lote",
            filter: { type: "text" },
            getValue: (c) => `${c.empNome} · ${c.quadra}/${c.lote}`,
          },
          {
            key: "preco",
            label: "Preço",
            filter: { type: "range" },
            getValue: (c) => c.preco,
            render: (c) => formatBRL(c.preco),
          },
          {
            key: "saldo",
            label: "Saldo",
            filter: { type: "range" },
            getValue: (c) => saldoDevedor(c.id),
            render: (c) => formatBRL(saldoDevedor(c.id)),
          },
          {
            key: "status",
            label: "Situação",
            filter: {
              type: "status",
              options: STATUS_COLS.map((s) => ({
                value: s.id,
                label: s.label,
              })),
            },
            getValue: (c) => c.status,
            render: (c) => (
              <StatusPill tone={c.status === "ativo" ? "ok" : "neutral"}>
                {c.status}
              </StatusPill>
            ),
          },
        ]}
      />

      <DetailSheet
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        title={selected ? `Contrato ${selected.numero}` : ""}
      >
        {selected ? (
          <div className="space-y-3">
            <DetailRow
              label="Lote"
              value={`${selected.quadra}/${selected.lote}`}
            />
            <DetailRow label="Preço" value={formatBRL(selected.preco)} />
            <DetailRow
              label="Saldo"
              value={formatBRL(saldoDevedor(selected.id))}
            />
            <DetailRow
              label="Forma"
              value={labelFormaPagamentoVenda(selected.formaPagamento)}
            />
            {selected.formaPagamento === "permuta" &&
            selected.permutaDescricao ? (
              <DetailRow label="Permuta" value={selected.permutaDescricao} />
            ) : null}
            <DetailRow label="Reajuste" value={selected.tipoReajuste} />
            <FichaNavLinks
              contractId={selected.id}
              onBeforeNavigate={() => setSelected(null)}
              className="border-b border-linha pb-3"
            />
            <div className="flex flex-wrap gap-2 pt-2">
              <FichaFinanceiraButton
                href={carteiraContratoHref(selected.id)}
                onBeforeNavigate={() => setSelected(null)}
                variant="default"
              />
              {(
                [
                  ["retomada", "Retomar lote"],
                  ["transferencia", "Transferência"],
                  ["renegociacao", "Renegociação"],
                  ["troca", "Troca de lote"],
                  ["antecipacao", "Adiantamento"],
                  ["alteracao_plano", "Alterar plano"],
                  ["distrato", "Distrato"],
                ] as const
              ).map(([tipo, label]) => (
                <Button
                  key={tipo}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    registrarOperacao(
                      selected.id,
                      tipo,
                      `${label} registrada em ${new Date().toISOString().slice(0, 10)}`
                    );
                    notify(label, `Contrato ${selected.numero}`);
                    setSelected(null);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            {state.operations.filter((o) => o.contractId === selected.id)
              .length > 0 ? (
              <div className="mt-3 space-y-1 border-t border-border pt-3">
                <p className="text-xs font-medium text-muted-foreground">
                  Histórico de operações
                </p>
                {state.operations
                  .filter((o) => o.contractId === selected.id)
                  .slice(0, 8)
                  .map((o) => (
                    <p key={o.id} className="text-xs text-muted-foreground">
                      {o.quando}: {o.tipo} — {o.detalhe}
                    </p>
                  ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </DetailSheet>

    </div>
  );
}
