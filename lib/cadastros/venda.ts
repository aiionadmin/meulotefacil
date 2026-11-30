/**
 * Cadeia de venda (conexões Etapa 5):
 * lead → proposta → contrato → parcelas → boleto → comissão (+ recebimento na baixa).
 */
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { DEMO_ORG_ID } from "@/lib/persist/store-keys";
import { stableUuid } from "@/lib/persist/stable-uuid";
import { invalidateEntities } from "@/lib/entities/cache";
import type {
  BankSlip,
  Contract,
  Installment,
} from "@/lib/domain/carteira-types";
import type { Lead, Proposal } from "@/lib/domain/fluxo-types";
import type { SoftResult } from "./repo";

function sb() {
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

function org(orgId?: string) {
  return orgId || DEMO_ORG_ID;
}

export type ComissaoRow = {
  id: string;
  corretorNome: string;
  vendaRef: string;
  valorPrevisto: number;
  valorLiberado?: number;
  valorPago?: number;
  status: "prevista" | "liberada" | "paga";
  contractId?: string;
  corretorPersonId?: string;
};

export async function upsertLead(
  lead: Lead,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(lead.id);
  const { error } = await client.from("leads").upsert(
    {
      id,
      organization_id: org(orgId),
      nome: lead.nome,
      telefone: lead.telefone,
      email: lead.email ?? null,
      origem: lead.origem,
      responsavel: lead.responsavel,
      etapa: lead.etapa,
      observacoes: lead.observacoes ?? null,
      campanha: lead.campanha ?? null,
      corretor_id: null,
      bairro: lead.bairro ?? null,
      updated_at: new Date().toISOString(),
      deleted_at: null,
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function softDeleteLead(
  leadId: string,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  void orgId;
  const { error } = await client
    .from("leads")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", stableUuid(leadId));
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function upsertProposal(
  p: Proposal,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("proposals").upsert(
    {
      id: stableUuid(p.id),
      organization_id: org(orgId),
      lead_id: p.leadId ? stableUuid(p.leadId) : null,
      lot_id: p.lotId ? stableUuid(p.lotId) : null,
      valor: p.valor,
      entrada: p.entrada,
      parcelas: p.parcelas,
      validade: p.validade || null,
      status: p.status,
      responsavel: p.responsavel,
      updated_at: new Date().toISOString(),
      deleted_at: null,
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function upsertContractSale(
  contract: Contract,
  installments: Installment[],
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const oid = org(orgId);
  const cid = stableUuid(contract.id);

  const { error } = await client.from("contracts").upsert(
    {
      id: cid,
      organization_id: oid,
      numero: contract.numero,
      development_id: stableUuid(contract.developmentId),
      status: contract.status,
      preco: contract.preco,
      data_contrato: contract.dataContrato,
      data_primeira_parcela: contract.dataPrimeiraParcela,
      tipo_reajuste: contract.tipoReajuste,
      mes_base: contract.mesBase,
      multa_pct: contract.multaPct,
      taxa_mora_mes: contract.taxaMoraMes,
      dias_tolerancia: contract.diasTolerancia,
      desconto_pontualidade_pct: contract.descontoPontualidadePct,
      dia_limite_desconto: contract.diaLimiteDesconto,
      emite_boleto: contract.emiteBoleto,
      updated_at: new Date().toISOString(),
      deleted_at: null,
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };

  await client.from("contract_lots").delete().eq("contract_id", cid);
  await client.from("contract_lots").insert({
    id: stableUuid(`cl:${contract.id}:${contract.lotId}`),
    contract_id: cid,
    lot_id: stableUuid(contract.lotId),
  });

  if (contract.compradorId) {
    await client.from("contract_buyers").delete().eq("contract_id", cid);
    const { error: be } = await client.from("contract_buyers").insert({
      id: stableUuid(`cb:${contract.id}:${contract.compradorId}`),
      contract_id: cid,
      person_id: stableUuid(contract.compradorId),
      papel: "principal",
    });
    // FK pode falhar se pessoa ainda só existe no store local
    void be;
  }

  if (installments.length) {
    const rows = installments.map((p) => ({
      id: stableUuid(p.id),
      organization_id: oid,
      contract_id: cid,
      tipo: p.tipo,
      n: p.n,
      vencimento: p.vencimento,
      valor: p.valor,
      juros: p.juros,
      multa: p.multa,
      correcao: p.correcao,
      despesa_bancaria: p.despesaBancaria,
      desconto: p.desconto,
      status: p.status,
      nosso_numero: p.nossoNumero ?? null,
      pago_em: p.pagoEm ?? null,
      updated_at: new Date().toISOString(),
      deleted_at: null,
    }));
    const { error: ie } = await client
      .from("installments")
      .upsert(rows, { onConflict: "id" });
    if (ie) return { ok: false, error: ie.message };
  }

  invalidateEntities("lotes");
  invalidateEntities("empreendimentos");
  return { ok: true };
}

export async function upsertInstallment(
  p: Installment,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("installments").upsert(
    {
      id: stableUuid(p.id),
      organization_id: org(orgId),
      contract_id: stableUuid(p.contractId),
      tipo: p.tipo,
      n: p.n,
      vencimento: p.vencimento,
      valor: p.valor,
      juros: p.juros,
      multa: p.multa,
      correcao: p.correcao,
      despesa_bancaria: p.despesaBancaria,
      desconto: p.desconto,
      status: p.status,
      nosso_numero: p.nossoNumero ?? null,
      pago_em: p.pagoEm ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function upsertBankSlip(
  b: BankSlip,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(b.id);
  const { error } = await client.from("bank_slips").upsert(
    {
      id,
      organization_id: org(orgId),
      contract_id: stableUuid(b.contractId),
      nosso_numero: b.nossoNumero,
      banco: b.banco,
      valor: b.valor,
      vencimento: b.vencimento,
      status: b.status,
      remittance_id: b.remessaId ? stableUuid(b.remessaId) : null,
      updated_at: new Date().toISOString(),
      deleted_at: null,
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  await client.from("bank_slip_installments").delete().eq("bank_slip_id", id);
  await client.from("bank_slip_installments").insert({
    bank_slip_id: id,
    installment_id: stableUuid(b.installmentId),
  });
  return { ok: true };
}

export async function upsertComissao(
  c: ComissaoRow,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("comissoes").upsert(
    {
      id: stableUuid(c.id),
      organization_id: org(orgId),
      contract_id: c.contractId ? stableUuid(c.contractId) : null,
      corretor_person_id: c.corretorPersonId
        ? stableUuid(c.corretorPersonId)
        : null,
      corretor_nome: c.corretorNome,
      venda_ref: c.vendaRef,
      valor_previsto: c.valorPrevisto,
      valor_liberado: c.valorLiberado ?? 0,
      valor_pago: c.valorPago ?? 0,
      status: c.status,
      ativo: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/** Baixa de parcela → marca installment + cria recebimento mínimo. */
export async function registrarBaixaParcela(input: {
  installment: Installment;
  valor: number;
  cliente: string;
  contaId?: string;
  orgId?: string;
}): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const oid = org(input.orgId);
  const instRes = await upsertInstallment(input.installment, oid);
  if (!instRes.ok) return instRes;

  const recId = stableUuid(`rec:${input.installment.id}`);
  const row: Record<string, unknown> = {
    id: recId,
    organization_id: oid,
    faturamento_id: null,
    origem: "contrato",
    contrato_ref: input.installment.contratoNumero,
    parcela: String(input.installment.n),
    vencimento: input.installment.vencimento,
    valor: input.valor,
    valor_recebido: input.valor,
    status: "recebido",
    cliente: input.cliente,
    descricao: `Baixa parcela ${input.installment.contratoNumero}/${input.installment.n}`,
    natureza_id: null,
    centro_label: input.installment.contratoNumero,
    forma: "boleto",
    recebido_em: new Date().toISOString().slice(0, 10),
    conciliado: false,
  };
  if (input.contaId) row.conta_id = stableUuid(input.contaId);
  const { error } = await client.from("recebimentos").upsert(row, {
    onConflict: "id",
  });
  if (error) {
    // não bloqueia a baixa da parcela se o recebimento falhar (ex.: conta obrigatória)
    console.warn("[venda] recebimento", error.message);
  }
  return { ok: true };
}

/** Garante papel comprador na pessoa após venda. */
export async function ensurePapelComprador(
  personId: string,
  orgId?: string
): Promise<void> {
  const client = sb();
  if (!client || !personId) return;
  void orgId;
  const pid = stableUuid(personId);
  const { data } = await client
    .from("person_roles")
    .select("papel")
    .eq("person_id", pid);
  const papeis = (data ?? []).map((r) => String(r.papel));
  if (papeis.includes("comprador")) return;
  await client.from("person_roles").insert({ person_id: pid, papel: "comprador" });
  invalidateEntities("pessoas");
}
