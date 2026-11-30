/**
 * CRUD dos cadastros base no Supabase (conexões Etapa 3).
 * Fonte da verdade: tabelas. Falha só loga se o cliente não estiver configurado.
 */
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { DEMO_ORG_ID } from "@/lib/persist/store-keys";
import { stableUuid } from "@/lib/persist/stable-uuid";
import { invalidateEntities } from "@/lib/entities/cache";
import type { EntityKind } from "@/lib/entities/types";
import type { Person, PersonPapel, Organization, AppUser } from "@/lib/domain/fase1-types";
import type { ContaBancaria, PlanoConta, Categoria } from "@/lib/domain/financeiro-types";
import type { Insumo, Composicao } from "@/lib/domain/obras-types";
import type { Cartorio } from "@/lib/domain/carteira-types";

export type SoftResult = { ok: boolean; skipped?: boolean; error?: string };

function sb() {
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

function org(orgId?: string) {
  return orgId || DEMO_ORG_ID;
}

function bump(...kinds: EntityKind[]) {
  kinds.forEach((k) => invalidateEntities(k));
}

export function newCadastroId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return stableUuid(`new:${Date.now()}:${Math.random()}`);
}

/* ---------- Empresas ---------- */

export async function upsertEmpresa(
  e: Organization,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(e.id);
  const { error } = await client.from("organizations").upsert(
    {
      id,
      razao_social: e.razaoSocial,
      nome_fantasia: e.nomeFantasia,
      cnpj: e.cnpj,
      telefone: e.telefone,
      email: e.email,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  bump("empresas");
  void orgId;
  return { ok: true };
}

/* ---------- Usuários ---------- */

export async function upsertUsuario(
  u: AppUser,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const oid = org(orgId);
  const id = stableUuid(u.id);
  const { error } = await client.from("users").upsert(
    {
      id,
      organization_id: oid,
      nome: u.nome,
      email: u.email,
      status: u.status,
      chave: u.chave,
      profile_id: u.profileId ? stableUuid(u.profileId) : null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  bump("usuarios");
  return { ok: true };
}

/* ---------- Pessoas + papéis ---------- */

export async function upsertPessoa(
  p: Person,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const oid = org(orgId);
  const id = stableUuid(p.id);
  const { error } = await client.from("people").upsert(
    {
      id,
      organization_id: oid,
      tipo: p.tipo,
      status: p.status,
      nome: p.nome,
      nome_fantasia: p.nomeFantasia ?? null,
      documento: p.documento || null,
      telefone1: p.telefone1 ?? null,
      celular: p.celular ?? null,
      email: p.email ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };

  await client.from("person_roles").delete().eq("person_id", id);
  if (p.papeis?.length) {
    const { error: re } = await client.from("person_roles").insert(
      p.papeis.map((papel) => ({ person_id: id, papel }))
    );
    if (re) return { ok: false, error: re.message };
  }
  bump("pessoas");
  return { ok: true };
}

export async function softDeletePessoa(
  personId: string,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  void orgId;
  const { error } = await client
    .from("people")
    .update({ status: "inativo", updated_at: new Date().toISOString() })
    .eq("id", stableUuid(personId));
  if (error) return { ok: false, error: error.message };
  bump("pessoas");
  return { ok: true };
}

/* ---------- Cartórios ---------- */

export async function upsertCartorio(
  c: Cartorio,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(c.id);
  const { error } = await client.from("cartorios").upsert(
    {
      id,
      organization_id: org(orgId),
      nome: c.nome,
      cidade: c.cidade,
      uf: c.uf,
      contato: c.contato ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  bump("cartorios");
  return { ok: true };
}

/* ---------- Núcleos ---------- */

export type NucleoRow = {
  id: string;
  nome: string;
  bairro?: string;
  cidade: string;
  uf: string;
  modalidade?: string;
  tipo?: string;
  status?: string;
  ativo?: boolean;
  lotes?: number;
};

export async function listNucleos(orgId?: string): Promise<NucleoRow[]> {
  const client = sb();
  if (!client) return [];
  const { data, error } = await client
    .from("nucleos")
    .select("*")
    .eq("organization_id", org(orgId))
    .is("deleted_at", null)
    .order("nome");
  if (error || !data) return [];
  return data.map((r) => ({
    id: String(r.id),
    nome: String(r.nome),
    bairro: (r.bairro as string) || undefined,
    cidade: String(r.cidade),
    uf: String(r.uf ?? "SP"),
    modalidade: (r.modalidade as string) || undefined,
    tipo: (r.tipo as string) || undefined,
    status: (r.status as string) || "ativo",
    ativo: r.ativo !== false,
    lotes: r.lotes != null ? Number(r.lotes) : undefined,
  }));
}

export async function upsertNucleo(
  n: NucleoRow,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(n.id);
  const { error } = await client.from("nucleos").upsert(
    {
      id,
      organization_id: org(orgId),
      nome: n.nome,
      bairro: n.bairro ?? n.nome,
      cidade: n.cidade,
      uf: n.uf,
      modalidade: n.modalidade ?? null,
      tipo: n.tipo ?? null,
      status: n.status ?? "ativo",
      ativo: n.ativo !== false,
      lotes: n.lotes ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  bump("nucleos");
  return { ok: true };
}

/* ---------- Índices (catálogo) + cotações ---------- */

export type IndiceRow = {
  id: string;
  codigo: string;
  nome: string;
  fonte?: string;
  ativo?: boolean;
};

export async function listIndices(orgId?: string): Promise<IndiceRow[]> {
  const client = sb();
  if (!client) return [];
  const { data, error } = await client
    .from("indices")
    .select("*")
    .eq("organization_id", org(orgId))
    .order("codigo");
  if (error || !data) return [];
  return data.map((r) => ({
    id: String(r.id),
    codigo: String(r.codigo),
    nome: String(r.nome),
    fonte: (r.fonte as string) || undefined,
    ativo: r.ativo !== false,
  }));
}

export async function upsertIndice(
  i: IndiceRow,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(i.id);
  const { error } = await client.from("indices").upsert(
    {
      id,
      organization_id: org(orgId),
      codigo: i.codigo,
      nome: i.nome,
      fonte: i.fonte ?? null,
      ativo: i.ativo !== false,
      status: i.ativo === false ? "inativo" : "ativo",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function upsertIndiceCotacao(
  row: {
    id?: string;
    indice: string;
    competencia: string;
    fator: number;
  },
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(row.id || `${row.indice}:${row.competencia}`);
  const { error } = await client.from("index_quotes").upsert(
    {
      id,
      organization_id: org(orgId),
      indice: row.indice,
      competencia: row.competencia,
      fator: row.fator,
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/* ---------- Veículos de comunicação ---------- */

export type VeiculoRow = {
  id: string;
  nome: string;
  tipo?: string;
  ativo?: boolean;
};

export async function listVeiculos(orgId?: string): Promise<VeiculoRow[]> {
  const client = sb();
  if (!client) return [];
  const { data, error } = await client
    .from("veiculos_comunicacao")
    .select("*")
    .eq("organization_id", org(orgId))
    .order("nome");
  if (error || !data) return [];
  return data.map((r) => ({
    id: String(r.id),
    nome: String(r.nome),
    tipo: (r.tipo as string) || undefined,
    ativo: r.ativo !== false,
  }));
}

export async function upsertVeiculo(
  v: VeiculoRow,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(v.id);
  const { error } = await client.from("veiculos_comunicacao").upsert(
    {
      id,
      organization_id: org(orgId),
      nome: v.nome,
      tipo: v.tipo ?? null,
      ativo: v.ativo !== false,
      status: v.ativo === false ? "inativo" : "ativo",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  bump("veiculos_comunicacao");
  return { ok: true };
}

/* ---------- Contas / plano / categorias (já dual-write; reforço + invalidate) ---------- */

export async function upsertContaBancaria(
  c: ContaBancaria,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(c.id);
  const { error } = await client.from("contas_bancarias").upsert(
    {
      id,
      organization_id: org(orgId),
      nome: c.nome,
      banco: c.banco ?? null,
      tipo: c.tipo,
      proprietario: c.proprietario,
      data_inicial: c.dataInicial,
      valor_inicial: c.valorInicial,
      saldo: c.saldo,
      ativa: c.ativa,
      bloqueio_ate: c.bloqueioAte ?? null,
      boleto: c.boleto ?? false,
      agencia: c.agencia ?? null,
      conta: c.contaNumero ?? null,
      carteira: c.carteira ?? null,
      convenio: c.convenio ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  bump("contas_bancarias");
  return { ok: true };
}

export async function upsertPlanoConta(
  p: PlanoConta,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("planos_conta").upsert(
    {
      id: stableUuid(p.id),
      organization_id: org(orgId),
      nome: p.nome,
      fluxo: p.fluxo,
      grupo_resultados: p.grupoResultados,
      ativo: p.ativo,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function upsertCategoria(
  c: Categoria,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("categorias_financeiras").upsert(
    {
      id: stableUuid(c.id),
      organization_id: org(orgId),
      nome: c.nome,
      plano_id: stableUuid(c.planoId),
      classificacao_obra: c.classificacaoObra ?? null,
      ativo: c.ativo,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  bump("categorias_financeiras");
  return { ok: true };
}

/* ---------- Insumos / composições ---------- */

export async function upsertInsumo(
  i: Insumo,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const { error } = await client.from("insumos").upsert(
    {
      id: stableUuid(i.id),
      organization_id: org(orgId),
      codigo: i.codigo,
      descricao: i.descricao,
      grupo: i.grupo,
      unidade: i.unidade,
      tipo: i.tipo ?? null,
      base: i.base,
      custo_unitario: i.custoUnitario,
      favorito: i.favorito,
      ativo: i.ativo,
      observacoes: i.observacoes ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  bump("insumos");
  return { ok: true };
}

export async function upsertComposicao(
  c: Composicao,
  orgId?: string
): Promise<SoftResult> {
  const client = sb();
  if (!client) return { ok: true, skipped: true };
  const id = stableUuid(c.id);
  const { error } = await client.from("composicoes").upsert(
    {
      id,
      organization_id: org(orgId),
      codigo: c.codigo,
      descricao: c.descricao,
      unidade: c.unidade,
      tipo: c.tipo ?? null,
      base: c.base,
      descricao_detalhada: c.descricaoDetalhada ?? null,
      favorito: c.favorito,
      ativo: c.ativo,
      bdi_pct: c.bdiPct,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) return { ok: false, error: error.message };
  await client.from("composicao_itens").delete().eq("composicao_id", id);
  if (c.itens?.length) {
    const { error: ie } = await client.from("composicao_itens").insert(
      c.itens.map((it, ordem) => ({
        id: stableUuid(it.id),
        composicao_id: id,
        insumo_id: stableUuid(it.insumoId),
        coeficiente: it.coeficiente,
        ordem,
      }))
    );
    if (ie) return { ok: false, error: ie.message };
  }
  bump("composicoes", "insumos");
  return { ok: true };
}

/** Seed mínimo de índices padrão (IGP-M, IPCA, INCC) se a tabela estiver vazia. */
export async function ensureIndicesPadrao(orgId?: string): Promise<void> {
  const existing = await listIndices(orgId);
  if (existing.length) return;
  const padrao = [
    { codigo: "IGPM", nome: "IGP-M", fonte: "FGV" },
    { codigo: "IPCA", nome: "IPCA", fonte: "IBGE" },
    { codigo: "INCC", nome: "INCC", fonte: "FGV" },
  ];
  for (const p of padrao) {
    await upsertIndice(
      {
        id: stableUuid(`indice:${p.codigo}`),
        codigo: p.codigo,
        nome: p.nome,
        fonte: p.fonte,
        ativo: true,
      },
      orgId
    );
  }
}

const VEICULOS_PADRAO = [
  { nome: "Indicação", tipo: "indicacao" },
  { nome: "WhatsApp", tipo: "digital" },
  { nome: "Anúncio Facebook", tipo: "digital" },
  { nome: "Placa na obra", tipo: "offline" },
  { nome: "Corretor parceiro", tipo: "parceiro" },
];

/** Seed de veículos se a tabela estiver vazia. */
export async function ensureVeiculosPadrao(orgId?: string): Promise<void> {
  const existing = await listVeiculos(orgId);
  if (existing.length) return;
  for (const v of VEICULOS_PADRAO) {
    await upsertVeiculo(
      {
        id: stableUuid(`veiculo:${v.nome}`),
        nome: v.nome,
        tipo: v.tipo,
        ativo: true,
      },
      orgId
    );
  }
}

export type { PersonPapel };
