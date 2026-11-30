/**
 * Overlay cadastros + empreendimentos + cadeia de venda (Etapas 3–5).
 */
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { DEMO_ORG_ID } from "@/lib/persist/store-keys";
import type { AppUser, Fase1State, Organization, Person } from "@/lib/domain/fase1-types";
import type {
  BankSlip,
  BankSlipStatus,
  CarteiraState,
  Cartorio,
  Contract,
  ContractStatus,
  Development,
  DevelopmentModalidade,
  DevelopmentStatus,
  DevelopmentTipo,
  Installment,
  InstallmentStatus,
  Lot,
  LotStatus,
  PaymentPlan,
} from "@/lib/domain/carteira-types";
import type {
  FluxoState,
  JornadaColuna,
  Lead,
  LeadOrigem,
  Proposal,
} from "@/lib/domain/fluxo-types";
import { ensureIndicesPadrao } from "./repo";

function client() {
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

export async function loadFase1CadastrosFromTables(
  orgId: string = DEMO_ORG_ID
): Promise<Partial<Fase1State> | null> {
  const sb = client();
  if (!sb) return null;

  await ensureIndicesPadrao(orgId).catch(() => undefined);

  const [orgRes, peopleRes, rolesRes, usersRes] = await Promise.all([
    sb
      .from("organizations")
      .select("id, razao_social, nome_fantasia, cnpj, telefone, email")
      .eq("id", orgId)
      .maybeSingle(),
    sb
      .from("people")
      .select(
        "id, tipo, status, nome, nome_fantasia, documento, telefone1, celular, email, created_at"
      )
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    sb.from("person_roles").select("person_id, papel"),
    sb
      .from("users")
      .select("id, nome, email, status, chave, profile_id, organization_id")
      .eq("organization_id", orgId)
      .is("deleted_at", null),
  ]);

  const patch: Partial<Fase1State> = {};
  let any = false;

  if (orgRes.data && !orgRes.error) {
    any = true;
    const o = orgRes.data;
    patch.organization = {
      id: String(o.id),
      razaoSocial: String(o.razao_social),
      nomeFantasia: String(o.nome_fantasia ?? o.razao_social),
      cnpj: String(o.cnpj ?? ""),
      telefone: String(o.telefone ?? ""),
      email: String(o.email ?? ""),
      advogadoNome: "",
      advogadoOab: "",
    } satisfies Organization;
  }

  if (peopleRes.data?.length && !peopleRes.error) {
    any = true;
    const rolesByPerson = new Map<string, string[]>();
    for (const r of rolesRes.data ?? []) {
      const pid = String((r as { person_id: string }).person_id);
      const papel = String((r as { papel: string }).papel);
      const list = rolesByPerson.get(pid) ?? [];
      list.push(papel);
      rolesByPerson.set(pid, list);
    }
    patch.people = peopleRes.data.map((p) => {
      const id = String(p.id);
      return {
        id,
        tipo: (p.tipo as Person["tipo"]) || "fisica",
        status: String(p.status ?? "ativo"),
        nome: String(p.nome),
        nomeFantasia: (p.nome_fantasia as string) || undefined,
        documento: String(p.documento ?? ""),
        papeis: (rolesByPerson.get(id) ?? ["cliente"]) as Person["papeis"],
        telefone1: (p.telefone1 as string) || undefined,
        celular: (p.celular as string) || undefined,
        email: (p.email as string) || undefined,
        createdAt: String(p.created_at ?? new Date().toISOString()),
      } satisfies Person;
    });
  }

  if (usersRes.data?.length && !usersRes.error) {
    any = true;
    patch.users = usersRes.data.map(
      (u) =>
        ({
          id: String(u.id),
          nome: String(u.nome),
          email: String(u.email),
          status: (u.status as AppUser["status"]) || "ativo",
          chave: Boolean(u.chave),
          profileId: String(u.profile_id ?? ""),
          organizationIds: [String(u.organization_id ?? orgId)],
        }) satisfies AppUser
    );
  }

  return any ? patch : null;
}

export async function loadCarteiraCadastrosFromTables(
  orgId: string = DEMO_ORG_ID
): Promise<Partial<CarteiraState> | null> {
  const sb = client();
  if (!sb) return null;

  const [cartRes, quotesRes, devRes, lotsRes, plansRes, plantsRes] =
    await Promise.all([
      sb
        .from("cartorios")
        .select("id, nome, cidade, uf, contato")
        .eq("organization_id", orgId),
      sb
        .from("index_quotes")
        .select("id, indice, competencia, fator")
        .eq("organization_id", orgId),
      sb
        .from("developments")
        .select(
          "id, codigo, nome, tipo, modalidade, status, cidade, uf, bairro, cep, area_total, qtd_quadras, qtd_lotes, observacoes, dias_mora, taxa_mora_mes, taxa_multa, dia_multa, conta_corrente_padrao, admin_razao, admin_cnpj, admin_endereco, nucleo_id, cartorio_id"
        )
        .eq("organization_id", orgId)
        .is("deleted_at", null),
      sb
        .from("lots")
        .select(
          "id, development_id, quadra, lote, area, padrao, custo, valor, valor_m2, status, bloqueia_venda, bloqueia_financeiro, frente, fundo, direita, esquerda, matricula"
        )
        .eq("organization_id", orgId)
        .is("deleted_at", null),
      sb
        .from("payment_plans")
        .select(
          "id, nome, development_id, entradas, prestacoes, moeda_ref, moeda_residuo, data_base, series, ativo"
        )
        .eq("organization_id", orgId),
      sb
        .from("development_plants")
        .select("development_id, arquivo_url, preview_url, autor")
        .eq("organization_id", orgId),
    ]);

  const patch: Partial<CarteiraState> = {};
  let any = false;

  if (cartRes.data?.length && !cartRes.error) {
    any = true;
    patch.cartorios = cartRes.data.map(
      (c) =>
        ({
          id: String(c.id),
          nome: String(c.nome),
          cidade: String(c.cidade),
          uf: String(c.uf),
          contato: (c.contato as string) || undefined,
        }) satisfies Cartorio
    );
  }

  if (quotesRes.data?.length && !quotesRes.error) {
    any = true;
    patch.indices = quotesRes.data.map((q) => ({
      id: String(q.id),
      indice: String(q.indice),
      competencia: String(q.competencia),
      fator: Number(q.fator),
    }));
  }

  const cartById = new Map(
    (patch.cartorios ?? []).map((c) => [c.id, c] as const)
  );

  const plantByDev = new Map<
    string,
    { nome: string; sampleId?: string; savedAt: string; labelCount?: number }
  >();
  if (plantsRes.data?.length && !plantsRes.error) {
    for (const p of plantsRes.data) {
      const did = String(p.development_id);
      const arquivo = String(p.arquivo_url ?? "");
      const sampleId = arquivo.startsWith("sample:")
        ? arquivo.slice("sample:".length)
        : undefined;
      const autor = String(p.autor ?? "");
      const labelMatch = /labels:(\d+)/.exec(autor);
      const atMatch = /at:([^;]+)/.exec(autor);
      plantByDev.set(did, {
        nome: String(p.preview_url || sampleId || "planta.dxf"),
        sampleId,
        savedAt: atMatch?.[1] || new Date().toISOString(),
        labelCount: labelMatch ? Number(labelMatch[1]) : undefined,
      });
    }
  }

  if (devRes.data?.length && !devRes.error) {
    any = true;
    patch.developments = devRes.data.map((d) => {
      const id = String(d.id);
      const cart = d.cartorio_id
        ? cartById.get(String(d.cartorio_id))
        : undefined;
      const planta = plantByDev.get(id);
      return {
        id,
        codigo: String(d.codigo),
        nome: String(d.nome),
        tipo: (d.tipo as DevelopmentTipo) || "loteamento",
        modalidade:
          (d.modalidade as DevelopmentModalidade) || "loteamento",
        status: (d.status as DevelopmentStatus) || "em_andamento",
        cidade: String(d.cidade ?? ""),
        uf: String(d.uf ?? "SP"),
        bairro: (d.bairro as string) || undefined,
        cep: (d.cep as string) || undefined,
        areaTotal:
          d.area_total != null ? String(d.area_total) : undefined,
        qtdQuadras: Number(d.qtd_quadras ?? 0),
        qtdLotes: Number(d.qtd_lotes ?? 0),
        observacoes: (d.observacoes as string) || undefined,
        diasMora: Number(d.dias_mora ?? 0),
        taxaMoraMes: Number(d.taxa_mora_mes ?? 0),
        taxaMulta: Number(d.taxa_multa ?? 0),
        diaMulta: Number(d.dia_multa ?? 0),
        contaCorrentePadrao:
          (d.conta_corrente_padrao as string) || undefined,
        adminRazao: (d.admin_razao as string) || undefined,
        adminCnpj: (d.admin_cnpj as string) || undefined,
        adminEndereco: (d.admin_endereco as string) || undefined,
        nucleoId: d.nucleo_id ? String(d.nucleo_id) : undefined,
        cartorioId: d.cartorio_id ? String(d.cartorio_id) : undefined,
        cartorioNome: cart?.nome,
        cartorioCidade: cart?.cidade,
        cartorioUf: cart?.uf,
        cartorioContato: cart?.contato,
        empresaId: orgId,
        plantaDxf: planta,
      } satisfies Development;
    });
  }

  if (lotsRes.data?.length && !lotsRes.error) {
    any = true;
    const nameByDev = new Map(
      (patch.developments ?? []).map((d) => [d.id, d.nome] as const)
    );
    patch.lots = lotsRes.data.map((l) => {
      const developmentId = String(l.development_id);
      return {
        id: String(l.id),
        developmentId,
        empNome: nameByDev.get(developmentId) ?? "",
        quadra: String(l.quadra),
        lote: String(l.lote),
        area: Number(l.area ?? 0),
        padrao: (l.padrao as string) || undefined,
        custo: Number(l.custo ?? 0),
        valor: Number(l.valor ?? 0),
        valorM2: Number(l.valor_m2 ?? 0),
        status: (l.status as LotStatus) || "disponivel",
        bloqueiaVenda: Boolean(l.bloqueia_venda),
        bloqueiaFinanceiro: Boolean(l.bloqueia_financeiro),
        frente: (l.frente as string) || undefined,
        fundo: (l.fundo as string) || undefined,
        direita: (l.direita as string) || undefined,
        esquerda: (l.esquerda as string) || undefined,
        matricula: (l.matricula as string) || undefined,
      } satisfies Lot;
    });
  }

  if (plansRes.data?.length && !plansRes.error) {
    any = true;
    patch.paymentPlans = plansRes.data.map(
      (p) =>
        ({
          id: String(p.id),
          nome: String(p.nome),
          developmentId: p.development_id
            ? String(p.development_id)
            : undefined,
          entradas: Number(p.entradas ?? 0),
          prestacoes: Number(p.prestacoes ?? 0),
          moedaRef: String(p.moeda_ref ?? "BRL"),
          moedaResiduo: String(p.moeda_residuo ?? "BRL"),
          dataBase: String(p.data_base ?? new Date().toISOString().slice(0, 10)),
          series: String(p.series ?? "mensal"),
          ativo: p.ativo !== false,
        }) satisfies PaymentPlan
    );
  }

  const venda = await loadCarteiraVendaFromTables(orgId, patch);
  if (venda) {
    any = true;
    Object.assign(patch, venda);
  }

  return any ? patch : null;
}

/** Contratos, parcelas, boletos e comissões (Etapa 5). */
async function loadCarteiraVendaFromTables(
  orgId: string,
  base: Partial<CarteiraState>
): Promise<Partial<CarteiraState> | null> {
  const sb = client();
  if (!sb) return null;

  const [ctRes, clRes, cbRes, instRes, slipRes, linkRes, comRes] =
    await Promise.all([
      sb
        .from("contracts")
        .select(
          "id, numero, development_id, status, preco, data_contrato, data_primeira_parcela, tipo_reajuste, mes_base, multa_pct, taxa_mora_mes, dias_tolerancia, desconto_pontualidade_pct, dia_limite_desconto, emite_boleto"
        )
        .eq("organization_id", orgId)
        .is("deleted_at", null),
      sb.from("contract_lots").select("contract_id, lot_id"),
      sb
        .from("contract_buyers")
        .select("contract_id, person_id, papel"),
      sb
        .from("installments")
        .select(
          "id, contract_id, tipo, n, vencimento, valor, juros, multa, correcao, despesa_bancaria, desconto, status, nosso_numero, pago_em"
        )
        .eq("organization_id", orgId)
        .is("deleted_at", null),
      sb
        .from("bank_slips")
        .select(
          "id, contract_id, nosso_numero, banco, valor, vencimento, status, remittance_id"
        )
        .eq("organization_id", orgId)
        .is("deleted_at", null),
      sb
        .from("bank_slip_installments")
        .select("bank_slip_id, installment_id"),
      sb
        .from("comissoes")
        .select(
          "id, corretor_nome, venda_ref, valor_previsto, valor_liberado, valor_pago, status, contract_id"
        )
        .eq("organization_id", orgId),
    ]);

  if (
    (!ctRes.data || ctRes.error) &&
    (!instRes.data || instRes.error) &&
    (!comRes.data || comRes.error)
  ) {
    return null;
  }

  const patch: Partial<CarteiraState> = {};
  const lotByContract = new Map<string, string>();
  for (const r of clRes.data ?? []) {
    lotByContract.set(String(r.contract_id), String(r.lot_id));
  }
  const buyerByContract = new Map<string, string>();
  for (const r of cbRes.data ?? []) {
    if (String(r.papel) === "principal" || !buyerByContract.has(String(r.contract_id))) {
      buyerByContract.set(String(r.contract_id), String(r.person_id));
    }
  }
  const lotMeta = new Map(
    (base.lots ?? []).map((l) => [l.id, l] as const)
  );
  const devMeta = new Map(
    (base.developments ?? []).map((d) => [d.id, d] as const)
  );

  if (ctRes.data?.length && !ctRes.error) {
    patch.contracts = ctRes.data.map((c) => {
      const id = String(c.id);
      const lotId = lotByContract.get(id) ?? "";
      const lot = lotMeta.get(lotId);
      const dev = devMeta.get(String(c.development_id));
      return {
        id,
        numero: String(c.numero),
        developmentId: String(c.development_id),
        lotId,
        empNome: lot?.empNome || dev?.nome || "",
        quadra: lot?.quadra || "",
        lote: lot?.lote || "",
        compradorId: buyerByContract.get(id) || "",
        compradorNome: "",
        preco: Number(c.preco ?? 0),
        status: (c.status as ContractStatus) || "ativo",
        dataContrato: String(c.data_contrato ?? ""),
        dataPrimeiraParcela: String(c.data_primeira_parcela ?? ""),
        multaPct: Number(c.multa_pct ?? 0),
        taxaMoraMes: Number(c.taxa_mora_mes ?? 0),
        diasTolerancia: Number(c.dias_tolerancia ?? 0),
        descontoPontualidadePct: Number(c.desconto_pontualidade_pct ?? 0),
        diaLimiteDesconto: Number(c.dia_limite_desconto ?? 5),
        emiteBoleto: c.emite_boleto !== false,
        tipoReajuste: String(c.tipo_reajuste ?? "IGPM"),
        mesBase: Number(c.mes_base ?? 1),
      } satisfies Contract;
    });
  }

  const contractById = new Map(
    (patch.contracts ?? []).map((c) => [c.id, c] as const)
  );

  if (instRes.data?.length && !instRes.error) {
    patch.installments = instRes.data.map((p) => {
      const contractId = String(p.contract_id);
      const ct = contractById.get(contractId);
      return {
        id: String(p.id),
        contractId,
        contratoNumero: ct?.numero ?? "",
        compradorNome: ct?.compradorNome ?? "",
        tipo: String(p.tipo),
        n: Number(p.n),
        vencimento: String(p.vencimento),
        valor: Number(p.valor ?? 0),
        juros: Number(p.juros ?? 0),
        multa: Number(p.multa ?? 0),
        correcao: Number(p.correcao ?? 0),
        despesaBancaria: Number(p.despesa_bancaria ?? 0),
        desconto: Number(p.desconto ?? 0),
        status: (p.status as InstallmentStatus) || "em_aberto",
        nossoNumero: (p.nosso_numero as string) || undefined,
        pagoEm: (p.pago_em as string) || undefined,
      } satisfies Installment;
    });
  }

  const slipInst = new Map<string, string>();
  for (const r of linkRes.data ?? []) {
    slipInst.set(String(r.bank_slip_id), String(r.installment_id));
  }

  if (slipRes.data?.length && !slipRes.error) {
    patch.bankSlips = slipRes.data.map((b) => {
      const id = String(b.id);
      const contractId = String(b.contract_id);
      const ct = contractById.get(contractId);
      return {
        id,
        installmentId: slipInst.get(id) ?? "",
        contractId,
        contratoNumero: ct?.numero ?? "",
        nossoNumero: String(b.nosso_numero),
        banco: String(b.banco),
        valor: Number(b.valor ?? 0),
        vencimento: String(b.vencimento),
        status: (b.status as BankSlipStatus) || "gerado",
        remessaId: b.remittance_id ? String(b.remittance_id) : undefined,
      } satisfies BankSlip;
    });
  }

  if (comRes.data?.length && !comRes.error) {
    patch.comissoes = comRes.data.map((c) => ({
      id: String(c.id),
      corretorNome: String(c.corretor_nome ?? ""),
      vendaRef: String(c.venda_ref ?? ""),
      valorPrevisto: Number(c.valor_previsto ?? 0),
      valorLiberado: Number(c.valor_liberado ?? 0),
      valorPago: Number(c.valor_pago ?? 0),
      status: (c.status as "prevista" | "liberada" | "paga") || "prevista",
    }));
  }

  return Object.keys(patch).length ? patch : null;
}

export async function loadFluxoFromTables(
  orgId: string = DEMO_ORG_ID
): Promise<Partial<FluxoState> | null> {
  const sb = client();
  if (!sb) return null;

  const [leadsRes, propRes] = await Promise.all([
    sb
      .from("leads")
      .select(
        "id, nome, telefone, email, origem, responsavel, etapa, observacoes, campanha, bairro, created_at"
      )
      .eq("organization_id", orgId)
      .is("deleted_at", null),
    sb
      .from("proposals")
      .select(
        "id, lead_id, lot_id, valor, entrada, parcelas, validade, status, responsavel"
      )
      .eq("organization_id", orgId)
      .is("deleted_at", null),
  ]);

  const patch: Partial<FluxoState> = {};
  let any = false;

  if (leadsRes.data?.length && !leadsRes.error) {
    any = true;
    patch.leads = leadsRes.data.map(
      (l) =>
        ({
          id: String(l.id),
          nome: String(l.nome),
          telefone: String(l.telefone),
          email: (l.email as string) || undefined,
          origem: (l.origem as LeadOrigem) || "manual",
          campanha: (l.campanha as string) || undefined,
          bairro: (l.bairro as string) || undefined,
          responsavel: String(l.responsavel ?? "Atendimento"),
          etapa: (l.etapa as JornadaColuna) || "novo_contato",
          criadoEm: String(l.created_at ?? new Date().toISOString()).slice(
            0,
            10
          ),
          observacoes: (l.observacoes as string) || undefined,
          empresaId: orgId,
        }) satisfies Lead
    );
  }

  if (propRes.data?.length && !propRes.error) {
    any = true;
    patch.proposals = propRes.data.map(
      (p) =>
        ({
          id: String(p.id),
          leadId: p.lead_id ? String(p.lead_id) : undefined,
          cliente: "",
          empNome: "",
          lotId: p.lot_id ? String(p.lot_id) : undefined,
          loteLabel: "",
          valor: Number(p.valor ?? 0),
          entrada: Number(p.entrada ?? 0),
          parcelas: Number(p.parcelas ?? 0),
          validade: String(p.validade ?? ""),
          status: (p.status as Proposal["status"]) || "aberta",
          responsavel: String(p.responsavel ?? ""),
          empresaId: orgId,
        }) satisfies Proposal
    );
  }

  return any ? patch : null;
}
