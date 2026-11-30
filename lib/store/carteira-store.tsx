"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { unifiedCarteiraSeed } from "@/lib/domain/unified-seed";
import type {
  BankSlip,
  CaixaFechamento,
  CaixaMovimento,
  Cartorio,
  CarteiraState,
  Contract,
  ContractOperation,
  Development,
  Escritura,
  IndexQuote,
  Installment,
  Lot,
  LotStatus,
  PaymentPlan,
} from "@/lib/domain/carteira-types";
import { resolveInstallmentStatus } from "@/lib/money/installment-status";
import { buildCnab400Remessa } from "@/lib/cnab/remessa";
import { aplicarFatorReajuste } from "@/lib/money/reajuste";
import { useStorePersist } from "@/lib/persist/use-store-persist";
import { saveSnapshot } from "@/lib/persist/snapshots";
import { DEMO_ORG_ID } from "@/lib/persist/store-keys";
import { isDemoToolsAllowed } from "@/lib/runtime/demo-mode";
import type { ReceiptParams } from "@/lib/domain/carteira-types";
import { loadCarteiraCadastrosFromTables } from "@/lib/cadastros/load";
import {
  recordLotStatusChange,
  softDeleteDevelopment,
  softDeleteLot,
  upsertDevelopment,
  upsertLot,
  upsertLotsBatch,
  upsertPaymentPlan,
} from "@/lib/cadastros/empreendimentos";
import {
  ensurePapelComprador,
  registrarBaixaParcela,
  upsertBankSlip,
  upsertComissao,
  upsertContractSale,
  upsertInstallment,
} from "@/lib/cadastros/venda";
import {
  newCadastroId,
  upsertCartorio,
  upsertIndiceCotacao,
} from "@/lib/cadastros/repo";

function uid(prefix: string) {
  return newCadastroId() || `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function nowLabel() {
  return new Date().toLocaleString("pt-BR");
}

type CarteiraApi = {
  state: CarteiraState;
  ready: boolean;
  reset: () => void;
  addDevelopment: (
    data: Omit<Development, "id" | "qtdLotes"> & { qtdLotes?: number }
  ) => Development;
  updateDevelopment: (id: string, patch: Partial<Development>) => void;
  /** Remove empreendimento e lotes sem contrato ativo. Retorna motivo se bloqueado. */
  removeDevelopment: (id: string) => { ok: boolean; reason?: string };
  /** Remove lote se não houver contrato vinculado / status vendido. */
  removeLot: (id: string) => { ok: boolean; reason?: string };
  massGenerateLots: (input: {
    developmentId: string;
    quadra: string;
    qtd: number;
    area: number;
    valor: number;
  }) => number;
  importLots: (
    developmentId: string,
    rows: {
      quadra: string;
      lote: string;
      area: number;
      precoVista: number;
      situacao: LotStatus;
      frente?: string;
      fundo?: string;
      direita?: string;
      esquerda?: string;
      matricula?: string;
    }[]
  ) => { created: number; updated: number };
  updateLot: (id: string, patch: Partial<Lot>) => void;
  changeLotStatus: (
    ids: string[],
    status: LotStatus,
    motivo: string,
    opts?: { validadeReservaDias?: number; reservaExpiraEm?: string }
  ) => void;
  /** Libera lotes reservados com reservaExpiraEm vencida. */
  liberarReservasVencidas: (hojeIso?: string) => number;
  saldoDevedor: (contractId: string) => number;
  refreshEncargos: (consulta?: string) => void;
  baixarParcela: (installmentId: string) => void;
  estornarParcela: (installmentId: string) => void;
  gerarBoletosMes: () => number;
  /** Emite boleto de uma parcela específica (dialog Novo boleto). */
  emitirBoletoParcela: (installmentId: string) => BankSlip | null;
  gerarRemessa: () => { qtd: number; arquivo?: { nome: string; conteudo: string } };
  /** H23 — se `nossoNumeros` vier do .ret, baixa só esses; senão todos em remessa. */
  processarRetorno: (nossoNumeros?: string[]) => number;
  aplicarReajuste: (
    fator: number,
    indice: string,
    opts?: { mesBase?: number; gerarResiduo?: boolean }
  ) => number;
  desfazerUltimoReajuste: () => boolean;
  updateReceiptParams: (patch: Partial<ReceiptParams>) => void;
  registrarOperacao: (
    contractId: string,
    tipo: ContractOperation["tipo"],
    detalhe: string
  ) => void;
  addContract: (data: {
    developmentId: string;
    lotId: string;
    compradorNome: string;
    compradorId?: string;
    preco: number;
    entrada: number;
    qtdParcelas: number;
    valorParcela: number;
    formaPagamento?: string;
    permutaDescricao?: string;
    paymentPlanId?: string;
    /** Índice de reajuste (padrão do sistema). */
    tipoReajuste?: string;
  }) => Contract | null;
  upsertIndexQuote: (data: {
    id?: string;
    indice: string;
    competencia: string;
    fator: number;
  }) => IndexQuote;
  removeIndexQuote: (id: string) => boolean;
  updateInstallment: (
    id: string,
    patch: Partial<{
      vencimento: string;
      valor: number;
      tipo: string;
      nossoNumero: string;
    }>
  ) => void;
  addInstallment: (input: {
    contractId: string;
    tipo: string;
    vencimento: string;
    valor: number;
  }) => boolean;
  cancelarBoleto: (installmentId: string) => boolean;
  /** C15 — cancelar boletos por id do slip. */
  cancelarBoletosPorIds: (ids: string[]) => number;
  /** H20 — recebimento e estorno no caixa. */
  receberNoCaixa: (input: {
    cliente: string;
    valor: number;
    forma: string;
    vias: 1 | 2;
    contratoNumero?: string;
  }) => CaixaMovimento | null;
  estornarCaixa: (id: string) => boolean;
  /** H12 — liberar / pagar comissão. */
  liberarComissao: (id: string) => boolean;
  pagarComissao: (id: string) => boolean;
  /** H10/H12 — registrar comissão prevista na venda. */
  addComissao: (input: {
    corretorNome: string;
    vendaRef: string;
    valorPrevisto: number;
  }) => boolean;
  /** Cadastro de plano de pagamento. */
  addPaymentPlan: (input: {
    nome: string;
    developmentId?: string;
    entradas: number;
    prestacoes: number;
    moedaRef?: string;
    moedaResiduo?: string;
    series?: string;
  }) => PaymentPlan | null;
  /** H25 — cartórios e escrituras. */
  addCartorio: (input: {
    nome: string;
    cidade: string;
    uf: string;
    contato?: string;
  }) => Cartorio | null;
  addEscritura: (input: {
    contractId: string;
    cartorioId: string;
    protocolo: string;
  }) => Escritura | null;
  setEscrituraStatus: (
    id: string,
    status: Escritura["status"]
  ) => boolean;
  /** H20 — fechar caixa do dia. */
  fecharCaixa: (quem?: string) => CaixaFechamento | null;
  /** C05 — polígono do lote na planta. */
  setLotPlantaPoligono: (
    lotId: string,
    pontos: { x: number; y: number }[]
  ) => boolean;
  /** Trava lote durante venda em andamento (mostra vendedor). */
  lockLotForSale: (
    lotId: string,
    vendedor: { userId: string; nome: string }
  ) => { ok: boolean; reason?: string };
  unlockLotForSale: (lotId: string) => boolean;
  unlockLotsForSale: (lotIds: string[]) => number;
};

const Ctx = createContext<CarteiraApi | null>(null);

export function CarteiraStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CarteiraState>(() => unifiedCarteiraSeed());
  const [ready, setReady] = useState(false);

  useStorePersist({
    storeKey: "carteira",
    ready,
    setReady,
    state,
    setState,
    seed: unifiedCarteiraSeed,
    merge: (seed, saved) => {
      const s = saved as CarteiraState;
      const byId = new Map(seed.developments.map((d) => [d.id, d]));
      const byNome = new Map(
        seed.developments.map((d) => [d.nome.trim().toLowerCase(), d])
      );
      return {
        ...seed,
        ...s,
        developments: (s.developments ?? seed.developments).map((d) => {
          if (d.empresaId) return d;
          const fromSeed =
            byId.get(d.id) ?? byNome.get(d.nome.trim().toLowerCase());
          return {
            ...d,
            empresaId: fromSeed?.empresaId ?? DEMO_ORG_ID,
          };
        }),
        receiptParams: {
          ...seed.receiptParams,
          ...s.receiptParams,
        },
        adjustments: (s.adjustments ?? []).map((a) => ({
          ...a,
          residuosGerados: a.residuosGerados ?? 0,
          residuoIds: a.residuoIds ?? [],
        })),
      };
    },
    loadTables: loadCarteiraCadastrosFromTables,
    // Emp/lote/contrato/boleto em tabelas; remessa/reajuste/escritura ainda snapshot
    sourceOfTruth: "snapshot",
  });

  const saldoDevedor = useCallback(
    (contractId: string) =>
      state.installments
        .filter(
          (p) =>
            p.contractId === contractId &&
            p.status !== "paga" &&
            p.status !== "cancelada"
        )
        .reduce(
          (a, p) =>
            a + p.valor + p.juros + p.multa + p.correcao + p.despesaBancaria - p.desconto,
          0
        ),
    [state.installments]
  );

  const api = useMemo<CarteiraApi>(() => {
    return {
      state,
      ready,
      reset: () => {
        if (!isDemoToolsAllowed()) return;
        const next = unifiedCarteiraSeed();
        setState(next);
        void saveSnapshot("carteira", next, DEMO_ORG_ID);
      },
      addDevelopment: (data) => {
        const dev: Development = {
          ...data,
          id: uid("dev"),
          qtdLotes: data.qtdLotes ?? 0,
        };
        setState((s) => ({
          ...s,
          developments: [dev, ...s.developments],
        }));
        void upsertDevelopment(dev);
        return dev;
      },
      updateDevelopment: (id, patch) => {
        let next: Development | undefined;
        setState((s) => ({
          ...s,
          developments: s.developments.map((d) => {
            if (d.id !== id) return d;
            next = { ...d, ...patch };
            return next;
          }),
        }));
        if (next) void upsertDevelopment(next);
      },
      removeDevelopment: (id) => {
        const active = state.contracts.some(
          (c) =>
            c.developmentId === id &&
            (c.status === "ativo" || c.status === "renegociado")
        );
        if (active) {
          return {
            ok: false,
            reason: "Há contratos ativos neste empreendimento",
          };
        }
        setState((s) => ({
          ...s,
          developments: s.developments.filter((d) => d.id !== id),
          lots: s.lots.filter((l) => l.developmentId !== id),
          paymentPlans: s.paymentPlans.filter((p) => p.developmentId !== id),
          priceTables: s.priceTables.filter((t) => t.developmentId !== id),
        }));
        void softDeleteDevelopment(id);
        return { ok: true };
      },
      removeLot: (id) => {
        const lot = state.lots.find((l) => l.id === id);
        if (!lot) return { ok: false, reason: "Lote não encontrado" };
        if (
          lot.status === "vendido" ||
          lot.status === "quitado" ||
          lot.status === "escritura"
        ) {
          return {
            ok: false,
            reason: `Lote ${lot.status} não pode ser excluído`,
          };
        }
        if (
          lot.contractId ||
          state.contracts.some(
            (c) => c.lotId === id && c.status !== "cancelado"
          )
        ) {
          return {
            ok: false,
            reason: "Lote vinculado a contrato",
          };
        }
        setState((s) => ({
          ...s,
          lots: s.lots.filter((l) => l.id !== id),
          developments: s.developments.map((d) =>
            d.id === lot.developmentId
              ? {
                  ...d,
                  qtdLotes: Math.max(
                    0,
                    s.lots.filter(
                      (l) => l.developmentId === d.id && l.id !== id
                    ).length
                  ),
                }
              : d
          ),
        }));
        void softDeleteLot(id);
        return { ok: true };
      },
      massGenerateLots: ({ developmentId, quadra, qtd, area, valor }) => {
        const emp = state.developments.find((d) => d.id === developmentId);
        if (!emp) return 0;
        const existing = state.lots.filter(
          (l) => l.developmentId === developmentId && l.quadra === quadra
        ).length;
        const created: Lot[] = [];
        for (let i = 1; i <= qtd; i++) {
          const n = String(existing + i).padStart(2, "0");
          created.push({
            id: uid("lot"),
            developmentId,
            empNome: emp.nome,
            quadra,
            lote: n,
            area,
            padrao: "Padrão",
            custo: Math.round(valor * 0.22),
            valor,
            valorM2: Math.round((valor / area) * 100) / 100,
            status: "disponivel",
            bloqueiaVenda: false,
            bloqueiaFinanceiro: false,
          });
        }
        setState((s) => ({
          ...s,
          lots: [...created, ...s.lots],
          developments: s.developments.map((d) =>
            d.id === developmentId
              ? { ...d, qtdLotes: d.qtdLotes + created.length }
              : d
          ),
        }));
        void upsertLotsBatch(created);
        return created.length;
      },
      importLots: (developmentId, rows) => {
        const emp = state.developments.find((d) => d.id === developmentId);
        if (!emp || !rows.length) return { created: 0, updated: 0 };
        let created = 0;
        let updated = 0;
        const touched: Lot[] = [];
        setState((s) => {
          const lots = [...s.lots];
          for (const r of rows) {
            const idx = lots.findIndex(
              (l) =>
                l.developmentId === developmentId &&
                l.quadra === r.quadra &&
                l.lote === r.lote
            );
            const valorM2 =
              r.area > 0
                ? Math.round((r.precoVista / r.area) * 100) / 100
                : 0;
            if (idx >= 0) {
              lots[idx] = {
                ...lots[idx],
                area: r.area,
                valor: r.precoVista,
                valorM2,
                status: r.situacao,
                frente: r.frente,
                fundo: r.fundo,
                direita: r.direita,
                esquerda: r.esquerda,
                matricula: r.matricula,
              };
              touched.push(lots[idx]);
              updated += 1;
            } else {
              const row: Lot = {
                id: uid("lot"),
                developmentId,
                empNome: emp.nome,
                quadra: r.quadra,
                lote: r.lote,
                area: r.area,
                padrao: "Padrão",
                custo: Math.round(r.precoVista * 0.22),
                valor: r.precoVista,
                valorM2,
                status: r.situacao,
                bloqueiaVenda:
                  r.situacao !== "disponivel" && r.situacao !== "reservado",
                bloqueiaFinanceiro: false,
                frente: r.frente,
                fundo: r.fundo,
                direita: r.direita,
                esquerda: r.esquerda,
                matricula: r.matricula,
              };
              lots.unshift(row);
              touched.push(row);
              created += 1;
            }
          }
          return {
            ...s,
            lots,
            developments: s.developments.map((d) =>
              d.id === developmentId
                ? {
                    ...d,
                    qtdLotes: lots.filter((l) => l.developmentId === d.id)
                      .length,
                  }
                : d
            ),
          };
        });
        void upsertLotsBatch(touched);
        return { created, updated };
      },
      updateLot: (id, patch) => {
        let next: Lot | undefined;
        setState((s) => ({
          ...s,
          lots: s.lots.map((l) => {
            if (l.id !== id) return l;
            next = { ...l, ...patch };
            return next;
          }),
        }));
        if (next) void upsertLot(next);
      },
      changeLotStatus: (ids, status, motivo, opts) => {
        const changes: { id: string; de: LotStatus; para: LotStatus }[] = [];
        const after: Lot[] = [];
        setState((s) => {
          const history = [...s.lotHistory];
          const today = todayIso();
          const lots = s.lots.map((l) => {
            if (!ids.includes(l.id)) return l;
            history.unshift({
              id: uid("lh"),
              lotId: l.id,
              de: l.status,
              para: status,
              motivo,
              quando: today,
            });
            changes.push({ id: l.id, de: l.status, para: status });
            const clearTrava =
              status === "vendido" ||
              status === "quitado" ||
              status === "escritura" ||
              status === "disponivel";
            let reservaExpiraEm = l.reservaExpiraEm;
            if (status === "reservado") {
              reservaExpiraEm =
                opts?.reservaExpiraEm ??
                (opts?.validadeReservaDias != null
                  ? (() => {
                      const d = new Date(`${today}T12:00:00`);
                      d.setDate(
                        d.getDate() +
                          Math.max(1, Math.floor(opts.validadeReservaDias!))
                      );
                      return d.toISOString().slice(0, 10);
                    })()
                  : reservaExpiraEm);
            } else {
              reservaExpiraEm = undefined;
            }
            return {
              ...l,
              status,
              reservaExpiraEm,
              bloqueiaVenda:
                status === "vendido" ||
                status === "reservado" ||
                status === "quitado" ||
                status === "escritura" ||
                status === "advogado" ||
                status === "caucionado" ||
                status === "invadido" ||
                status === "juridico",
              bloqueiaFinanceiro:
                status === "advogado" ||
                status === "caucionado" ||
                status === "invadido" ||
                status === "juridico",
              ...(clearTrava
                ? {
                    vendaEmAndamento: undefined,
                    vendedorUserId: undefined,
                    vendedorNome: undefined,
                    vendaTravadaEm: undefined,
                  }
                : {}),
            };
          });
          after.push(...lots.filter((l) => ids.includes(l.id)));
          return { ...s, lots, lotHistory: history.slice(0, 80) };
        });
        void upsertLotsBatch(after);
        for (const c of changes) {
          void recordLotStatusChange(c.id, c.de, c.para, motivo);
        }
      },
      liberarReservasVencidas: (hojeIso = todayIso()) => {
        let count = 0;
        setState((s) => {
          const history = [...s.lotHistory];
          const lots = s.lots.map((l) => {
            if (
              l.status !== "reservado" ||
              !l.reservaExpiraEm ||
              l.reservaExpiraEm.slice(0, 10) >= hojeIso.slice(0, 10)
            ) {
              return l;
            }
            count += 1;
            history.unshift({
              id: uid("lh"),
              lotId: l.id,
              de: l.status,
              para: "disponivel",
              motivo: "Reserva vencida (regra de validade)",
              quando: hojeIso,
            });
            return {
              ...l,
              status: "disponivel" as const,
              reservaExpiraEm: undefined,
              bloqueiaVenda: false,
              vendaEmAndamento: undefined,
              vendedorUserId: undefined,
              vendedorNome: undefined,
              vendaTravadaEm: undefined,
            };
          });
          if (!count) return s;
          return { ...s, lots, lotHistory: history.slice(0, 80) };
        });
        return count;
      },
      saldoDevedor,
      refreshEncargos: (consulta = todayIso()) => {
        setState((s) => {
          let changed = false;
          const installments = s.installments.map((p) => {
            if (p.status === "paga" || p.status === "cancelada") return p;
            const ct = s.contracts.find((c) => c.id === p.contractId);
            const r = resolveInstallmentStatus({
              status: p.status,
              valor: p.valor,
              vencimento: p.vencimento,
              consulta,
              taxaMoraMes: ct?.taxaMoraMes ?? 0.01,
              taxaMulta: ct?.multaPct ?? 0.02,
              diasTolerancia: ct?.diasTolerancia ?? 0,
            });
            if (
              p.juros === r.juros &&
              p.multa === r.multa &&
              p.status === r.status
            ) {
              return p;
            }
            changed = true;
            return {
              ...p,
              juros: r.juros,
              multa: r.multa,
              status: r.status,
            };
          });
          if (!changed) return s;
          return {
            ...s,
            installments,
            cards: s.cards.map((card) => {
              if (!card.contractId) return card;
              const atrasada = installments.some(
                (p) =>
                  p.contractId === card.contractId && p.status === "vencida"
              );
              if (atrasada && card.coluna === "carteira_em_dia") {
                return { ...card, coluna: "cobranca" as const };
              }
              return card;
            }),
          };
        });
      },
      baixarParcela: (installmentId) => {
        let paid: Installment | undefined;
        let total = 0;
        let slips: BankSlip[] = [];
        setState((s) => {
          const parc = s.installments.find((p) => p.id === installmentId);
          if (!parc || parc.status === "paga") return s;
          total =
            parc.valor +
            parc.juros +
            parc.multa +
            parc.correcao +
            parc.despesaBancaria -
            parc.desconto;
          paid = {
            ...parc,
            status: "paga",
            pagoEm: todayIso(),
            juros: 0,
            multa: 0,
          };
          slips = s.bankSlips
            .filter((b) => b.installmentId === installmentId)
            .map((b) => ({ ...b, status: "pago" as const }));
          return {
            ...s,
            caixaSaldo: s.caixaSaldo + total,
            installments: s.installments.map((p) =>
              p.id === installmentId ? paid! : p
            ),
            bankSlips: s.bankSlips.map((b) =>
              b.installmentId === installmentId
                ? { ...b, status: "pago" as const }
                : b
            ),
            cards: s.cards.map((c) =>
              c.contractId === parc.contractId && c.coluna === "cobranca"
                ? { ...c, coluna: "carteira_em_dia" as const }
                : c
            ),
          };
        });
        if (paid) {
          void registrarBaixaParcela({
            installment: paid,
            valor: total,
            cliente: paid.compradorNome,
          });
          for (const b of slips) void upsertBankSlip(b);
        }
      },
      estornarParcela: (installmentId) => {
        setState((s) => {
          const parc = s.installments.find((p) => p.id === installmentId);
          if (!parc || parc.status !== "paga") return s;
          return {
            ...s,
            caixaSaldo: Math.max(0, s.caixaSaldo - parc.valor),
            installments: s.installments.map((p) =>
              p.id === installmentId
                ? { ...p, status: "em_aberto" as const, pagoEm: undefined }
                : p
            ),
            bankSlips: s.bankSlips.map((b) =>
              b.installmentId === installmentId
                ? { ...b, status: "registrado" as const }
                : b
            ),
          };
        });
      },
      gerarBoletosMes: () => {
        let n = 0;
        const criados: BankSlip[] = [];
        setState((s) => {
          const novos: BankSlip[] = [];
          for (const p of s.installments) {
            if (p.status !== "em_aberto" && p.status !== "vencida") continue;
            if (s.bankSlips.some((b) => b.installmentId === p.id && b.status !== "cancelado"))
              continue;
            const ct = s.contracts.find((c) => c.id === p.contractId);
            if (!ct?.emiteBoleto) continue;
            const lot = s.lots.find((l) => l.id === ct.lotId);
            if (lot?.bloqueiaFinanceiro) continue;
            n += 1;
            const nosso = `${ct.numero}${String(p.n).padStart(3, "0")}`;
            novos.push({
              id: uid("bol"),
              installmentId: p.id,
              contractId: ct.id,
              contratoNumero: ct.numero,
              nossoNumero: nosso,
              banco: "341",
              valor: p.valor + p.juros + p.multa,
              vencimento: p.vencimento,
              status: "gerado",
            });
          }
          criados.push(...novos);
          return {
            ...s,
            bankSlips: [...novos, ...s.bankSlips],
            installments: s.installments.map((p) => {
              const b = novos.find((x) => x.installmentId === p.id);
              return b ? { ...p, nossoNumero: b.nossoNumero } : p;
            }),
          };
        });
        for (const b of criados) void upsertBankSlip(b);
        return n;
      },
      emitirBoletoParcela: (installmentId) => {
        const p = state.installments.find((x) => x.id === installmentId);
        if (!p || (p.status !== "em_aberto" && p.status !== "vencida")) {
          return null;
        }
        if (
          state.bankSlips.some(
            (b) => b.installmentId === p.id && b.status !== "cancelado"
          )
        ) {
          return null;
        }
        const ct = state.contracts.find((c) => c.id === p.contractId);
        if (!ct?.emiteBoleto || ct.status === "cancelado") return null;
        const lot = state.lots.find((l) => l.id === ct.lotId);
        if (lot?.bloqueiaFinanceiro) return null;
        const slip: BankSlip = {
          id: uid("bol"),
          installmentId: p.id,
          contractId: ct.id,
          contratoNumero: ct.numero,
          nossoNumero: `${ct.numero}${String(p.n).padStart(3, "0")}`,
          banco: "341",
          valor: p.valor + p.juros + p.multa,
          vencimento: p.vencimento,
          status: "gerado",
        };
        setState((s) => ({
          ...s,
          bankSlips: [slip, ...s.bankSlips],
          installments: s.installments.map((x) =>
            x.id === p.id ? { ...x, nossoNumero: slip.nossoNumero } : x
          ),
        }));
        void upsertBankSlip(slip);
        return slip;
      },
      gerarRemessa: () => {
        let qtd = 0;
        let arquivo: { nome: string; conteudo: string } | undefined;
        setState((s) => {
          const alvos = s.bankSlips.filter((b) => b.status === "gerado");
          qtd = alvos.length;
          if (!qtd) return s;
          const remId = uid("rem");
          const nome = `CNAB-341-${todayIso().replace(/-/g, "")}.rem`;
          const conteudo = buildCnab400Remessa(
            alvos.map((b) => {
              const parc = s.installments.find((i) => i.id === b.installmentId);
              return {
                nossoNumero: b.nossoNumero,
                vencimento: b.vencimento,
                valor: b.valor,
                contratoNumero: b.contratoNumero,
                sacadoNome: parc?.compradorNome,
              };
            })
          );
          arquivo = { nome, conteudo };
          return {
            ...s,
            remittances: [
              {
                id: remId,
                nome,
                criadoEm: nowLabel(),
                qtd,
                status: "gerada",
                conteudo,
              },
              ...s.remittances,
            ],
            bankSlips: s.bankSlips.map((b) =>
              alvos.some((a) => a.id === b.id)
                ? { ...b, status: "remessa" as const, remessaId: remId }
                : b
            ),
          };
        });
        return { qtd, arquivo };
      },
      processarRetorno: (nossoNumeros) => {
        let qtd = 0;
        setState((s) => {
          const filterNn = nossoNumeros?.length
            ? new Set(
                nossoNumeros.map((n) => n.replace(/\D/g, "").replace(/^0+/, ""))
              )
            : null;
          const alvos = s.bankSlips.filter((b) => {
            if (b.status !== "remessa") return false;
            if (!filterNn) return true;
            const nn = b.nossoNumero.replace(/\D/g, "").replace(/^0+/, "");
            return filterNn.has(nn);
          });
          qtd = alvos.length;
          if (!qtd) return s;
          const alvoIds = new Set(alvos.map((b) => b.id));
          let caixa = s.caixaSaldo;
          const paidInst = new Set<string>();
          for (const b of alvos) {
            const p = s.installments.find((i) => i.id === b.installmentId);
            if (p && p.status !== "paga") {
              caixa += b.valor;
              paidInst.add(p.id);
            }
          }
          return {
            ...s,
            caixaSaldo: caixa,
            bankSlips: s.bankSlips.map((b) =>
              alvoIds.has(b.id) ? { ...b, status: "pago" as const } : b
            ),
            remittances: s.remittances.map((r) =>
              r.status === "gerada" ? { ...r, status: "processada" as const } : r
            ),
            installments: s.installments.map((p) =>
              paidInst.has(p.id)
                ? { ...p, status: "paga" as const, pagoEm: todayIso(), juros: 0, multa: 0 }
                : p
            ),
          };
        });
        return qtd;
      },
      aplicarReajuste: (fator, indice, opts) => {
        let qtd = 0;
        setState((s) => {
          const mesBase = opts?.mesBase ?? new Date().getMonth() + 1;
          const gerarResiduo = opts?.gerarResiduo ?? true;
          const { atualizadas, qtd: n, residuos } = aplicarFatorReajuste(
            s.installments,
            fator,
            { gerarResiduo }
          );
          qtd = n;
          const touched = new Set(
            atualizadas
              .filter((p) => p.status !== "paga" && p.status !== "cancelada")
              .map((p) => p.contractId)
          );
          const extras: Installment[] = residuos.map((r) => {
            const ct = s.contracts.find((c) => c.id === r.contractId);
            const maxN = Math.max(
              0,
              ...atualizadas
                .filter((p) => p.contractId === r.contractId)
                .map((p) => p.n)
            );
            return {
              id: uid("par"),
              contractId: r.contractId,
              contratoNumero: ct?.numero ?? r.contractId,
              compradorNome: ct?.compradorNome ?? "",
              tipo: "Resíduo",
              n: maxN + 1,
              vencimento: todayIso(),
              valor: r.valor,
              juros: 0,
              multa: 0,
              correcao: 0,
              despesaBancaria: 0,
              desconto: 0,
              status: "em_aberto" as const,
            };
          });
          return {
            ...s,
            installments: [...atualizadas, ...extras],
            contracts: s.contracts.map((c) =>
              touched.has(c.id) ? { ...c, mesBase, tipoReajuste: indice } : c
            ),
            adjustments: [
              {
                id: uid("adj"),
                indice,
                fator,
                mesBase,
                ano: new Date().getFullYear(),
                qtdParcelas: n,
                residuosGerados: extras.length,
                residuoIds: extras.map((e) => e.id),
                criadoEm: nowLabel(),
                desfeito: false,
              },
              ...s.adjustments,
            ],
          };
        });
        return qtd;
      },
      desfazerUltimoReajuste: () => {
        const last = state.adjustments.find((a) => !a.desfeito);
        if (!last || last.fator === 0) return false;
        const inv = 1 / last.fator;
        const drop = new Set(last.residuoIds ?? []);
        setState((s) => {
          const semResiduos = s.installments.filter((p) => !drop.has(p.id));
          const { atualizadas } = aplicarFatorReajuste(semResiduos, inv);
          return {
            ...s,
            installments: atualizadas,
            adjustments: s.adjustments.map((a) =>
              a.id === last.id ? { ...a, desfeito: true } : a
            ),
          };
        });
        return true;
      },
      updateReceiptParams: (patch) => {
        setState((s) => ({
          ...s,
          receiptParams: { ...s.receiptParams, ...patch },
        }));
      },
      registrarOperacao: (contractId, tipo, detalhe) => {
        setState((s) => {
          let lots = s.lots;
          let contracts = s.contracts;
          let cards = s.cards;
          if (tipo === "retomada" || tipo === "distrato") {
            const ct = s.contracts.find((c) => c.id === contractId);
            if (ct) {
              contracts = contracts.map((c) =>
                c.id === contractId ? { ...c, status: "cancelado" as const } : c
              );
              lots = lots.map((l) =>
                l.id === ct.lotId
                  ? {
                      ...l,
                      status: "disponivel" as const,
                      bloqueiaVenda: false,
                      compradorNome: undefined,
                      contractId: undefined,
                    }
                  : l
              );
              cards = cards.map((c) =>
                c.contractId === contractId
                  ? { ...c, coluna: "retomado" as const }
                  : c
              );
            }
          }
          return {
            ...s,
            lots,
            contracts,
            cards,
            operations: [
              {
                id: uid("op"),
                contractId,
                tipo,
                quando: nowLabel(),
                detalhe,
                desfeita: false,
              },
              ...s.operations,
            ],
          };
        });
      },
      upsertIndexQuote: ({ id, indice, competencia, fator }) => {
        const quote: IndexQuote = {
          id: id || uid("ix"),
          indice: indice.trim().toUpperCase(),
          competencia: competencia.trim(),
          fator: Number(fator) || 1,
        };
        setState((s) => {
          const exists = s.indices.some((q) => q.id === quote.id);
          return {
            ...s,
            indices: exists
              ? s.indices.map((q) => (q.id === quote.id ? quote : q))
              : [quote, ...s.indices],
          };
        });
        void upsertIndiceCotacao(quote);
        return quote;
      },
      removeIndexQuote: (id) => {
        let ok = false;
        setState((s) => {
          if (!s.indices.some((q) => q.id === id)) return s;
          ok = true;
          return { ...s, indices: s.indices.filter((q) => q.id !== id) };
        });
        return ok;
      },
      addContract: ({
        developmentId,
        lotId,
        compradorNome,
        compradorId,
        preco,
        entrada,
        qtdParcelas,
        valorParcela,
        formaPagamento,
        permutaDescricao,
        paymentPlanId,
        tipoReajuste,
      }) => {
        const emp = state.developments.find((d) => d.id === developmentId);
        const lot = state.lots.find((l) => l.id === lotId);
        if (!emp || !lot) return null;
        const livre =
          lot.status === "disponivel" && !lot.bloqueiaVenda;
        const minhaTrava =
          lot.vendaEmAndamento &&
          (lot.status === "reservado" || lot.status === "disponivel");
        if (!livre && !minhaTrava) return null;
        if (
          formaPagamento === "permuta" &&
          !(permutaDescricao && permutaDescricao.trim())
        ) {
          return null;
        }
        const numero = String(
          1000 + state.contracts.length + 1
        );
        const id = uid("ct");
        const contract: Contract = {
          id,
          numero,
          developmentId,
          lotId,
          empNome: emp.nome,
          quadra: lot.quadra,
          lote: lot.lote,
          compradorId: compradorId || uid("p"),
          compradorNome,
          preco,
          status: "ativo",
          dataContrato: todayIso(),
          dataPrimeiraParcela: todayIso(),
          multaPct: emp.taxaMulta,
          taxaMoraMes: emp.taxaMoraMes,
          diasTolerancia: emp.diasMora,
          descontoPontualidadePct: 0,
          diaLimiteDesconto: 5,
          emiteBoleto: formaPagamento !== "permuta",
          tipoReajuste: (tipoReajuste || "IGPM").trim().toUpperCase(),
          mesBase: new Date().getMonth() + 1,
          formaPagamento: formaPagamento || "plano",
          permutaDescricao:
            formaPagamento === "permuta"
              ? permutaDescricao?.trim()
              : undefined,
          paymentPlanId,
        };
        const pars: Installment[] = [];
        if (entrada > 0) {
          pars.push({
            id: uid("par"),
            contractId: id,
            contratoNumero: numero,
            compradorNome,
            tipo: "Entrada",
            n: 1,
            vencimento: todayIso(),
            valor: entrada,
            juros: 0,
            multa: 0,
            correcao: 0,
            despesaBancaria: 0,
            desconto: 0,
            status: "em_aberto",
          });
        }
        for (let i = 0; i < qtdParcelas; i++) {
          const d = new Date();
          d.setMonth(d.getMonth() + i + 1);
          pars.push({
            id: uid("par"),
            contractId: id,
            contratoNumero: numero,
            compradorNome,
            tipo: "Prestação",
            n: pars.length + 1,
            vencimento: d.toISOString().slice(0, 10),
            valor: valorParcela,
            juros: 0,
            multa: 0,
            correcao: 0,
            despesaBancaria: 0,
            desconto: 0,
            status: "em_aberto",
          });
        }
        let soldLot: Lot | undefined;
        setState((s) => {
          const lots = s.lots.map((l) => {
            if (l.id !== lotId) return l;
            soldLot = {
              ...l,
              status: "vendido" as const,
              bloqueiaVenda: true,
              compradorNome,
              contractId: id,
            };
            return soldLot;
          });
          return {
            ...s,
            contracts: [contract, ...s.contracts],
            installments: [...pars, ...s.installments],
            lots,
            cards: [
              {
                id: uid("card"),
                contractId: id,
                lotId,
                pessoaNome: compradorNome,
                empNome: emp.nome,
                coluna: "contrato",
              },
              ...s.cards,
            ],
          };
        });
        if (soldLot) {
          void upsertLot(soldLot);
          void recordLotStatusChange(lotId, lot.status, "vendido", "Venda");
        }
        void upsertContractSale(contract, pars);
        if (compradorId) void ensurePapelComprador(compradorId);
        return contract;
      },
      updateInstallment: (id, patch) => {
        let next: Installment | undefined;
        setState((s) => ({
          ...s,
          installments: s.installments.map((p) => {
            if (p.id !== id) return p;
            next = { ...p, ...patch };
            return next;
          }),
        }));
        if (next) void upsertInstallment(next);
      },
      addInstallment: ({ contractId, tipo, vencimento, valor }) => {
        const ct = state.contracts.find((c) => c.id === contractId);
        if (!ct || valor <= 0) return false;
        const n =
          state.installments.filter((p) => p.contractId === contractId)
            .length + 1;
        const row: Installment = {
          id: uid("par"),
          contractId,
          contratoNumero: ct.numero,
          compradorNome: ct.compradorNome,
          tipo,
          n,
          vencimento,
          valor,
          juros: 0,
          multa: 0,
          correcao: 0,
          despesaBancaria: 0,
          desconto: 0,
          status: "em_aberto",
        };
        setState((s) => ({
          ...s,
          installments: [row, ...s.installments],
        }));
        void upsertInstallment(row);
        return true;
      },
      cancelarBoleto: (installmentId) => {
        let ok = false;
        setState((s) => {
          const has = s.bankSlips.some(
            (b) =>
              b.installmentId === installmentId && b.status !== "cancelado"
          );
          if (!has) return s;
          ok = true;
          return {
            ...s,
            bankSlips: s.bankSlips.map((b) =>
              b.installmentId === installmentId && b.status !== "cancelado"
                ? { ...b, status: "cancelado" as const }
                : b
            ),
          };
        });
        return ok;
      },
      cancelarBoletosPorIds: (ids) => {
        const set = new Set(ids);
        let n = 0;
        setState((s) => {
          n = s.bankSlips.filter(
            (b) => set.has(b.id) && b.status !== "cancelado"
          ).length;
          if (!n) return s;
          return {
            ...s,
            bankSlips: s.bankSlips.map((b) =>
              set.has(b.id) && b.status !== "cancelado"
                ? { ...b, status: "cancelado" as const }
                : b
            ),
          };
        });
        return n;
      },
      receberNoCaixa: (input) => {
        if (!input.cliente.trim() || input.valor <= 0) return null;
        const mov: CaixaMovimento = {
          id: uid("cx"),
          data: todayIso(),
          cliente: input.cliente.trim(),
          valor: Math.round(input.valor * 100) / 100,
          forma: input.forma,
          autenticacao: `AUTH-${Date.now().toString(36).toUpperCase()}`,
          vias: input.vias,
          contratoNumero: input.contratoNumero,
        };
        setState((s) => ({
          ...s,
          caixa: [mov, ...s.caixa],
          caixaSaldo: Math.round((s.caixaSaldo + mov.valor) * 100) / 100,
        }));
        return mov;
      },
      estornarCaixa: (id) => {
        let ok = false;
        setState((s) => {
          const mov = s.caixa.find((m) => m.id === id && !m.estornado);
          if (!mov) return s;
          ok = true;
          return {
            ...s,
            caixa: s.caixa.map((m) =>
              m.id === id ? { ...m, estornado: true } : m
            ),
            caixaSaldo: Math.max(
              0,
              Math.round((s.caixaSaldo - mov.valor) * 100) / 100
            ),
          };
        });
        return ok;
      },
      addComissao: ({ corretorNome, vendaRef, valorPrevisto }) => {
        if (!corretorNome.trim() || valorPrevisto <= 0) return false;
        const row = {
          id: uid("com"),
          corretorNome: corretorNome.trim(),
          vendaRef,
          valorPrevisto: Math.round(valorPrevisto * 100) / 100,
          valorLiberado: 0,
          valorPago: 0,
          status: "prevista" as const,
        };
        setState((s) => ({
          ...s,
          comissoes: [row, ...s.comissoes],
        }));
        void upsertComissao(row);
        return true;
      },
      liberarComissao: (id) => {
        let ok = false;
        let row: (typeof state.comissoes)[number] | undefined;
        setState((s) => {
          const c = s.comissoes.find((x) => x.id === id);
          if (!c || c.status === "paga") return s;
          ok = true;
          row = {
            ...c,
            status: "liberada",
            valorLiberado: c.valorPrevisto,
          };
          return {
            ...s,
            comissoes: s.comissoes.map((x) => (x.id === id ? row! : x)),
          };
        });
        if (row) void upsertComissao(row);
        return ok;
      },
      pagarComissao: (id) => {
        let ok = false;
        let row: (typeof state.comissoes)[number] | undefined;
        setState((s) => {
          const c = s.comissoes.find((x) => x.id === id);
          if (!c || c.status === "paga") return s;
          const valor = c.valorLiberado || c.valorPrevisto;
          ok = true;
          row = {
            ...c,
            status: "paga",
            valorLiberado: valor,
            valorPago: valor,
          };
          return {
            ...s,
            comissoes: s.comissoes.map((x) => (x.id === id ? row! : x)),
            caixaSaldo: Math.max(
              0,
              Math.round((s.caixaSaldo - valor) * 100) / 100
            ),
          };
        });
        if (row) void upsertComissao(row);
        return ok;
      },
      addPaymentPlan: (input) => {
        if (!input.nome.trim()) return null;
        const plan: PaymentPlan = {
          id: uid("pp"),
          nome: input.nome.trim(),
          developmentId: input.developmentId || undefined,
          entradas: Math.max(0, Math.floor(input.entradas)),
          prestacoes: Math.max(1, Math.floor(input.prestacoes)),
          moedaRef: input.moedaRef?.trim() || "BRL",
          moedaResiduo: input.moedaResiduo?.trim() || "BRL",
          dataBase: todayIso(),
          series: input.series?.trim() || "mensal",
          ativo: true,
        };
        setState((s) => ({
          ...s,
          paymentPlans: [plan, ...s.paymentPlans],
        }));
        void upsertPaymentPlan(plan);
        return plan;
      },
      addCartorio: (input) => {
        if (!input.nome.trim() || !input.cidade.trim() || !input.uf.trim()) {
          return null;
        }
        const c: Cartorio = {
          id: uid("crt"),
          nome: input.nome.trim(),
          cidade: input.cidade.trim(),
          uf: input.uf.trim().toUpperCase().slice(0, 2),
          contato: input.contato?.trim() || undefined,
        };
        setState((s) => ({ ...s, cartorios: [c, ...s.cartorios] }));
        void upsertCartorio(c);
        return c;
      },
      addEscritura: (input) => {
        if (
          !input.contractId ||
          !input.cartorioId ||
          !input.protocolo.trim()
        ) {
          return null;
        }
        const e: Escritura = {
          id: uid("esc"),
          contractId: input.contractId,
          cartorioId: input.cartorioId,
          protocolo: input.protocolo.trim(),
          status: "em_andamento",
          data: todayIso(),
        };
        setState((s) => ({ ...s, escrituras: [e, ...s.escrituras] }));
        return e;
      },
      setEscrituraStatus: (id, status) => {
        let ok = false;
        setState((s) => {
          if (!s.escrituras.some((e) => e.id === id)) return s;
          ok = true;
          return {
            ...s,
            escrituras: s.escrituras.map((e) =>
              e.id === id ? { ...e, status } : e
            ),
          };
        });
        return ok;
      },
      fecharCaixa: (quem) => {
        let fech: CaixaFechamento | null = null;
        setState((s) => {
          const abertos = s.caixa.filter(
            (m) => !m.fechamentoId && !m.estornado
          );
          const estornos = s.caixa.filter(
            (m) => !m.fechamentoId && m.estornado
          );
          if (!abertos.length && !estornos.length) return s;
          const id = uid("cxf");
          const entradas = abertos.reduce((a, m) => a + m.valor, 0);
          const valorEstornos = estornos.reduce((a, m) => a + m.valor, 0);
          fech = {
            id,
            data: todayIso(),
            saldoAntes: s.caixaSaldo - entradas + valorEstornos,
            entradas: Math.round(entradas * 100) / 100,
            estornos: Math.round(valorEstornos * 100) / 100,
            saldoDepois: s.caixaSaldo,
            qtdMovimentos: abertos.length,
            quem: quem ?? "Admin Demo",
          };
          return {
            ...s,
            caixa: s.caixa.map((m) =>
              !m.fechamentoId ? { ...m, fechamentoId: id } : m
            ),
            caixaFechamentos: [fech!, ...(s.caixaFechamentos ?? [])],
          };
        });
        return fech;
      },
      setLotPlantaPoligono: (lotId, pontos) => {
        let ok = false;
        setState((s) => {
          if (!s.lots.some((l) => l.id === lotId)) return s;
          ok = true;
          return {
            ...s,
            lots: s.lots.map((l) =>
              l.id === lotId ? { ...l, plantaPoligono: pontos } : l
            ),
          };
        });
        return ok;
      },
      lockLotForSale: (lotId, vendedor) => {
        const lot = state.lots.find((l) => l.id === lotId);
        if (!lot) return { ok: false, reason: "Lote não encontrado" };
        if (
          lot.vendaEmAndamento &&
          lot.vendedorUserId &&
          lot.vendedorUserId !== vendedor.userId
        ) {
          return {
            ok: false,
            reason: `Em venda por ${lot.vendedorNome ?? "outro usuário"}`,
          };
        }
        if (
          lot.status !== "disponivel" &&
          !(lot.status === "reservado" && lot.vendaEmAndamento)
        ) {
          return { ok: false, reason: `Lote ${lot.status}` };
        }
        setState((s) => ({
          ...s,
          lots: s.lots.map((l) =>
            l.id === lotId
              ? {
                  ...l,
                  status: "reservado" as const,
                  bloqueiaVenda: true,
                  vendaEmAndamento: true,
                  vendedorUserId: vendedor.userId,
                  vendedorNome: vendedor.nome,
                  vendaTravadaEm: new Date().toISOString(),
                }
              : l
          ),
        }));
        return { ok: true };
      },
      unlockLotForSale: (lotId) => {
        let ok = false;
        setState((s) => {
          const lot = s.lots.find((l) => l.id === lotId);
          if (!lot?.vendaEmAndamento) return s;
          ok = true;
          return {
            ...s,
            lots: s.lots.map((l) =>
              l.id === lotId
                ? {
                    ...l,
                    status: "disponivel" as const,
                    bloqueiaVenda: false,
                    vendaEmAndamento: undefined,
                    vendedorUserId: undefined,
                    vendedorNome: undefined,
                    vendaTravadaEm: undefined,
                  }
                : l
            ),
          };
        });
        return ok;
      },
      unlockLotsForSale: (lotIds) => {
        let n = 0;
        setState((s) => {
          const set = new Set(lotIds);
          return {
            ...s,
            lots: s.lots.map((l) => {
              if (!set.has(l.id) || !l.vendaEmAndamento) return l;
              n += 1;
              return {
                ...l,
                status: "disponivel" as const,
                bloqueiaVenda: false,
                vendaEmAndamento: undefined,
                vendedorUserId: undefined,
                vendedorNome: undefined,
                vendaTravadaEm: undefined,
              };
            }),
          };
        });
        return n;
      },
    };
  }, [state, ready, saldoDevedor]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useCarteira() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCarteira must be used within CarteiraStoreProvider");
  return ctx;
}
