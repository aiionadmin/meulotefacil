"use client";

import Link from "next/link";
import { useMemo } from "react";
import { SearchSelect } from "@/components/app/SearchSelect";
import { createHrefFor, emptyMessageFor, ENTITY_META } from "@/lib/entities/catalog";
import { useEntityOptions } from "@/lib/entities/hooks";
import type {
  EntityFilters,
  EntityKind,
  EntityOption,
  PessoaPapel,
} from "@/lib/entities/types";
import { cn } from "@/lib/utils";

export type EntityPickerProps = {
  entity: EntityKind;
  /** Valor selecionado (id ou label conforme valueMode). */
  value: string;
  onChange: (value: string, option?: EntityOption) => void;
  /**
   * `id` (padrão): value/onChange usam o id.
   * `label`: compatível com formulários que gravam nome (corretor, favorecido…).
   */
  valueMode?: "id" | "label";
  papel?: PessoaPapel | PessoaPapel[];
  empreendimentoId?: string;
  empreendimentoNome?: string;
  cidade?: string;
  finalidade?: EntityFilters["finalidade"];
  incluirEmpresa?: boolean;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  id?: string;
  /** Esconde o botão + Cadastrar novo. */
  hideCreate?: boolean;
  /** Override do href de cadastro. */
  createHref?: string;
  onCreateClick?: () => void;
  /** Filtra opções após carregar. */
  filterOption?: (o: EntityOption) => boolean;
};

/**
 * Busca única de entidades (prompt conexões §2.5).
 * Usa hooks únicos (`useEntityOptions` / `usePessoas` / …) — sem lista própria por tela.
 */
export function EntityPicker({
  entity,
  value,
  onChange,
  valueMode = "id",
  papel,
  empreendimentoId,
  empreendimentoNome,
  cidade,
  finalidade,
  incluirEmpresa,
  placeholder,
  disabled,
  className,
  id,
  hideCreate,
  createHref,
  onCreateClick,
  filterOption,
}: EntityPickerProps) {
  const filters: EntityFilters = {
    papel,
    empreendimentoId,
    empreendimentoNome,
    cidade,
    finalidade,
    incluirEmpresa,
  };
  const { options: raw, loading } = useEntityOptions(entity, filters);
  const options = useMemo(
    () => (filterOption ? raw.filter(filterOption) : raw),
    [raw, filterOption]
  );

  const meta = ENTITY_META[entity];
  const emptyMsg = emptyMessageFor(entity, papel);
  const href = createHref ?? createHrefFor(entity, papel);

  const selectOptions = useMemo(
    () =>
      options.map((o) => ({
        value: valueMode === "label" ? o.label : o.id,
        label: o.label,
        meta: o.meta,
      })),
    [options, valueMode]
  );

  const handleChange = (v: string) => {
    const opt =
      options.find((o) =>
        valueMode === "label" ? o.label === v : o.id === v
      ) ?? undefined;
    onChange(v, opt);
  };

  const showEmpty = !loading && options.length === 0;

  return (
    <div className={cn("space-y-1", className)}>
      <SearchSelect
        id={id}
        options={selectOptions}
        value={value}
        onChange={handleChange}
        placeholder={
          loading
            ? "Carregando…"
            : placeholder ?? `Buscar ${meta.labelSingular}…`
        }
        emptyLabel={emptyMsg}
        disabled={disabled || loading}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {showEmpty ? (
          <span className="text-muted-foreground">{emptyMsg}</span>
        ) : null}
        {!hideCreate && (href || onCreateClick) ? (
          onCreateClick ? (
            <button
              type="button"
              className="font-medium text-brand underline-offset-2 hover:underline"
              onClick={onCreateClick}
            >
              {meta.createLabel ?? "+ Cadastrar novo"}
            </button>
          ) : href ? (
            <Link
              href={href}
              className="font-medium text-brand underline-offset-2 hover:underline"
            >
              {meta.createLabel ?? "+ Cadastrar novo"}
            </Link>
          ) : null
        ) : null}
      </div>
    </div>
  );
}

export type { EntityKind, EntityOption, PessoaPapel };
