import type { EntityKind, EntityMeta } from "./types";

export const ENTITY_META: Record<EntityKind, EntityMeta> = {
  pessoas: {
    kind: "pessoas",
    labelSingular: "pessoa",
    labelPlural: "pessoas",
    emptyMessage: "Nenhuma pessoa cadastrada. Cadastrar agora",
    createHref: "/cadastros/pessoas?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  empreendimentos: {
    kind: "empreendimentos",
    labelSingular: "empreendimento",
    labelPlural: "empreendimentos",
    emptyMessage: "Nenhum empreendimento cadastrado. Cadastrar agora",
    createHref: "/empreendimentos?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  obras: {
    kind: "obras",
    labelSingular: "obra",
    labelPlural: "obras",
    emptyMessage: "Nenhuma obra cadastrada. Cadastrar agora",
    createHref: "/obras?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  lotes: {
    kind: "lotes",
    labelSingular: "lote",
    labelPlural: "lotes",
    emptyMessage: "Nenhum lote neste empreendimento. Cadastrar agora",
    createHref: "/empreendimentos",
    createLabel: "+ Cadastrar novo",
  },
  usuarios: {
    kind: "usuarios",
    labelSingular: "usuário",
    labelPlural: "usuários",
    emptyMessage: "Nenhum usuário ativo. Cadastrar agora",
    createHref: "/usuarios?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  contas_bancarias: {
    kind: "contas_bancarias",
    labelSingular: "conta bancária",
    labelPlural: "contas bancárias",
    emptyMessage: "Nenhuma conta bancária cadastrada. Cadastrar agora",
    createHref: "/financeiro/contas?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  insumos: {
    kind: "insumos",
    labelSingular: "insumo",
    labelPlural: "insumos",
    emptyMessage: "Nenhum insumo cadastrado. Cadastrar agora",
    createHref: "/catalogo?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  composicoes: {
    kind: "composicoes",
    labelSingular: "composição",
    labelPlural: "composições",
    emptyMessage: "Nenhuma composição cadastrada. Cadastrar agora",
    createHref: "/catalogo?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  nucleos: {
    kind: "nucleos",
    labelSingular: "núcleo / bairro",
    labelPlural: "núcleos",
    emptyMessage: "Nenhum núcleo cadastrado. Cadastrar agora",
    createHref: "/nucleos?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  veiculos_comunicacao: {
    kind: "veiculos_comunicacao",
    labelSingular: "veículo / campanha",
    labelPlural: "veículos de comunicação",
    emptyMessage: "Nenhum veículo de comunicação cadastrado. Cadastrar agora",
    createHref: "/veiculos-comunicacao?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  empresas: {
    kind: "empresas",
    labelSingular: "empresa",
    labelPlural: "empresas",
    emptyMessage: "Nenhuma empresa cadastrada. Cadastrar agora",
    createHref: "/configuracoes",
    createLabel: "+ Cadastrar novo",
  },
  cartorios: {
    kind: "cartorios",
    labelSingular: "cartório",
    labelPlural: "cartórios",
    emptyMessage: "Nenhum cartório cadastrado. Cadastrar agora",
    createHref: "/cartorios?novo=1",
    createLabel: "+ Cadastrar novo",
  },
  bancos: {
    kind: "bancos",
    labelSingular: "banco",
    labelPlural: "bancos",
    emptyMessage: "Nenhum banco na lista",
  },
  centros_custo: {
    kind: "centros_custo",
    labelSingular: "centro de custo",
    labelPlural: "centros de custo",
    emptyMessage: "Nenhuma obra/empresa. Cadastre uma obra",
    createHref: "/obras?novo=1",
    createLabel: "+ Cadastrar obra",
  },
  categorias_financeiras: {
    kind: "categorias_financeiras",
    labelSingular: "categoria",
    labelPlural: "categorias",
    emptyMessage: "Nenhuma categoria cadastrada. Cadastrar agora",
    createHref: "/financeiro/plano-contas?novo=1",
    createLabel: "+ Cadastrar novo",
  },
};

/** Bancos Febraban comuns (lista estática — sem tabela ainda). */
export const BANCOS_BR: { codigo: string; nome: string }[] = [
  { codigo: "001", nome: "Banco do Brasil" },
  { codigo: "033", nome: "Santander" },
  { codigo: "104", nome: "Caixa Econômica Federal" },
  { codigo: "237", nome: "Bradesco" },
  { codigo: "341", nome: "Itaú Unibanco" },
  { codigo: "422", nome: "Safra" },
  { codigo: "748", nome: "Sicredi" },
  { codigo: "756", nome: "Sicoob" },
  { codigo: "077", nome: "Banco Inter" },
  { codigo: "260", nome: "Nubank" },
  { codigo: "212", nome: "Banco Original" },
  { codigo: "336", nome: "C6 Bank" },
  { codigo: "041", nome: "Banrisul" },
  { codigo: "070", nome: "BRB" },
  { codigo: "136", nome: "Unicred" },
];

export function emptyMessageFor(
  kind: EntityKind,
  papel?: string | string[]
): string {
  if (kind === "pessoas" && papel) {
    const p = Array.isArray(papel) ? papel[0] : papel;
    const map: Record<string, string> = {
      corretor: "Nenhum corretor cadastrado. Cadastrar agora",
      fornecedor: "Nenhum fornecedor cadastrado. Cadastrar agora",
      profissional: "Nenhum profissional cadastrado. Cadastrar agora",
      cliente: "Nenhum cliente cadastrado. Cadastrar agora",
      comprador: "Nenhum comprador cadastrado. Cadastrar agora",
      morador: "Nenhum morador cadastrado. Cadastrar agora",
    };
    return map[p] ?? ENTITY_META.pessoas.emptyMessage;
  }
  return ENTITY_META[kind].emptyMessage;
}

export function createHrefFor(
  kind: EntityKind,
  papel?: string | string[]
): string | undefined {
  if (kind === "pessoas" && papel) {
    const p = Array.isArray(papel) ? papel[0] : papel;
    const map: Record<string, string> = {
      corretor: "/cadastros/corretores?novo=1",
      fornecedor: "/cadastros/fornecedores?novo=1",
      profissional: "/cadastros/profissionais?novo=1",
      cliente: "/cadastros/clientes?novo=1",
      comprador: "/cadastros/pessoas?novo=1",
    };
    return map[p] ?? ENTITY_META.pessoas.createHref;
  }
  return ENTITY_META[kind].createHref;
}
