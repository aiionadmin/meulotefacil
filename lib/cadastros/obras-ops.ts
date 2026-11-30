/**
 * Obra / medição / RDO (conexões Etapa 6).
 */
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { DEMO_ORG_ID } from "@/lib/persist/store-keys";
import { stableUuid } from "@/lib/persist/stable-uuid";
import { invalidateEntities } from "@/lib/entities/cache";
import type { Rdo } from "@/lib/domain/obras-types";

export type SoftResult = { ok: boolean; skipped?: boolean; error?: string };

function sb() {
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

function org(orgId?: string) {
  return orgId || DEMO_ORG_ID;
}

export function bumpObras() {
  invalidateEntities("obras");
  invalidateEntities("centros_custo");
}

export async function softDeleteObra(
  obraId: string,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  void orgId;
  const { error } = await client
    .from("obras")
    .update({
      deleted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", stableUuid(obraId));
  if (error) return { ok: false, error: error.message };
  bumpObras();
  return { ok: true };
}

export async function upsertRdo(
  rdo: Rdo,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("rdos").upsert(
    {
      id: stableUuid(rdo.id),
      organization_id: org(orgId),
      obra_id: stableUuid(rdo.obraId),
      numero: rdo.numero,
      data: rdo.data,
      responsavel: rdo.responsavel,
      status: rdo.status,
      motivo_devolucao: rdo.motivoDevolucao ?? null,
      prazo_contratual: rdo.prazoContratual ?? null,
      clima: rdo.clima,
      efetivo: rdo.efetivo,
      equipamentos: rdo.equipamentos,
      atividades: rdo.atividades,
      materiais: rdo.materiais,
      ocorrencias: rdo.ocorrencias,
      efetivo_total: rdo.efetivoTotal ?? 0,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export type MedicaoRow = {
  id: string;
  obraId: string;
  tipo: "obra" | "contrato";
  numero?: number;
  competencia?: string;
  valor: number;
  fisicoPct?: number;
  status?: string;
  fornecedorNome?: string;
  observacoes?: string;
};

export async function upsertMedicao(
  m: MedicaoRow,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("medicoes").upsert(
    {
      id: stableUuid(m.id),
      organization_id: org(orgId),
      obra_id: stableUuid(m.obraId),
      tipo: m.tipo,
      numero: m.numero ?? null,
      competencia: m.competencia ?? null,
      valor: m.valor,
      fisico_pct: m.fisicoPct ?? 0,
      status: m.status ?? "rascunho",
      fornecedor_nome: m.fornecedorNome ?? null,
      observacoes: m.observacoes ?? null,
      ativo: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  bumpObras();
  return { ok: true };
}
