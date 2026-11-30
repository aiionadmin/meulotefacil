"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  contadoresItens,
  seedCompras,
} from "@/lib/domain/compras-seed";
import {
  dualWriteAnexo,
  dualWriteComprasConfig,
  dualWriteCotacao,
  dualWriteOrdem,
  dualWriteSolicitacao,
} from "@/lib/persist/dual-write";
import { loadComprasFromTables } from "@/lib/persist/load-from-tables";
import { useStorePersist } from "@/lib/persist/use-store-persist";
import { saveSnapshot } from "@/lib/persist/snapshots";
import { DEMO_ORG_ID } from "@/lib/persist/store-keys";
import { isDemoToolsAllowed } from "@/lib/runtime/demo-mode";
import type {
  CentroCusto,
  ComprasConfig,
  ComprasState,
  Cotacao,
  CotacaoStatus,
  OcAprovacao,
  OrdemCompra,
  ScStatus,
  Solicitacao,
} from "@/lib/domain/compras-types";

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

type ComprasApi = {
  state: ComprasState;
  ready: boolean;
  reset: () => void;
  contadores: typeof contadoresItens;
  addSolicitacao: (input: {
    descricao: string;
    centro: CentroCusto;
    necessidade: string;
    urgente: boolean;
    solicitante: string;
    itens: {
      descricao: string;
      unidade: string;
      quantidade: number;
      insumoId?: string;
      budgetNodeId?: string;
    }[];
  }) => Solicitacao | null;
  enviarSolicitacao: (id: string) => boolean;
  /** §5 — aprovar SC cria cotação com os mesmos itens. */
  aprovarSolicitacao: (id: string) => {
    ok: boolean;
    cotacao?: Cotacao;
  };
  recusarSolicitacao: (id: string, motivo: string) => boolean;
  marcarRecebimento: (scId: string, itemId: string, qtd: number) => boolean;
  /** E04 — comentários, arquivos e previsão. */
  addComentarioSc: (id: string, texto: string, autor?: string) => boolean;
  addArquivoSc: (id: string, nome: string) => boolean;
  setPrevisaoEntregaSc: (id: string, data: string) => boolean;
  criarCotacaoDeSc: (
    requestId: string,
    fornecedores: { fornecedor: string; email?: string; telefone?: string }[]
  ) => Cotacao | null;
  setVencedor: (
    cotacaoId: string,
    itemId: string,
    supplierId: string
  ) => { ok: boolean; ordens?: OrdemCompra[] };
  setPrecoCotacao: (
    cotacaoId: string,
    itemId: string,
    supplierId: string,
    precoUnitario: number
  ) => boolean;
  addArquivoCotacao: (
    cotacaoId: string,
    nome: string,
    supplierId?: string
  ) => boolean;
  gerarOrdensDaCotacao: (cotacaoId: string) => OrdemCompra[];
  aprovarOrdem: (id: string) => { ok: boolean; payable?: { id: string; valor: number; favorecido: string; descricao: string; centro: string } };
  negarOrdem: (id: string) => boolean;
  /** C15 — aprovar / negar OC em lote (aguardando). */
  aprovarOrdensLote: (ids: string[]) => number;
  negarOrdensLote: (ids: string[]) => number;
  marcarOcComprada: (id: string) => boolean;
  marcarOcEntregue: (id: string, parcial?: boolean) => boolean;
  updateConfig: (patch: Partial<ComprasConfig>) => void;
};

const Ctx = createContext<ComprasApi | null>(null);

export function ComprasStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ComprasState>(() => seedCompras());
  const [ready, setReady] = useState(false);

  useStorePersist({
    storeKey: "compras",
    ready,
    setReady,
    state,
    setState,
    seed: seedCompras,
    loadTables: loadComprasFromTables,
    sourceOfTruth: "tables",
  });

  const api = useMemo<ComprasApi>(
    () => ({
      state,
      ready,
      contadores: contadoresItens,
      reset: () => {
        if (!isDemoToolsAllowed()) return;
        const next = seedCompras();
        setState(next);
        void saveSnapshot("compras", next, DEMO_ORG_ID);
      },
      addSolicitacao: (input) => {
        if (!input.centro?.label) return null;
        if (!input.itens.length) return null;
        const n =
          state.solicitacoes.reduce((m, s) => {
            const num = Number(s.numero.replace(/\D/g, ""));
            return Number.isFinite(num) ? Math.max(m, num) : m;
          }, 2000) + 1;
        const sc: Solicitacao = {
          id: uid("sc"),
          numero: `SC-${n}`,
          descricao: input.descricao,
          centro: input.centro,
          solicitante: input.solicitante,
          criadoEm: todayIso(),
          necessidade: input.necessidade,
          urgente: input.urgente,
          status: "rascunho",
          itens: input.itens.map((it) => ({
            id: uid("sci"),
            descricao: it.descricao,
            unidade: it.unidade,
            quantidade: it.quantidade,
            quantidadeCotada: 0,
            quantidadeComprada: 0,
            quantidadeRecebida: 0,
            insumoId: it.insumoId,
            budgetNodeId: it.budgetNodeId,
            status: "solicitado",
          })),
          cotacaoIds: [],
          ordemIds: [],
        };
        setState((s) => ({
          ...s,
          solicitacoes: [sc, ...s.solicitacoes],
        }));
        void dualWriteSolicitacao(sc);
        return sc;
      },
      enviarSolicitacao: (id) => {
        const sc = state.solicitacoes.find((x) => x.id === id);
        if (!sc || sc.status !== "rascunho") return false;
        if (!sc.centro?.label) return false;
        const next = { ...sc, status: "em_aprovacao" as ScStatus };
        setState((s) => ({
          ...s,
          solicitacoes: s.solicitacoes.map((x) =>
            x.id === id ? next : x
          ),
        }));
        void dualWriteSolicitacao(next);
        return true;
      },
      aprovarSolicitacao: (id) => {
        const sc = state.solicitacoes.find((x) => x.id === id);
        if (!sc || sc.status !== "em_aprovacao") return { ok: false };
        const agora = todayIso();
        let next: Solicitacao = {
          ...sc,
          status: "a_atender",
          aprovadoEm: agora,
          aprovadoPor: "Aprovador",
        };

        // §5 — cria cotação sozinha com os mesmos itens
        let cot: Cotacao | undefined;
        const jaTemCot = state.cotacoes.some((c) => c.requestId === sc.id);
        if (!jaTemCot && sc.itens.length) {
          const n =
            Math.max(
              state.config.cotacaoNumeroInicial - 1,
              ...state.cotacoes.map(
                (c) => Number(c.numero.replace(/\D/g, "")) || 0
              )
            ) + 1;
          const itens = sc.itens.map((it) => ({
            id: uid("coti"),
            requestItemId: it.id,
            descricao: it.descricao,
            unidade: it.unidade,
            quantidade: it.quantidade,
            valorOrcamento: 0,
          }));
          cot = {
            id: uid("cot"),
            numero: `COT-${n}`,
            descricao: `Cotação · ${sc.descricao}`,
            requestId: sc.id,
            centro: sc.centro,
            status: "em_aberto",
            prioridade: sc.urgente,
            necessidade: sc.necessidade,
            solicitante: sc.solicitante,
            criadoEm: agora,
            itens,
            fornecedores: [],
            precos: [],
            ordemIds: [],
          };
          next = {
            ...next,
            status: "em_andamento",
            atendidoEm: agora,
            atendidoPor: "Compras",
            cotacaoIds: [...sc.cotacaoIds, cot.id],
            itens: sc.itens.map((it) => ({
              ...it,
              quantidadeCotada: it.quantidade,
              status: "em_cotacao",
            })),
          };
        }

        setState((s) => ({
          ...s,
          solicitacoes: s.solicitacoes.map((x) => (x.id === id ? next : x)),
          cotacoes: cot ? [cot, ...s.cotacoes] : s.cotacoes,
        }));
        void dualWriteSolicitacao(next);
        if (cot) void dualWriteCotacao(cot);
        return { ok: true, cotacao: cot };
      },
      recusarSolicitacao: (id, motivo) => {
        if (!motivo.trim()) return false;
        const sc = state.solicitacoes.find((x) => x.id === id);
        if (!sc || sc.status !== "em_aprovacao") return false;
        const next = {
          ...sc,
          status: "recusada" as ScStatus,
          motivoRecusa: motivo.trim(),
        };
        setState((s) => ({
          ...s,
          solicitacoes: s.solicitacoes.map((x) =>
            x.id === id ? next : x
          ),
        }));
        void dualWriteSolicitacao(next);
        return true;
      },
      addComentarioSc: (id, texto, autor) => {
        const t = texto.trim();
        if (!t) return false;
        let ok = false;
        setState((s) => {
          if (!s.solicitacoes.some((x) => x.id === id)) return s;
          ok = true;
          return {
            ...s,
            solicitacoes: s.solicitacoes.map((x) =>
              x.id === id
                ? {
                    ...x,
                    comentarios: [
                      {
                        id: uid("scc"),
                        texto: t,
                        autor: autor ?? "Admin Demo",
                        quando: new Date().toISOString(),
                      },
                      ...(x.comentarios ?? []),
                    ],
                  }
                : x
            ),
          };
        });
        return ok;
      },
      addArquivoSc: (id, nome) => {
        const n = nome.trim();
        if (!n) return false;
        const sc = state.solicitacoes.find((x) => x.id === id);
        if (!sc) return false;
        const arq = {
          id: uid("sca"),
          nome: n,
          quando: new Date().toISOString(),
        };
        setState((s) => ({
          ...s,
          solicitacoes: s.solicitacoes.map((x) =>
            x.id === id
              ? { ...x, arquivos: [arq, ...(x.arquivos ?? [])] }
              : x
          ),
        }));
        void dualWriteAnexo({
          id: arq.id,
          nome: arq.nome,
          rotina: "Compras > Solicitação",
          registroTipo: "solicitacao",
          registroId: id,
          quando: arq.quando,
        });
        return true;
      },
      setPrevisaoEntregaSc: (id, data) => {
        if (!data) return false;
        let ok = false;
        setState((s) => {
          if (!s.solicitacoes.some((x) => x.id === id)) return s;
          ok = true;
          return {
            ...s,
            solicitacoes: s.solicitacoes.map((x) =>
              x.id === id ? { ...x, previsaoEntrega: data } : x
            ),
          };
        });
        return ok;
      },
      marcarRecebimento: (scId, itemId, qtd) => {
        if (qtd <= 0) return false;
        const sc = state.solicitacoes.find((x) => x.id === scId);
        if (!sc) return false;
        const itens = sc.itens.map((it) => {
          if (it.id !== itemId) return it;
          const recebida = Math.min(
            it.quantidade,
            it.quantidadeRecebida + qtd
          );
          return {
            ...it,
            quantidadeRecebida: recebida,
            status:
              recebida >= it.quantidade ? "recebido" : "recebido_parcial",
          };
        });
        const all = itens.every((it) => it.quantidadeRecebida >= it.quantidade);
        const agora = todayIso();
        const next: Solicitacao = {
          ...sc,
          itens,
          status: all ? "concluida" : sc.status,
          ...(all
            ? { recebidoEm: agora, recebidoPor: sc.solicitante }
            : {}),
        };
        setState((s) => ({
          ...s,
          solicitacoes: s.solicitacoes.map((x) =>
            x.id === scId ? next : x
          ),
        }));
        void dualWriteSolicitacao(next);
        return true;
      },
      criarCotacaoDeSc: (requestId, fornecedores) => {
        const sc = state.solicitacoes.find((x) => x.id === requestId);
        if (!sc || sc.status === "rascunho" || sc.status === "em_aprovacao") {
          return null;
        }
        if (sc.status === "recusada") return null;
        const n =
          Math.max(
            state.config.cotacaoNumeroInicial - 1,
            ...state.cotacoes.map((c) =>
              Number(c.numero.replace(/\D/g, "")) || 0
            )
          ) + 1;
        const itens = sc.itens.map((it) => ({
          id: uid("coti"),
          requestItemId: it.id,
          descricao: it.descricao,
          unidade: it.unidade,
          quantidade: it.quantidade,
          valorOrcamento: 0,
        }));
        const fors = fornecedores.map((f) => ({
          id: uid("for"),
          fornecedor: f.fornecedor,
          email: f.email,
          telefone: f.telefone,
          qualificacao: 3,
          publicToken: uid("tok"),
          respondido: true,
        }));
        const precos =
          fors.length === 0
            ? []
            : itens.flatMap((it) =>
                fors.map((f, idx) => ({
                  id: uid("pr"),
                  itemId: it.id,
                  supplierId: f.id,
                  precoUnitario: 50 + idx * 3 + Math.round(Math.random() * 5),
                  quantidadeCotada: it.quantidade,
                  prazoDias: 3 + idx,
                  vencedor: false,
                }))
              );
        const cot: Cotacao = {
          id: uid("cot"),
          numero: `COT-${n}`,
          descricao: `Cotação · ${sc.descricao}`,
          requestId: sc.id,
          centro: sc.centro,
          status: fors.length ? "cotado" : "em_aberto",
          prioridade: sc.urgente,
          necessidade: sc.necessidade,
          solicitante: sc.solicitante,
          criadoEm: todayIso(),
          itens,
          fornecedores: fors,
          precos,
          ordemIds: [],
        };
        const scNext: Solicitacao = {
          ...sc,
          status: "em_andamento",
          atendidoEm: todayIso(),
          atendidoPor: "Compras",
          cotacaoIds: [...sc.cotacaoIds, cot.id],
          itens: sc.itens.map((it) => ({
            ...it,
            quantidadeCotada: it.quantidade,
            status: "em_cotacao",
          })),
        };
        setState((s) => ({
          ...s,
          cotacoes: [cot, ...s.cotacoes],
          solicitacoes: s.solicitacoes.map((x) =>
            x.id === sc.id ? scNext : x
          ),
        }));
        void dualWriteCotacao(cot);
        void dualWriteSolicitacao(scNext);
        return cot;
      },
      setVencedor: (cotacaoId, itemId, supplierId) => {
        const cot = state.cotacoes.find((c) => c.id === cotacaoId);
        if (!cot) return { ok: false };
        const next: Cotacao = {
          ...cot,
          precos: cot.precos.map((p) =>
            p.itemId === itemId
              ? { ...p, vencedor: p.supplierId === supplierId }
              : p
          ),
        };
        const allWon =
          next.itens.length > 0 &&
          next.itens.every((it) =>
            next.precos.some((p) => p.itemId === it.id && p.vencedor)
          );

        // §5 — escolher vencedores → gera OC por fornecedor
        if (allWon && next.ordemIds.length === 0) {
          // gera inline com a cotação já atualizada (evita state stale)
          const winners = next.precos.filter((p) => p.vencedor);
          const bySupplier = new Map<string, typeof winners>();
          for (const w of winners) {
            const list = bySupplier.get(w.supplierId) ?? [];
            list.push(w);
            bySupplier.set(w.supplierId, list);
          }
          const created: OrdemCompra[] = [];
          let nBase = Math.max(
            state.config.ocNumeroInicial - 1,
            ...state.ordens.map(
              (o) => Number(o.numero.replace(/\D/g, "")) || 0
            )
          );
          for (const [sid, ws] of bySupplier) {
            const forn = next.fornecedores.find((f) => f.id === sid);
            if (!forn) continue;
            nBase += 1;
            const itens = ws.map((w) => {
              const item = next.itens.find((i) => i.id === w.itemId)!;
              const valor =
                Math.round(w.precoUnitario * w.quantidadeCotada * 100) / 100;
              return {
                id: uid("oci"),
                quotationItemId: item.id,
                descricao: item.descricao,
                unidade: item.unidade,
                quantidade: w.quantidadeCotada,
                valorUnitario: w.precoUnitario,
                valor,
              };
            });
            const valor = itens.reduce((a, i) => a + i.valor, 0);
            created.push({
              id: uid("oc"),
              numero: `OC-${nBase}`,
              fornecedor: forn.fornecedor,
              descricao: next.descricao,
              centro: next.centro,
              quotationId: next.id,
              requestId: next.requestId,
              valor,
              frete: 0,
              outrasDespesas: 0,
              impostos: 0,
              desconto: 0,
              aprovacaoStatus: "aguardando_aprovacao",
              compraStatus: "aguardando",
              criadoEm: todayIso(),
              itens,
            });
          }
          if (created.length) {
            const orderIds = created.map((o) => o.id);
            const cotNext = {
              ...next,
              status: "finalizado" as CotacaoStatus,
              ordemIds: [...next.ordemIds, ...orderIds],
            };
            setState((s) => ({
              ...s,
              ordens: [...created, ...s.ordens],
              cotacoes: s.cotacoes.map((c) =>
                c.id === cotacaoId ? cotNext : c
              ),
              solicitacoes: s.solicitacoes.map((sc) => {
                if (sc.id !== next.requestId) return sc;
                const nextSc = {
                  ...sc,
                  ordemIds: [...sc.ordemIds, ...orderIds],
                  itens: sc.itens.map((it) => ({
                    ...it,
                    status: "em_compra",
                  })),
                };
                void dualWriteSolicitacao(nextSc);
                return nextSc;
              }),
            }));
            void dualWriteCotacao(cotNext);
            for (const o of created) void dualWriteOrdem(o);
            return { ok: true, ordens: created };
          }
        }

        setState((s) => ({
          ...s,
          cotacoes: s.cotacoes.map((c) =>
            c.id === cotacaoId ? next : c
          ),
        }));
        void dualWriteCotacao(next);
        return { ok: true };
      },
      setPrecoCotacao: (cotacaoId, itemId, supplierId, precoUnitario) => {
        if (precoUnitario < 0) return false;
        const cot = state.cotacoes.find((c) => c.id === cotacaoId);
        if (!cot) return false;
        const exists = cot.precos.some(
          (p) => p.itemId === itemId && p.supplierId === supplierId
        );
        const next: Cotacao = exists
          ? {
              ...cot,
              precos: cot.precos.map((p) =>
                p.itemId === itemId && p.supplierId === supplierId
                  ? { ...p, precoUnitario }
                  : p
              ),
            }
          : {
              ...cot,
              precos: [
                ...cot.precos,
                {
                  id: uid("pr"),
                  itemId,
                  supplierId,
                  precoUnitario,
                  quantidadeCotada:
                    cot.itens.find((i) => i.id === itemId)?.quantidade ?? 1,
                  vencedor: false,
                },
              ],
            };
        setState((s) => ({
          ...s,
          cotacoes: s.cotacoes.map((c) =>
            c.id === cotacaoId ? next : c
          ),
        }));
        void dualWriteCotacao(next);
        return true;
      },
      addArquivoCotacao: (cotacaoId, nome, supplierId) => {
        const n = nome.trim();
        if (!n) return false;
        if (!state.cotacoes.some((c) => c.id === cotacaoId)) return false;
        const arq = {
          id: uid("carq"),
          nome: n,
          quando: todayIso(),
          supplierId,
          origem: "upload" as const,
        };
        setState((s) => ({
          ...s,
          cotacoes: s.cotacoes.map((c) =>
            c.id === cotacaoId
              ? { ...c, arquivos: [arq, ...(c.arquivos ?? [])] }
              : c
          ),
        }));
        void dualWriteAnexo({
          id: arq.id,
          nome: arq.nome,
          rotina: "Compras > Cotação",
          registroTipo: "cotacao",
          registroId: cotacaoId,
          quando: arq.quando,
        });
        return true;
      },
      gerarOrdensDaCotacao: (cotacaoId) => {
        const cot = state.cotacoes.find((c) => c.id === cotacaoId);
        if (!cot) return [];
        const winners = cot.precos.filter((p) => p.vencedor);
        if (!winners.length) return [];
        const bySupplier = new Map<string, typeof winners>();
        for (const w of winners) {
          const list = bySupplier.get(w.supplierId) ?? [];
          list.push(w);
          bySupplier.set(w.supplierId, list);
        }
        const created: OrdemCompra[] = [];
        let nBase = Math.max(
          state.config.ocNumeroInicial - 1,
          ...state.ordens.map((o) => Number(o.numero.replace(/\D/g, "")) || 0)
        );
        for (const [supplierId, ws] of bySupplier) {
          const forn = cot.fornecedores.find((f) => f.id === supplierId);
          if (!forn) continue;
          nBase += 1;
          const itens = ws.map((w) => {
            const item = cot.itens.find((i) => i.id === w.itemId)!;
            const valor =
              Math.round(w.precoUnitario * w.quantidadeCotada * 100) / 100;
            return {
              id: uid("oci"),
              quotationItemId: item.id,
              descricao: item.descricao,
              unidade: item.unidade,
              quantidade: w.quantidadeCotada,
              valorUnitario: w.precoUnitario,
              valor,
            };
          });
          const valor = itens.reduce((a, i) => a + i.valor, 0);
          const oc: OrdemCompra = {
            id: uid("oc"),
            numero: `OC-${nBase}`,
            fornecedor: forn.fornecedor,
            descricao: cot.descricao,
            centro: cot.centro,
            quotationId: cot.id,
            requestId: cot.requestId,
            valor,
            frete: 0,
            outrasDespesas: 0,
            impostos: 0,
            desconto: 0,
            aprovacaoStatus: "aguardando_aprovacao",
            compraStatus: "aguardando",
            criadoEm: todayIso(),
            itens,
          };
          created.push(oc);
        }
        if (!created.length) return [];
        const orderIds = created.map((o) => o.id);
        const cotNext = {
          ...cot,
          status: "finalizado" as CotacaoStatus,
          ordemIds: [...cot.ordemIds, ...orderIds],
        };
        setState((s) => {
          return {
            ...s,
            ordens: [...created, ...s.ordens],
            cotacoes: s.cotacoes.map((c) =>
              c.id === cotacaoId ? cotNext : c
            ),
            solicitacoes: s.solicitacoes.map((sc) => {
              if (sc.id !== cot.requestId) return sc;
              const nextSc = {
                ...sc,
                ordemIds: [...sc.ordemIds, ...orderIds],
                itens: sc.itens.map((it) => {
                  const linked = created
                    .flatMap((o) => o.itens)
                    .filter((oi) => {
                      const qi = cot.itens.find(
                        (i) => i.id === oi.quotationItemId
                      );
                      return qi?.requestItemId === it.id;
                    });
                  const comprada = linked.reduce(
                    (a, i) => a + i.quantidade,
                    it.quantidadeComprada
                  );
                  return {
                    ...it,
                    quantidadeComprada: Math.min(it.quantidade, comprada),
                    status: "em_compra",
                  };
                }),
              };
              void dualWriteSolicitacao(nextSc);
              return nextSc;
            }),
          };
        });
        void dualWriteCotacao(cotNext);
        for (const o of created) void dualWriteOrdem(o);
        return created;
      },
      aprovarOrdem: (id) => {
        const oc = state.ordens.find((o) => o.id === id);
        if (!oc || oc.aprovacaoStatus === "aprovado") {
          return { ok: false };
        }
        if (!oc.quotationId && !state.config.permitirOcSemCotacao) {
          return { ok: false };
        }
        const payableId = uid("pay");
        const total =
          oc.valor + oc.frete + oc.outrasDespesas + oc.impostos - oc.desconto;
        const next = {
          ...oc,
          aprovacaoStatus: "aprovado" as OcAprovacao,
          compraStatus: "comprado" as const,
          payableId,
        };
        setState((s) => ({
          ...s,
          ordens: s.ordens.map((o) => (o.id === id ? next : o)),
        }));
        void dualWriteOrdem(next);
        return {
          ok: true,
          payable: {
            id: payableId,
            valor: Math.round(total * 100) / 100,
            favorecido: oc.fornecedor,
            descricao: `OC ${oc.numero} · ${oc.descricao}`,
            centro: oc.centro.label,
          },
        };
      },
      negarOrdem: (id) => {
        const oc = state.ordens.find((o) => o.id === id);
        if (!oc) return false;
        const next = { ...oc, aprovacaoStatus: "negado" as OcAprovacao };
        setState((s) => ({
          ...s,
          ordens: s.ordens.map((o) => (o.id === id ? next : o)),
        }));
        void dualWriteOrdem(next);
        return true;
      },
      aprovarOrdensLote: (ids) => {
        const set = new Set(ids);
        let n = 0;
        const permitir = state.config.permitirOcSemCotacao;
        const updated: OrdemCompra[] = [];
        setState((s) => {
          const alvos = s.ordens.filter(
            (o) =>
              set.has(o.id) &&
              o.aprovacaoStatus === "aguardando_aprovacao" &&
              (o.quotationId || permitir)
          );
          n = alvos.length;
          if (!n) return s;
          return {
            ...s,
            ordens: s.ordens.map((o) => {
              if (
                !set.has(o.id) ||
                o.aprovacaoStatus !== "aguardando_aprovacao" ||
                (!o.quotationId && !permitir)
              ) {
                return o;
              }
              const next = {
                ...o,
                aprovacaoStatus: "aprovado" as OcAprovacao,
                compraStatus: "comprado" as const,
                payableId: o.payableId ?? uid("pay"),
              };
              updated.push(next);
              return next;
            }),
          };
        });
        for (const o of updated) void dualWriteOrdem(o);
        return n;
      },
      negarOrdensLote: (ids) => {
        const set = new Set(ids);
        let n = 0;
        const updated: OrdemCompra[] = [];
        setState((s) => {
          n = s.ordens.filter(
            (o) =>
              set.has(o.id) && o.aprovacaoStatus === "aguardando_aprovacao"
          ).length;
          if (!n) return s;
          return {
            ...s,
            ordens: s.ordens.map((o) => {
              if (
                !(set.has(o.id) && o.aprovacaoStatus === "aguardando_aprovacao")
              ) {
                return o;
              }
              const next = {
                ...o,
                aprovacaoStatus: "negado" as OcAprovacao,
              };
              updated.push(next);
              return next;
            }),
          };
        });
        for (const o of updated) void dualWriteOrdem(o);
        return n;
      },
      marcarOcComprada: (id) => {
        const oc = state.ordens.find((o) => o.id === id);
        if (!oc) return false;
        const next = { ...oc, compraStatus: "comprado" as const };
        setState((s) => ({
          ...s,
          ordens: s.ordens.map((o) => (o.id === id ? next : o)),
        }));
        void dualWriteOrdem(next);
        return true;
      },
      marcarOcEntregue: (id, parcial) => {
        const oc = state.ordens.find((o) => o.id === id);
        if (!oc) return false;
        const next = {
          ...oc,
          compraStatus: (parcial
            ? "entregue_parcial"
            : "entregue_total") as OrdemCompra["compraStatus"],
        };
        setState((s) => ({
          ...s,
          ordens: s.ordens.map((o) => (o.id === id ? next : o)),
        }));
        void dualWriteOrdem(next);
        return true;
      },
      updateConfig: (patch) => {
        setState((s) => {
          const config = {
            ...s.config,
            ...patch,
            cotacaoNumeroInicial: Math.max(
              1,
              patch.cotacaoNumeroInicial ?? s.config.cotacaoNumeroInicial
            ),
            ocNumeroInicial: Math.max(
              1,
              patch.ocNumeroInicial ?? s.config.ocNumeroInicial
            ),
          };
          void dualWriteComprasConfig(config);
          return { ...s, config };
        });
      },
    }),
    [state, ready]
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useCompras() {
  const ctx = useContext(Ctx);
  if (!ctx) {
    throw new Error("useCompras must be used within ComprasStoreProvider");
  }
  return ctx;
}
