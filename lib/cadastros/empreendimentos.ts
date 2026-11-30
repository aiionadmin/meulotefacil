/**
 * Empreendimento / lote / planta / plano de pagamento (conexões Etapa 4).
 */
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { DEMO_ORG_ID } from "@/lib/persist/store-keys";
import { stableUuid } from "@/lib/persist/stable-uuid";
import { invalidateEntities } from "@/lib/entities/cache";
import type {
  Development,
  Lot,
  LotStatus,
  PaymentPlan,
} from "@/lib/domain/carteira-types";
import type { SoftResult } from "./repo";

function sb() {
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

function org(orgId?: string) {
  return orgId || DEMO_ORG_ID;
}

function bumpEmps() {
  invalidateEntities("empreendimentos");
  invalidateEntities("lotes");
  invalidateEntities("centros_custo");
}

export async function upsertDevelopment(
  d: Development,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(d.id);
  const oid = org(orgId);
  const areaNum =
    d.areaTotal != null && d.areaTotal !== ""
      ? Number(String(d.areaTotal).replace(/[^\d.,]/g, "").replace(",", "."))
      : null;

  const { error } = await client.from("developments").upsert(
    {
      id,
      organization_id: oid,
      codigo: d.codigo,
      nome: d.nome,
      tipo: d.tipo,
      modalidade: d.modalidade,
      status: d.status,
      cidade: d.cidade,
      uf: d.uf,
      bairro: d.bairro ?? null,
      cep: d.cep ?? null,
      area_total: Number.isFinite(areaNum) ? areaNum : null,
      qtd_quadras: d.qtdQuadras ?? 0,
      qtd_lotes: d.qtdLotes ?? 0,
      observacoes: d.observacoes ?? null,
      dias_mora: d.diasMora ?? 0,
      taxa_mora_mes: d.taxaMoraMes ?? 0,
      taxa_multa: d.taxaMulta ?? 0,
      dia_multa: d.diaMulta ?? 0,
      conta_corrente_padrao: d.contaCorrentePadrao ?? null,
      admin_razao: d.adminRazao ?? null,
      admin_cnpj: d.adminCnpj ?? null,
      admin_endereco: d.adminEndereco ?? null,
      nucleo_id: d.nucleoId ? stableUuid(d.nucleoId) : null,
      cartorio_id: d.cartorioId ? stableUuid(d.cartorioId) : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };

  if (d.plantaDxf) {
    await upsertDevelopmentPlantMeta(d.id, d.plantaDxf, oid);
  }

  bumpEmps();
  return { ok: true };
}

export async function softDeleteDevelopment(
  developmentId: string,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  void orgId;
  const { error } = await client
    .from("developments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", stableUuid(developmentId));
  if (error) return { ok: false, error: error.message };
  bumpEmps();
  return { ok: true };
}

export async function upsertLot(
  lot: Lot,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("lots").upsert(
    {
      id: stableUuid(lot.id),
      organization_id: org(orgId),
      development_id: stableUuid(lot.developmentId),
      quadra: lot.quadra,
      lote: lot.lote,
      area: lot.area,
      padrao: lot.padrao ?? null,
      custo: lot.custo ?? 0,
      valor: lot.valor,
      valor_m2: lot.valorM2,
      status: lot.status,
      bloqueia_venda: lot.bloqueiaVenda,
      bloqueia_financeiro: lot.bloqueiaFinanceiro,
      frente: lot.frente ?? null,
      fundo: lot.fundo ?? null,
      direita: lot.direita ?? null,
      esquerda: lot.esquerda ?? null,
      matricula: lot.matricula ?? null,
      updated_at: new Date().toISOString(),
      deleted_at: null,
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  invalidateEntities("lotes");
  return { ok: true };
}

export async function upsertLotsBatch(
  lots: Lot[],
  orgId?: string
): Promise<SoftResult> {
  if (!lots.length) return { ok: true };
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const oid = org(orgId);
  const rows = lots.map((lot) => ({
    id: stableUuid(lot.id),
    organization_id: oid,
    development_id: stableUuid(lot.developmentId),
    quadra: lot.quadra,
    lote: lot.lote,
    area: lot.area,
    padrao: lot.padrao ?? null,
    custo: lot.custo ?? 0,
    valor: lot.valor,
    valor_m2: lot.valorM2,
    status: lot.status,
    bloqueia_venda: lot.bloqueiaVenda,
    bloqueia_financeiro: lot.bloqueiaFinanceiro,
    frente: lot.frente ?? null,
    fundo: lot.fundo ?? null,
    direita: lot.direita ?? null,
    esquerda: lot.esquerda ?? null,
    matricula: lot.matricula ?? null,
    updated_at: new Date().toISOString(),
    deleted_at: null,
  }));
  const { error } = await client.from("lots").upsert(rows, { onConflict: "id" });
  if (error) return { ok: false, error: error.message };
  invalidateEntities("lotes");
  bumpEmps();
  return { ok: true };
}

export async function softDeleteLot(
  lotId: string,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  void orgId;
  const { error } = await client
    .from("lots")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", stableUuid(lotId));
  if (error) return { ok: false, error: error.message };
  invalidateEntities("lotes");
  return { ok: true };
}

export async function recordLotStatusChange(
  lotId: string,
  de: LotStatus,
  para: LotStatus,
  motivo: string,
  orgId?: string
): Promise<void> {
  const client = sb();
  if (!client) return;
  await client.from("lot_status_history").insert({
    id: stableUuid(`lh:${lotId}:${para}:${Date.now()}`),
    organization_id: org(orgId),
    lot_id: stableUuid(lotId),
    de_status: de,
    para_status: para,
    motivo,
  });
}

export async function upsertPaymentPlan(
  p: PaymentPlan,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("payment_plans").upsert(
    {
      id: stableUuid(p.id),
      organization_id: org(orgId),
      development_id: p.developmentId ? stableUuid(p.developmentId) : null,
      nome: p.nome,
      entradas: p.entradas,
      prestacoes: p.prestacoes,
      moeda_ref: p.moedaRef,
      moeda_residuo: p.moedaResiduo,
      data_base: p.dataBase || null,
      series: p.series,
      ativo: p.ativo,
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function upsertDevelopmentPlantMeta(
  developmentId: string,
  planta: { nome: string; sampleId?: string; savedAt: string; labelCount?: number },
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(`plant:${developmentId}:1`);
  const arquivo =
    planta.sampleId != null
      ? `sample:${planta.sampleId}`
      : `blob:${planta.nome}`;
  const { error } = await client.from("development_plants").upsert(
    {
      id,
      organization_id: org(orgId),
      development_id: stableUuid(developmentId),
      versao: 1,
      folha: 1,
      arquivo_url: arquivo,
      preview_url: planta.nome,
      autor: `labels:${planta.labelCount ?? 0};at:${planta.savedAt}`,
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
