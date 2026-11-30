"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  nucleos as nucleosSeed,
  statusNucleoLabel,
  lotesLabel,
  type Nucleo,
  type StatusNucleo,
  type Modalidade,
  type TipoNucleo,
} from "@/lib/data/nucleos";
import {
  developmentsForNucleo,
  nucleoBairroNome,
} from "@/lib/domain/nucleo-bairro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmpreendimentoMap } from "@/components/app/EmpreendimentoMap";
import { ModuleHeader, ModuleSection } from "@/components/app/ModulePage";
import {
  Field,
  FormDialog,
  fieldControlClass,
  notify,
} from "@/components/app/ModuleToolkit";
import { useCarteira } from "@/lib/store/carteira-store";
import { useNovoParam } from "@/lib/ui/use-novo-param";
import {
  listNucleos,
  newCadastroId,
  upsertNucleo,
  type NucleoRow,
} from "@/lib/cadastros/repo";

function slugify(nome: string, cidade: string) {
  return `${nome}-${cidade}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function rowToNucleo(r: NucleoRow): Nucleo {
  const nome = r.nome;
  const cidade = r.cidade;
  return {
    id: r.id,
    slug: slugify(nome, cidade),
    nome,
    bairro: r.bairro || nome,
    cidade,
    estado: r.uf || "SP",
    modalidade: (r.modalidade as Modalidade) || "REURB-S",
    tipo: (r.tipo as TipoNucleo) || "Loteamento",
    lotes: r.lotes ?? 0,
    status: (r.status as StatusNucleo) || "em_andamento",
    imagem: "/placeholders/empreendimento-1.svg",
  };
}

export default function NucleosPage() {
  const { state } = useCarteira();
  const [remote, setRemote] = useState<Nucleo[]>([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useNovoParam();
  const [form, setForm] = useState({
    nome: "",
    bairro: "",
    cidade: "",
    uf: "SP",
    modalidade: "REURB-S",
    tipo: "Loteamento",
  });

  const reload = useCallback(async () => {
    const rows = await listNucleos();
    setRemote(rows.map(rowToNucleo));
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const allNucleos = useMemo(() => {
    if (!remote.length) return nucleosSeed;
    const byId = new Map(remote.map((n) => [n.id, n]));
    for (const s of nucleosSeed) {
      if (!byId.has(s.id)) byId.set(s.id, s);
    }
    return Array.from(byId.values());
  }, [remote]);

  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    if (!selectedId && allNucleos[0]) setSelectedId(allNucleos[0].id);
  }, [allNucleos, selectedId]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return allNucleos;
    return allNucleos.filter((n) =>
      [nucleoBairroNome(n), n.cidade, n.modalidade, n.nome]
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }, [q, allNucleos]);

  const selected =
    allNucleos.find((n) => n.id === selectedId) ?? filtered[0];
  const emps = selected
    ? developmentsForNucleo(state.developments, selected)
    : [];

  const mapLocation = useMemo(() => {
    if (!selected) return null;
    const bairro = nucleoBairroNome(selected);
    return {
      nome: selected.nome,
      bairro,
      cidade: selected.cidade,
      uf: selected.estado,
    };
  }, [selected]);

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Núcleos (bairros)"
        description="No sistema, núcleo = bairro. Empreendimentos (loteamento) e REURB (bairro + morador) se vinculam ao mesmo cadastro. Fonte: Supabase."
        actions={
          <Button size="sm" onClick={() => setOpen(true)}>
            Novo núcleo
          </Button>
        }
      />

      {mapLocation ? (
        <ModuleSection
          title={`Mapa · ${mapLocation.bairro}`}
          description={`${mapLocation.cidade}/${mapLocation.uf} — o mapa acompanha o núcleo selecionado na tabela.`}
        >
          <EmpreendimentoMap
            key={selected?.id ?? "map"}
            location={mapLocation}
            heightClassName="h-72 sm:h-80"
            title="Google Maps"
          />
        </ModuleSection>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <input
          className={fieldControlClass + " max-w-sm"}
          placeholder="Filtrar bairro / núcleo…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <ButtonLinkEmps />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Todos os núcleos / bairros</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="px-3 py-2">Bairro (núcleo)</th>
                <th className="px-3 py-2">Cidade</th>
                <th className="px-3 py-2">Modalidade</th>
                <th className="px-3 py-2">Tamanho</th>
                <th className="px-3 py-2">Emps</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((n) => {
                const count = developmentsForNucleo(state.developments, n)
                  .length;
                return (
                  <tr
                    key={n.id}
                    className={`border-b border-border/60 ${
                      selectedId === n.id ? "bg-brand-orange/5" : ""
                    }`}
                  >
                    <td className="px-3 py-3 font-medium">
                      <button
                        type="button"
                        className="text-left hover:text-brand-orange"
                        onClick={() => setSelectedId(n.id)}
                      >
                        {nucleoBairroNome(n)}
                      </button>
                      <div className="text-xs text-muted-foreground">
                        <Link
                          href={`/regularizacoes/${n.slug}`}
                          className="underline"
                        >
                          REURB / site
                        </Link>
                      </div>
                    </td>
                    <td className="px-3 py-3">{n.cidade}</td>
                    <td className="px-3 py-3">{n.modalidade}</td>
                    <td className="px-3 py-3">{lotesLabel(n)}</td>
                    <td className="px-3 py-3">{count}</td>
                    <td className="px-3 py-3">
                      <Badge
                        variant={
                          n.status === "concluido"
                            ? "success"
                            : n.status === "em_registro"
                              ? "warning"
                              : "default"
                        }
                      >
                        {statusNucleoLabel[n.status] ?? n.status}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {selected ? (
        <ModuleSection
          title={`Empreendimentos · ${nucleoBairroNome(selected)}`}
        >
          <p className="mb-3 text-sm text-muted-foreground">
            Loteamento: empreendimentos neste bairro. REURB: mesmo bairro +
            morador nos processos/leads.
          </p>
          {emps.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum empreendimento vinculado. Cadastre em{" "}
              <Link className="underline" href="/empreendimentos">
                Empreendimentos
              </Link>{" "}
              informando o bairro/núcleo.
            </p>
          ) : (
            <ul className="space-y-2 text-sm">
              {emps.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-linha px-3 py-2"
                >
                  <span>
                    <span className="font-medium">{d.nome}</span>
                    <span className="ml-2 text-muted-foreground">
                      {d.codigo} · {d.modalidade.replace(/_/g, " ")} ·{" "}
                      {d.cidade}/{d.uf}
                    </span>
                  </span>
                  <Link
                    className="underline"
                    href={`/empreendimentos?emp=${encodeURIComponent(d.id)}`}
                  >
                    Abrir cadastro
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Processos REURB:{" "}
            <Link className="underline" href="/processos">
              /processos
            </Link>{" "}
            · Leads/moradores:{" "}
            <Link className="underline" href="/leads">
              /leads
            </Link>
          </p>
        </ModuleSection>
      ) : null}

      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Novo núcleo / bairro"
        onSubmit={async () => {
          if (!form.nome.trim() || !form.cidade.trim() || !form.uf.trim()) {
            notify("Nome, cidade e UF são obrigatórios");
            return;
          }
          const row: NucleoRow = {
            id: newCadastroId(),
            nome: form.nome.trim(),
            bairro: form.bairro.trim() || form.nome.trim(),
            cidade: form.cidade.trim(),
            uf: form.uf.trim().toUpperCase().slice(0, 2),
            modalidade: form.modalidade,
            tipo: form.tipo,
            status: "em_andamento",
            ativo: true,
            lotes: 0,
          };
          const res = await upsertNucleo(row);
          if (!res.ok && !res.skipped) {
            notify("Falha ao gravar", res.error ?? "erro");
            return;
          }
          const n = rowToNucleo(row);
          setRemote((list) => [n, ...list]);
          setSelectedId(n.id);
          notify("Núcleo criado", nucleoBairroNome(n));
          setForm({
            nome: "",
            bairro: "",
            cidade: "",
            uf: "SP",
            modalidade: "REURB-S",
            tipo: "Loteamento",
          });
          setOpen(false);
        }}
      >
        <Field label="Nome *">
          <Input
            value={form.nome}
            onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
          />
        </Field>
        <Field label="Bairro">
          <Input
            value={form.bairro}
            onChange={(e) =>
              setForm((f) => ({ ...f, bairro: e.target.value }))
            }
            placeholder="Igual ao nome se vazio"
          />
        </Field>
        <Field label="Cidade *">
          <Input
            value={form.cidade}
            onChange={(e) =>
              setForm((f) => ({ ...f, cidade: e.target.value }))
            }
          />
        </Field>
        <Field label="UF *">
          <Input
            value={form.uf}
            maxLength={2}
            onChange={(e) => setForm((f) => ({ ...f, uf: e.target.value }))}
          />
        </Field>
        <Field label="Modalidade">
          <Input
            value={form.modalidade}
            onChange={(e) =>
              setForm((f) => ({ ...f, modalidade: e.target.value }))
            }
          />
        </Field>
        <Field label="Tipo">
          <Input
            value={form.tipo}
            onChange={(e) => setForm((f) => ({ ...f, tipo: e.target.value }))}
          />
        </Field>
      </FormDialog>
    </div>
  );
}

function ButtonLinkEmps() {
  return (
    <Link
      href="/empreendimentos"
      className="text-sm underline text-muted-foreground hover:text-ink"
    >
      Ir para empreendimentos
    </Link>
  );
}
