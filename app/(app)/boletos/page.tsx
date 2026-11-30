"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  ModuleHeader,
  KpiGrid,
  DataTable,
  StatusPill,
  ModuleSection,
} from "@/components/app/ModulePage";
import {
  DetailRow,
  DetailSheet,
  Field,
  FilterBar,
  FormDialog,
  notify,
} from "@/components/app/ModuleToolkit";
import { ProcessBoard } from "@/components/kanban/ProcessBoard";
import { SearchSelect } from "@/components/app/SearchSelect";
import {
  EMPTY_GEO_EMP,
  GeoEmpFilters,
  developmentIdsMatching,
  type GeoEmpFilterValues,
} from "@/components/app/GeoEmpFilters";
import { formatBRL, formatDateBR } from "@/lib/masks/br";
import { downloadExcel, downloadTextTemplate } from "@/lib/export/list-export";
import { parseCnab400Retorno } from "@/lib/cnab/retorno";
import { useServerPage } from "@/lib/ui/use-server-page";
import { useCarteira } from "@/lib/store/carteira-store";
import { useEmpresa } from "@/lib/empresa/context";
import { useNovoParam } from "@/lib/ui/use-novo-param";
import type { BankSlip } from "@/lib/domain/carteira-types";

export default function BoletosPage() {
  const {
    state,
    gerarBoletosMes,
    emitirBoletoParcela,
    gerarRemessa,
    processarRetorno,
    cancelarBoletosPorIds,
  } = useCarteira();
  const { scopedDevelopments, filterByDevelopmentEmpresa } = useEmpresa();
  const [q, setQ] = useState("");
  const [geo, setGeo] = useState<GeoEmpFilterValues>(EMPTY_GEO_EMP);
  const [selected, setSelected] = useState<BankSlip | null>(null);
  const [openNovo, setOpenNovo] = useNovoParam();
  const [bolForm, setBolForm] = useState({
    contractId: "",
    installmentId: "",
  });
  const ativos = useMemo(
    () =>
      state.contracts.filter(
        (c) =>
          (c.status === "ativo" || c.status === "renegociado") && c.emiteBoleto
      ),
    [state.contracts]
  );
  const parcelasDisponiveis = useMemo(() => {
    const cid = bolForm.contractId || ativos[0]?.id;
    if (!cid) return [];
    return state.installments.filter(
      (p) =>
        p.contractId === cid &&
        (p.status === "em_aberto" || p.status === "vencida") &&
        !state.bankSlips.some(
          (b) => b.installmentId === p.id && b.status !== "cancelado"
        )
    );
  }, [bolForm.contractId, ativos, state.installments, state.bankSlips]);
  const novoRan = useRef(false);
  useEffect(() => {
    if (novoRan.current) return;
    try {
      if (new URLSearchParams(window.location.search).get("novo") !== "1") {
        return;
      }
    } catch {
      return;
    }
    novoRan.current = true;
    setOpenNovo(true);
  }, [setOpenNovo]);
  const server = useServerPage({
    url: "/api/list/boletos",
    page: 1,
    pageSize: 25,
    q,
  });

  const developments = useMemo(
    () => scopedDevelopments(state.developments),
    [scopedDevelopments, state.developments]
  );

  const geoIds = useMemo(
    () => developmentIdsMatching(developments, geo),
    [developments, geo]
  );

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const scopedContracts = filterByDevelopmentEmpresa(
      state.contracts,
      state.developments
    );
    const allowedContracts = new Set(scopedContracts.map((c) => c.id));
    return state.bankSlips.filter((b) => {
      if (!allowedContracts.has(b.contractId)) return false;
      if (geoIds) {
        const ct = state.contracts.find((c) => c.id === b.contractId);
        if (!ct || !geoIds.has(ct.developmentId)) return false;
      }
      if (!term) return true;
      return [b.nossoNumero, b.contratoNumero, b.status, b.banco]
        .join(" ")
        .toLowerCase()
        .includes(term);
    });
  }, [
    state.bankSlips,
    q,
    geoIds,
    state.contracts,
    state.developments,
    filterByDevelopmentEmpresa,
  ]);

  const boletoSuggestions = useMemo(
    () =>
      state.bankSlips.flatMap((b) => [
        b.nossoNumero,
        b.contratoNumero,
        b.banco,
      ]),
    [state.bankSlips]
  );

  const toCard = useCallback(
    (b: BankSlip) => ({
      id: b.id,
      columnId: b.status,
      title: b.nossoNumero,
      subtitle: `Ctr ${b.contratoNumero}`,
      badge: formatBRL(b.valor),
      meta: b.banco,
    }),
    []
  );

  const STATUS_COLS = [
    { id: "gerado", label: "Gerado" },
    { id: "remessa", label: "Remessa" },
    { id: "registrado", label: "Registrado" },
    { id: "pago", label: "Pago" },
    { id: "baixado", label: "Baixado" },
    { id: "cancelado", label: "Cancelado" },
  ];

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Boletos e remessa"
        description="Emissão, remessa CNAB e retorno — Kanban | Lista (C19)."
        actions={
          <>
            <Button
              size="sm"
              onClick={() => {
                setBolForm({
                  contractId: ativos[0]?.id ?? "",
                  installmentId: "",
                });
                setOpenNovo(true);
              }}
            >
              Novo boleto
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const n = gerarBoletosMes();
                notify(
                  n ? "Boletos gerados (lote)" : "Nada a gerar",
                  n ? `${n} título(s)` : "Já emitidos ou travados"
                );
              }}
            >
              Gerar mês
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const { qtd, arquivo } = gerarRemessa();
                if (arquivo) {
                  downloadTextTemplate(arquivo.nome, arquivo.conteudo);
                }
                notify(
                  qtd ? "Remessa CNAB gerada" : "Sem boletos gerados",
                  qtd ? `${qtd} títulos · arquivo .rem` : undefined
                );
              }}
            >
              Remessa CNAB
            </Button>
            <Button
              size="sm"
              onClick={() => {
                const n = processarRetorno();
                notify(
                  n ? "Retorno processado" : "Nada em remessa",
                  n ? `${n} baixas` : undefined
                );
              }}
            >
              Processar retorno
            </Button>
            <label className="inline-flex cursor-pointer">
              <input
                type="file"
                accept=".ret,.crt,.txt"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const text = await f.text();
                  const preview = parseCnab400Retorno(text);
                  const nn = preview.itens
                    .filter(
                      (i) =>
                        i.ocorrencia === "liquidacao" ||
                        i.ocorrencia === "baixa"
                    )
                    .map((i) => i.nossoNumero);
                  const n = processarRetorno(nn.length ? nn : undefined);
                  notify(
                    preview.ok || nn.length
                      ? "Retorno CNAB importado"
                      : "Retorno sem liquidações",
                    `${f.name} · ${preview.itens.length} título(s) · ${n} baixa(s)${
                      preview.erros.length
                        ? ` · ${preview.erros.length} aviso(s)`
                        : ""
                    }`
                  );
                }}
              />
              <span className="inline-flex h-8 items-center rounded-md border border-input bg-background px-3 text-xs font-medium hover:bg-accent">
                Enviar retorno
              </span>
            </label>
          </>
        }
      />

      <KpiGrid
        items={[
          { label: "Boletos", value: state.bankSlips.length },
          {
            label: "Gerados",
            value: state.bankSlips.filter((b) => b.status === "gerado").length,
          },
          {
            label: "Em remessa",
            value: state.bankSlips.filter((b) => b.status === "remessa").length,
          },
          {
            label: "API B17",
            value: server.loading
              ? "…"
              : server.data
                ? `${server.data.total} · ${Math.round(server.data.elapsedMs ?? 0)}ms`
                : server.error ?? "—",
          },
        ]}
      />

      <FilterBar
        value={q}
        onChange={setQ}
        placeholder="Buscar nosso número, contrato, banco…"
        suggestions={boletoSuggestions}
      >
        <GeoEmpFilters
          developments={developments}
          value={geo}
          onChange={setGeo}
        />
      </FilterBar>

      <ProcessBoard
        storageKey="boletos"
        columns={STATUS_COLS}
        rows={filtered}
        toCard={toCard}
        columnTotals={(_, items) => items.reduce((a, b) => a + b.valor, 0)}
        onOpen={(id) => setSelected(state.bankSlips.find((b) => b.id === id) ?? null)}
        onMove={() => {
          notify("Use remessa / retorno para mudar status");
          return false;
        }}
        exportName="boletos"
        bulkActions={[
          {
            label: "Exportar seleção",
            onClick: (ids) => {
              const set = new Set(ids);
              const rows = filtered.filter((b) => set.has(b.id));
              downloadExcel(
                "boletos-selecao",
                ["Nosso nº", "Contrato", "Banco", "Vencimento", "Valor", "Status"],
                rows.map((b) => [
                  b.nossoNumero,
                  b.contratoNumero,
                  b.banco,
                  b.vencimento,
                  b.valor,
                  b.status,
                ])
              );
              notify(`${rows.length} boleto(s) exportados`);
            },
          },
          {
            label: "Cancelar seleção",
            tone: "danger",
            onClick: (ids) => {
              const n = cancelarBoletosPorIds(ids);
              notify(n ? `${n} boleto(s) cancelados` : "Nenhum cancelável");
            },
          },
        ]}
        listColumns={[
          { key: "nn", label: "Nosso nº", filter: { type: "text" }, getValue: (b) => b.nossoNumero },
          { key: "contrato", label: "Contrato", filter: { type: "text" }, getValue: (b) => b.contratoNumero },
          { key: "banco", label: "Banco", filter: { type: "text" }, getValue: (b) => b.banco },
          { key: "venc", label: "Vencimento", filter: { type: "period" }, getValue: (b) => b.vencimento, render: (b) => formatDateBR(b.vencimento) },
          { key: "valor", label: "Valor", filter: { type: "range" }, getValue: (b) => b.valor, render: (b) => formatBRL(b.valor) },
          { key: "status", label: "Status", filter: { type: "status", options: STATUS_COLS.map((c) => ({ value: c.id, label: c.label })) }, getValue: (b) => b.status, render: (b) => <StatusPill tone="info">{b.status}</StatusPill> },
        ]}
      />

      <ModuleSection title="Arquivos de remessa">
        <DataTable
          exportName="remessas-cnab"
          columns={[
            { key: "nome", label: "Arquivo" },
            { key: "quando", label: "Criado" },
            { key: "qtd", label: "Qtd" },
            { key: "status", label: "Status" },
            { key: "acao", label: "" },
          ]}
          rows={state.remittances.map((r) => ({
            nome: r.nome,
            quando: r.criadoEm,
            qtd: r.qtd,
            status: <StatusPill tone="neutral">{r.status}</StatusPill>,
            acao: r.conteudo ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => downloadTextTemplate(r.nome, r.conteudo!)}
              >
                Baixar
              </Button>
            ) : (
              "—"
            ),
          }))}
        />
      </ModuleSection>

      <DetailSheet
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        title={selected ? `Boleto ${selected.nossoNumero}` : ""}
      >
        {selected ? (
          <div className="space-y-2">
            <DetailRow label="Contrato" value={selected.contratoNumero} />
            <DetailRow label="Banco" value={selected.banco} />
            <DetailRow label="Valor" value={formatBRL(selected.valor)} />
            <DetailRow label="Vencimento" value={formatDateBR(selected.vencimento)} />
            <DetailRow label="Status" value={selected.status} />
            <DetailRow label="Remessa" value={selected.remessaId ?? "—"} />
          </div>
        ) : null}
      </DetailSheet>

      <FormDialog
        open={openNovo}
        onOpenChange={setOpenNovo}
        title="Novo boleto"
        onSubmit={() => {
          const installmentId =
            bolForm.installmentId || parcelasDisponiveis[0]?.id || "";
          if (!bolForm.contractId && !ativos[0]?.id) {
            notify("Selecione um contrato ativo");
            return;
          }
          if (!installmentId) {
            notify("Selecione uma parcela em aberto");
            return;
          }
          const slip = emitirBoletoParcela(installmentId);
          if (!slip) {
            notify(
              "Não foi possível emitir",
              "Parcela já tem boleto ou contrato sem emissão"
            );
            return;
          }
          notify("Boleto gerado", slip.nossoNumero);
          setOpenNovo(false);
          setBolForm({ contractId: "", installmentId: "" });
        }}
      >
        <Field label="Contrato *">
          <SearchSelect
            value={bolForm.contractId || ativos[0]?.id || ""}
            onChange={(contractId) =>
              setBolForm({ contractId, installmentId: "" })
            }
            placeholder="Buscar contrato ativo…"
            options={ativos.map((c) => ({
              value: c.id,
              label: `${c.numero} · ${c.compradorNome}`,
              meta: c.empNome,
            }))}
          />
        </Field>
        <Field label="Parcela *">
          <SearchSelect
            value={bolForm.installmentId || parcelasDisponiveis[0]?.id || ""}
            onChange={(installmentId) =>
              setBolForm((f) => ({ ...f, installmentId }))
            }
            placeholder="Buscar parcela sem boleto…"
            options={parcelasDisponiveis.map((p) => ({
              value: p.id,
              label: `${p.tipo} ${p.n}`,
              meta: `${formatBRL(p.valor)} · ${formatDateBR(p.vencimento)}`,
            }))}
          />
        </Field>
        <p className="text-xs text-muted-foreground">
          Conta bancária do empreendimento entra na remessa CNAB após gerar.
        </p>
      </FormDialog>
    </div>
  );
}
