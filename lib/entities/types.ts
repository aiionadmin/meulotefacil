/** Tipos do EntityPicker / hooks únicos (prompt conexões §2.5–2.6). */

export type EntityKind =
  | "pessoas"
  | "empreendimentos"
  | "obras"
  | "lotes"
  | "usuarios"
  | "contas_bancarias"
  | "insumos"
  | "composicoes"
  | "nucleos"
  | "veiculos_comunicacao"
  | "empresas"
  | "cartorios"
  | "bancos"
  | "centros_custo"
  | "categorias_financeiras";

export type PessoaPapel =
  | "cliente"
  | "comprador"
  | "fornecedor"
  | "profissional"
  | "corretor"
  | "socio"
  | "morador"
  | "pre_cadastro";

export type EntityOption = {
  id: string;
  label: string;
  meta?: string;
  /** Campos extras para filtros dependentes / pós-seleção. */
  data?: Record<string, string | number | boolean | null | undefined>;
};

export type EntityFilters = {
  papel?: PessoaPapel | PessoaPapel[];
  empreendimentoId?: string;
  empreendimentoNome?: string;
  cidade?: string;
  /** obras: 'rdo' | 'financeiro' | 'todas' */
  finalidade?: "rdo" | "financeiro" | "todas";
  /** Inclui empresa como opção de centro de custo. */
  incluirEmpresa?: boolean;
};

export type EntityMeta = {
  kind: EntityKind;
  labelSingular: string;
  labelPlural: string;
  emptyMessage: string;
  createHref?: string;
  createLabel?: string;
};
