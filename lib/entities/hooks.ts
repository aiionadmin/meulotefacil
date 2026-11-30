"use client";

import { useEffect, useMemo, useState } from "react";
import { useEmpresa } from "@/lib/empresa/context";
import { useCarteira } from "@/lib/store/carteira-store";
import { useFase1 } from "@/lib/store/fase1-store";
import { useFinanceiro } from "@/lib/store/financeiro-store";
import { useObras } from "@/lib/store/obras-store";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { DEMO_ORG_ID } from "@/lib/persist/store-keys";
import { filterObrasVisiveis } from "@/lib/obras/visibilidade";
import { nucleos as nucleosSeed } from "@/lib/data/nucleos";
import { BANCOS_BR } from "./catalog";
import { useEntitiesVersion } from "./cache";
import type {
  EntityFilters,
  EntityKind,
  EntityOption,
  PessoaPapel,
} from "./types";

function orgIdFromEmpresa(selectedId: string | "todas"): string {
  if (!selectedId || selectedId === "todas") return DEMO_ORG_ID;
  return selectedId;
}

function matchPapel(
  papeis: string[] | undefined,
  wanted: PessoaPapel | PessoaPapel[] | undefined
): boolean {
  if (!wanted) return true;
  const list = Array.isArray(wanted) ? wanted : [wanted];
  return list.some((p) => (papeis ?? []).includes(p));
}

async function fetchSupabaseOptions(
  kind: EntityKind,
  orgId: string,
  filters: EntityFilters
): Promise<EntityOption[] | null> {
  if (!isSupabaseConfigured()) return null;
  const sb = createClient();
  if (!sb) return null;

  try {
    if (kind === "pessoas") {
      const { data: people, error } = await sb
        .from("people")
        .select("id, nome, documento, status, person_roles(papel)")
        .eq("organization_id", orgId)
        .is("deleted_at", null);
      if (error || !people) return null;
      return (people as Array<{
        id: string;
        nome: string;
        documento?: string;
        status?: string;
        person_roles?: { papel: string }[] | null;
      }>)
        .filter((p) => (p.status ?? "ativo") === "ativo")
        .filter((p) =>
          matchPapel(
            (p.person_roles ?? []).map((r) => r.papel),
            filters.papel
          )
        )
        .map((p) => ({
          id: p.id,
          label: p.nome,
          meta: p.documento ?? undefined,
          data: {
            papeis: (p.person_roles ?? []).map((r) => r.papel).join(","),
          },
        }));
    }

    if (kind === "empreendimentos") {
      const { data, error } = await sb
        .from("developments")
        .select("id, nome, codigo, status, cidade")
        .eq("organization_id", orgId)
        .is("deleted_at", null);
      if (error || !data) return null;
      return data.map((d) => ({
        id: d.id as string,
        label: d.nome as string,
        meta: (d.codigo as string) ?? (d.cidade as string) ?? undefined,
      }));
    }

    if (kind === "obras") {
      const { data, error } = await sb
        .from("obras")
        .select("id, codigo, nome, status, tipo")
        .eq("organization_id", orgId)
        .is("deleted_at", null);
      if (error || !data) return null;
      return data.map((o) => ({
        id: o.id as string,
        label: `${o.codigo} — ${o.nome}`,
        meta: o.status as string,
      }));
    }

    if (kind === "lotes" && filters.empreendimentoId) {
      const { data, error } = await sb
        .from("lots")
        .select("id, quadra, lote, status, area, valor, development_id")
        .eq("development_id", filters.empreendimentoId)
        .is("deleted_at", null);
      if (error || !data) return null;
      return data
        .filter((l) => {
          const st = String(l.status ?? "disponivel").toLowerCase();
          return !["vendido", "distratado"].includes(st);
        })
        .map((l) => ({
          id: l.id as string,
          label: `Q${l.quadra} L${l.lote}`,
          meta: String(l.status ?? ""),
          data: {
            quadra: String(l.quadra),
            lote: String(l.lote),
            developmentId: String(l.development_id),
          },
        }));
    }

    if (kind === "usuarios") {
      const { data, error } = await sb
        .from("users")
        .select("id, nome, email, status")
        .eq("organization_id", orgId)
        .is("deleted_at", null);
      if (error || !data) return null;
      return data
        .filter((u) => (u.status as string) === "ativo")
        .map((u) => ({
          id: u.id as string,
          label: u.nome as string,
          meta: u.email as string,
        }));
    }

    if (kind === "contas_bancarias") {
      const { data, error } = await sb
        .from("contas_bancarias")
        .select("id, nome, banco, ativa")
        .eq("organization_id", orgId);
      if (error || !data) return null;
      return data
        .filter((c) => c.ativa !== false)
        .map((c) => ({
          id: c.id as string,
          label: c.nome as string,
          meta: (c.banco as string) ?? undefined,
        }));
    }

    if (kind === "insumos") {
      const { data, error } = await sb
        .from("insumos")
        .select("id, codigo, descricao, unidade, ativo")
        .eq("organization_id", orgId)
        .is("deleted_at", null);
      if (error || !data) return null;
      return data
        .filter((i) => i.ativo !== false)
        .map((i) => ({
          id: i.id as string,
          label: `${i.codigo} — ${i.descricao}`,
          meta: i.unidade as string,
        }));
    }

    if (kind === "composicoes") {
      const { data, error } = await sb
        .from("composicoes")
        .select("id, codigo, descricao, unidade, ativo")
        .eq("organization_id", orgId)
        .is("deleted_at", null);
      if (error || !data) return null;
      return data
        .filter((c) => c.ativo !== false)
        .map((c) => ({
          id: c.id as string,
          label: `${c.codigo} — ${c.descricao}`,
          meta: c.unidade as string,
        }));
    }

    if (kind === "nucleos") {
      const { data, error } = await sb
        .from("nucleos")
        .select("id, nome, bairro, cidade, uf, ativo")
        .eq("organization_id", orgId)
        .is("deleted_at", null);
      if (error || !data) return null;
      return data
        .filter((n) => n.ativo !== false)
        .filter((n) =>
          filters.cidade
            ? String(n.cidade).toLowerCase() === filters.cidade.toLowerCase()
            : true
        )
        .map((n) => ({
          id: n.id as string,
          label: (n.bairro as string) || (n.nome as string),
          meta: `${n.cidade}/${n.uf}`,
          data: {
            cidade: String(n.cidade),
            bairro: String(n.bairro ?? n.nome),
            uf: String(n.uf),
          },
        }));
    }

    if (kind === "veiculos_comunicacao") {
      const { data, error } = await sb
        .from("veiculos_comunicacao")
        .select("id, nome, tipo, ativo")
        .eq("organization_id", orgId);
      if (error || !data) return null;
      return data
        .filter((v) => v.ativo !== false)
        .map((v) => ({
          id: v.id as string,
          label: v.nome as string,
          meta: (v.tipo as string) ?? undefined,
        }));
    }

    if (kind === "empresas") {
      const { data, error } = await sb
        .from("organizations")
        .select("id, razao_social, nome_fantasia, cnpj")
        .is("deleted_at", null);
      if (error || !data) return null;
      return data.map((e) => ({
        id: e.id as string,
        label: (e.nome_fantasia as string) || (e.razao_social as string),
        meta: e.cnpj as string,
      }));
    }

    if (kind === "cartorios") {
      const { data, error } = await sb
        .from("cartorios")
        .select("id, nome, cidade, uf")
        .eq("organization_id", orgId);
      if (error || !data) return null;
      return data.map((c) => ({
        id: c.id as string,
        label: c.nome as string,
        meta: `${c.cidade}/${c.uf}`,
      }));
    }

    if (kind === "categorias_financeiras") {
      const { data, error } = await sb
        .from("categorias_financeiras")
        .select("id, nome, ativo")
        .eq("organization_id", orgId);
      if (error || !data) return null;
      return data
        .filter((c) => c.ativo !== false)
        .map((c) => ({
          id: c.id as string,
          label: c.nome as string,
        }));
    }

    if (kind === "centros_custo") {
      const [obrasRes, orgsRes] = await Promise.all([
        sb
          .from("obras")
          .select("id, codigo, nome, status")
          .eq("organization_id", orgId)
          .is("deleted_at", null),
        filters.incluirEmpresa === false
          ? Promise.resolve({ data: null as null | unknown[], error: null })
          : sb
              .from("organizations")
              .select("id, razao_social, nome_fantasia, cnpj")
              .is("deleted_at", null),
      ]);
      if (obrasRes.error) return null;
      const empOpts =
        filters.incluirEmpresa === false
          ? []
          : (orgsRes.data ?? []).map((e) => {
              const row = e as {
                id: string;
                razao_social?: string;
                nome_fantasia?: string;
              };
              return {
                id: `empresa:${row.id}`,
                label: row.nome_fantasia || row.razao_social || "Empresa",
                meta: "empresa",
                data: { tipo: "empresa" as const },
              };
            });
      const obrasOpts = (obrasRes.data ?? []).map((o) => ({
        id: o.id as string,
        label: `${o.codigo} — ${o.nome}`,
        meta: "obra",
        data: { tipo: "obra" as const },
      }));
      const merged = [...empOpts, ...obrasOpts];
      return merged.length ? merged : null;
    }
  } catch {
    return null;
  }
  return null;
}

function useOrgId() {
  const { selectedId } = useEmpresa();
  return orgIdFromEmpresa(selectedId);
}

/** Hook genérico — preferência: Supabase; fallback: stores locais. */
export function useEntityOptions(
  kind: EntityKind,
  filters: EntityFilters = {}
): { options: EntityOption[]; loading: boolean; source: "supabase" | "store" } {
  const orgId = useOrgId();
  const version = useEntitiesVersion();
  const storeOptions = useStoreFallback(kind, filters);
  const [remote, setRemote] = useState<EntityOption[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchSupabaseOptions(kind, orgId, filters).then((rows) => {
      if (cancelled) return;
      setRemote(rows && rows.length > 0 ? rows : null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filters as JSON
  }, [kind, orgId, version, JSON.stringify(filters)]);

  if (remote && remote.length > 0) {
    return { options: remote, loading: false, source: "supabase" };
  }
  return { options: storeOptions, loading, source: "store" };
}

function useStoreFallback(
  kind: EntityKind,
  filters: EntityFilters
): EntityOption[] {
  const { state: fase1, currentUser, currentProfileName } = useFase1();
  const { state: carteira } = useCarteira();
  const { state: obras } = useObras();
  const { state: fin } = useFinanceiro();
  const { empresas, selected: empresaAtiva } = useEmpresa();

  return useMemo(() => {
    if (kind === "pessoas") {
      return fase1.people
        .filter((p) => p.status === "ativo")
        .filter((p) => matchPapel(p.papeis, filters.papel))
        .map((p) => ({
          id: p.id,
          label: p.nome,
          meta: p.documento || p.papeis.join(", "),
          data: { papeis: p.papeis.join(",") },
        }));
    }
    if (kind === "empreendimentos") {
      return carteira.developments.map((d) => ({
        id: d.id,
        label: d.nome,
        meta: d.cidade,
        data: { cidade: d.cidade, bairro: d.bairro },
      }));
    }
    if (kind === "obras") {
      let list = filterObrasVisiveis(
        obras.obras,
        currentUser,
        currentProfileName
      );
      if (filters.finalidade === "rdo") {
        list = list.filter(
          (o) =>
            !o.finalidade ||
            o.finalidade === "rdo" ||
            o.finalidade === "ambos"
        );
      }
      if (filters.finalidade === "financeiro") {
        list = list.filter((o) => {
          const f = o.finalidade ?? "ambos";
          return f === "financeiro" || f === "ambos";
        });
      }
      return list.map((o) => ({
        id: o.id,
        label: `${o.codigo} — ${o.nome}`,
        meta: o.status,
      }));
    }
    if (kind === "lotes") {
      let lots = carteira.lots.filter((l) => l.status !== "vendido");
      if (filters.empreendimentoId) {
        lots = lots.filter((l) => l.developmentId === filters.empreendimentoId);
      } else if (filters.empreendimentoNome) {
        const dev = carteira.developments.find(
          (d) => d.nome === filters.empreendimentoNome
        );
        if (dev) lots = lots.filter((l) => l.developmentId === dev.id);
      }
      return lots.map((l) => ({
        id: l.id,
        label: `Q${l.quadra} L${l.lote}`,
        meta: l.status,
        data: {
          quadra: l.quadra,
          lote: l.lote,
          developmentId: l.developmentId,
        },
      }));
    }
    if (kind === "usuarios") {
      return fase1.users
        .filter((u) => u.status === "ativo")
        .map((u) => ({
          id: u.id,
          label: u.nome,
          meta: u.email,
        }));
    }
    if (kind === "contas_bancarias") {
      return fin.contas
        .filter((c) => c.ativa)
        .map((c) => ({
          id: c.id,
          label: c.nome,
          meta: c.banco,
        }));
    }
    if (kind === "insumos") {
      return obras.insumos
        .filter((i) => i.ativo)
        .map((i) => ({
          id: i.id,
          label: `${i.codigo} — ${i.descricao}`,
          meta: i.unidade,
        }));
    }
    if (kind === "composicoes") {
      return obras.composicoes
        .filter((c) => c.ativo)
        .map((c) => ({
          id: c.id,
          label: `${c.codigo} — ${c.descricao}`,
          meta: c.unidade,
        }));
    }
    if (kind === "nucleos") {
      return nucleosSeed
        .filter((n) =>
          filters.cidade
            ? n.cidade.toLowerCase() === filters.cidade.toLowerCase()
            : true
        )
        .map((n) => ({
          id: n.id,
          label: n.bairro || n.nome,
          meta: `${n.cidade}/${n.estado}`,
          data: {
            cidade: n.cidade,
            bairro: n.bairro || n.nome,
            uf: n.estado,
          },
        }));
    }
    if (kind === "veiculos_comunicacao") {
      const list = fase1.lookups.find(
        (l) =>
          l.codigo === "veiculos_comunicacao" || l.codigo === "campanhas"
      );
      if (list) {
        return list.itens
          .filter((i) => i.ativo)
          .map((i) => ({
            id: i.codigo,
            label: i.nome,
            meta: i.codigo,
          }));
      }
      // Fallback estático (mesmo seed de ensureVeiculosPadrao) até a tabela responder
      return [
        { id: "vc-indicacao", label: "Indicação" },
        { id: "vc-whatsapp", label: "WhatsApp" },
        { id: "vc-facebook", label: "Anúncio Facebook" },
        { id: "vc-placa", label: "Placa na obra" },
        { id: "vc-parceiro", label: "Corretor parceiro" },
      ];
    }
    if (kind === "empresas") {
      return empresas.map((e) => ({
        id: e.id,
        label: e.razaoSocial || e.nome,
        meta: e.cnpj,
      }));
    }
    if (kind === "cartorios") {
      return (carteira.cartorios ?? []).map((c) => ({
        id: c.id,
        label: c.nome,
        meta: `${c.cidade}/${c.uf}`,
      }));
    }
    if (kind === "bancos") {
      return BANCOS_BR.map((b) => ({
        id: b.codigo,
        label: `${b.codigo} — ${b.nome}`,
        meta: b.nome,
        data: { codigo: b.codigo, nome: b.nome },
      }));
    }
    if (kind === "centros_custo") {
      const obrasOpts = filterObrasVisiveis(
        obras.obras,
        currentUser,
        currentProfileName
      ).map((o) => ({
        id: o.id,
        label: `${o.codigo} — ${o.nome}`,
        meta: "obra",
        data: { tipo: "obra" as const },
      }));
      const empOpts =
        filters.incluirEmpresa !== false
          ? (empresaAtiva ? [empresaAtiva] : empresas).map((e) => ({
              id: `empresa:${e.id}`,
              label: e.razaoSocial || e.nome,
              meta: "empresa",
              data: { tipo: "empresa" as const },
            }))
          : [];
      return [...empOpts, ...obrasOpts];
    }
    if (kind === "categorias_financeiras") {
      return fin.categorias
        .filter((c) => c.ativo)
        .map((c) => ({
          id: c.id,
          label: c.nome,
          meta: c.planoId,
        }));
    }
    return [];
  }, [
    kind,
    filters,
    fase1.people,
    fase1.users,
    fase1.lookups,
    carteira.developments,
    carteira.lots,
    carteira.cartorios,
    obras.obras,
    obras.insumos,
    obras.composicoes,
    fin.contas,
    fin.categorias,
    empresas,
    empresaAtiva,
    currentUser,
    currentProfileName,
  ]);
}

/* ---------- Hooks nomeados (prompt §2.6) ---------- */

export function usePessoas(opts: { papel?: PessoaPapel | PessoaPapel[] } = {}) {
  return useEntityOptions("pessoas", { papel: opts.papel });
}

export function useEmpreendimentos() {
  return useEntityOptions("empreendimentos");
}

export function useObrasEntity(
  opts: { finalidade?: EntityFilters["finalidade"] } = {}
) {
  return useEntityOptions("obras", { finalidade: opts.finalidade ?? "todas" });
}

export function useLotes(opts: {
  empreendimentoId?: string;
  empreendimentoNome?: string;
} = {}) {
  return useEntityOptions("lotes", opts);
}

export function useUsuarios() {
  return useEntityOptions("usuarios");
}

export function useContasBancarias() {
  return useEntityOptions("contas_bancarias");
}

export function useInsumos() {
  return useEntityOptions("insumos");
}

export function useComposicoes() {
  return useEntityOptions("composicoes");
}

export function useNucleos(opts: { cidade?: string } = {}) {
  return useEntityOptions("nucleos", opts);
}

export function useVeiculosComunicacao() {
  return useEntityOptions("veiculos_comunicacao");
}

export function useEmpresasEntity() {
  return useEntityOptions("empresas");
}

export function useCartorios() {
  return useEntityOptions("cartorios");
}

export function useBancos() {
  return useEntityOptions("bancos");
}

export function useCentrosCusto(opts: { incluirEmpresa?: boolean } = {}) {
  return useEntityOptions("centros_custo", {
    incluirEmpresa: opts.incluirEmpresa ?? true,
  });
}

export function useCategoriasFinanceiras() {
  return useEntityOptions("categorias_financeiras");
}

/** Alias: useObras() do prompt — não conflitar com o store `useObras`. */
export { useObrasEntity as useObrasList };
