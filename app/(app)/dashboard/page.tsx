"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ModuleHeader,
  KpiGrid,
  DataTable,
  StatusPill,
  ModuleSection,
} from "@/components/app/ModulePage";
import { formatBRL, formatDateTimeBR } from "@/lib/masks/br";
import { useFase1 } from "@/lib/store/fase1-store";
import { useCarteira } from "@/lib/store/carteira-store";
import { useObras } from "@/lib/store/obras-store";
import { useFinanceiro } from "@/lib/store/financeiro-store";
import { useCompras } from "@/lib/store/compras-store";
import { filterObrasVisiveis } from "@/lib/obras/visibilidade";
import {
  aReceberContratos,
  aReceberFinanceiroTitulos,
  countUsuariosAtivos,
  emAtrasoContratos,
} from "@/lib/indicators/receivables";
import { aPagarPagamentos } from "@/lib/indicators/list-kpis";

export default function DashboardPage() {
  const { state: f1, currentUser, currentProfileName: perfilNome } = useFase1();
  const { state: cart, saldoDevedor } = useCarteira();
  const { state: obrasState } = useObras();
  const { state: fin } = useFinanceiro();
  const { state: compras } = useCompras();

  const obrasVisiveis = useMemo(
    () => filterObrasVisiveis(obrasState.obras, currentUser, perfilNome),
    [obrasState.obras, currentUser, perfilNome]
  );

  const pagsAbertos = useMemo(
    () => fin.pagamentos.filter((p) => p.status !== "pago"),
    [fin.pagamentos]
  );

  const aReceberCtr = aReceberContratos(cart.installments);
  const aReceberFin = aReceberFinanceiroTitulos(fin.recebimentos);
  const aReceberAll = aReceberCtr + aReceberFin;
  const emAtraso = emAtrasoContratos(cart.installments);
  const aPagar = aPagarPagamentos(fin.pagamentos);
  const saldoContas = fin.contas
    .filter((c) => c.ativa)
    .reduce((a, c) => a + c.saldo, 0);
  const scEmAprovacao = compras.solicitacoes.filter(
    (s) => s.status === "em_aprovacao"
  ).length;
  const nfeSem = fin.notas.filter((n) => !n.lancada).length;
  const pessoasAtivas = f1.people.filter((p) => p.status !== "excluido").length;
  const notifUnread = f1.notifications.filter((n) => !n.lida).length;
  const tarefasAbertas = f1.tasks.filter((t) => t.status !== "concluida").length;
  const lotesDisp = cart.lots.filter((l) => l.status === "disponivel").length;

  return (
    <div className="space-y-8">
      <ModuleHeader
        title="Painel unificado"
        description={`Olá, ${currentUser?.nome?.split(" ")[0] ?? "equipe"}. `}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/quadros/jornada">Jornada</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/leads">Novo lead</Link>
            </Button>
          </>
        }
      />

      <ModuleSection title="Operações">
        <KpiGrid
          items={[
            {
              label: "Saldo contas",
              value: formatBRL(saldoContas),
            },
            {
              label: "A pagar",
              value: formatBRL(aPagar),
              hint: `${pagsAbertos.length} título(s) · igual Pagamentos`,
            },
            {
              label: "Obras",
              value: obrasVisiveis.length,
              hint: `${scEmAprovacao} SC em aprovação`,
            },
            {
              label: "Pré-lançamentos",
              value: fin.preLancamentos.filter((p) => p.status === "pendente")
                .length,
            },
          ]}
        />
      </ModuleSection>

      <ModuleSection title="Carteira e estoque">
        <KpiGrid
          items={[
            {
              label: "Empreendimentos",
              value: cart.developments.length,
            },
            {
              label: "Lotes disponíveis",
              value: lotesDisp,
              hint: `${cart.lots.length} no total`,
            },
            {
              label: "Contratos ativos",
              value: cart.contracts.filter((c) => c.status === "ativo").length,
            },
            {
              label: "A receber de contratos",
              value: formatBRL(aReceberCtr),
              hint: `caixa ${formatBRL(cart.caixaSaldo)}`,
            },
          ]}
        />
        <div className="mt-3">
          <KpiGrid
            items={[
              {
                label: "A receber financeiro",
                value: formatBRL(aReceberFin),
              },
              {
                label: "A receber total",
                value: formatBRL(aReceberAll),
              },
              {
                label: "Em atraso (contratos)",
                value: formatBRL(emAtraso),
              },
              {
                label: "Usuários ativos",
                value: countUsuariosAtivos(f1.users),
                hint: "fonte: cadastro de usuários",
              },
            ]}
          />
        </div>
      </ModuleSection>

      <ModuleSection title="Acesso e cadastros">
        <KpiGrid
          items={[
            {
              label: "Pessoas",
              value: pessoasAtivas,
              hint: `${f1.organization.nomeFantasia}`,
            },
            {
              label: "Usuários ativos",
              value: countUsuariosAtivos(f1.users),
            },
            {
              label: "Notificações",
              value: notifUnread,
              hint: "não lidas",
            },
            {
              label: "Tarefas abertas",
              value: tarefasAbertas,
            },
          ]}
        />
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <DataTable
            columns={[
              { key: "titulo", label: "Notificação" },
              { key: "quando", label: "Quando" },
            ]}
            rows={f1.notifications.slice(0, 4).map((n) => ({
              titulo: (
                <span
                  className={n.lida ? "text-muted-foreground" : "font-medium"}
                >
                  {n.titulo}
                </span>
              ),
              quando: formatDateTimeBR(n.createdAt),
            }))}
          />
          <DataTable
            columns={[
              { key: "titulo", label: "Tarefa" },
              { key: "status", label: "Status" },
              { key: "prazo", label: "Prazo" },
            ]}
            rows={f1.tasks.slice(0, 4).map((t) => ({
              titulo: t.titulo,
              status: (
                <StatusPill
                  tone={
                    t.status === "concluida"
                      ? "ok"
                      : t.status === "em_andamento"
                        ? "info"
                        : "warn"
                  }
                >
                  {t.status.replace("_", " ")}
                </StatusPill>
              ),
              prazo: t.prazo,
            }))}
          />
        </div>
      </ModuleSection>

      <ModuleSection title="Saldo por contrato">
        <DataTable
          columns={[
            { key: "numero", label: "Contrato" },
            { key: "cliente", label: "Cliente" },
            { key: "lote", label: "Lote" },
            { key: "saldo", label: "Saldo" },
          ]}
          rows={cart.contracts
            .filter((c) => c.status === "ativo")
            .map((c) => ({
              numero: c.numero,
              cliente: c.compradorNome,
              lote: `${c.quadra}/${c.lote}`,
              saldo: formatBRL(saldoDevedor(c.id)),
            }))}
        />
      </ModuleSection>

      <div className="grid gap-6 xl:grid-cols-2">
        <ModuleSection
          title="Últimos / próximos vencimentos"
          actionHref="/carteira"
          actionLabel="Ver carteira"
        >
          <DataTable
            columns={[
              { key: "comprador", label: "Comprador" },
              { key: "n", label: "Parcela" },
              { key: "vencimento", label: "Vencimento" },
              { key: "valor", label: "Valor" },
              { key: "status", label: "Status" },
            ]}
            rows={cart.installments.slice(0, 6).map((p) => ({
              comprador: p.compradorNome,
              n: `${p.tipo} ${p.n}`,
              vencimento: p.vencimento,
              valor: formatBRL(p.valor + p.juros + p.multa),
              status: (
                <StatusPill
                  tone={
                    p.status === "paga"
                      ? "ok"
                      : p.status === "vencida"
                        ? "danger"
                        : "warn"
                  }
                >
                  {p.status.replace("_", " ")}
                </StatusPill>
              ),
            }))}
          />
        </ModuleSection>

        <ModuleSection title="Obras" actionHref="/obras" actionLabel="Ver obras">
          <div className="space-y-3">
            {obrasVisiveis.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhuma obra visível para o seu perfil.
              </p>
            ) : (
              obrasVisiveis.slice(0, 6).map((o) => (
                <Card key={o.id}>
                  <CardContent className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-medium text-ink">
                        <Link
                          href={`/obras/${o.id}`}
                          className="hover:text-brand-orange"
                        >
                          {o.nome}
                        </Link>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Orçado {formatBRL(o.orcado)} · Realizado{" "}
                        {formatBRL(o.realizado)} · Saldo{" "}
                        {formatBRL(o.orcado - o.realizado)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusPill
                        tone={o.fisicoPct >= 100 ? "ok" : "info"}
                      >
                        {o.status.replace(/_/g, " ")}
                      </StatusPill>
                      <span className="font-display text-lg text-ink">
                        {Math.round(o.fisicoPct)}%
                      </span>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </ModuleSection>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <ModuleSection
          title="Pagamentos em aberto"
          actionHref="/financeiro/pagamentos"
          actionLabel="Abrir pagamentos"
        >
          <DataTable
            columns={[
              { key: "favorecido", label: "Favorecido" },
              { key: "vencimento", label: "Vencimento" },
              { key: "valor", label: "Valor" },
              { key: "status", label: "Status" },
            ]}
            rows={pagsAbertos.slice(0, 8).map((p) => ({
              favorecido: p.favorecido,
              vencimento: p.vencimento,
              valor: formatBRL(p.valor - p.valorPago),
              status: (
                <StatusPill
                  tone={
                    p.status === "vencido"
                      ? "danger"
                      : p.status === "parcial"
                        ? "warn"
                        : "warn"
                  }
                >
                  {p.status.replace(/_/g, " ")}
                </StatusPill>
              ),
            }))}
          />
        </ModuleSection>

        <ModuleSection title="Alertas e tarefas">
          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  Compras em aprovação
                </CardTitle>
              </CardHeader>
              <CardContent className="font-display text-2xl">
                {scEmAprovacao}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  NFe sem lançamento
                </CardTitle>
              </CardHeader>
              <CardContent className="font-display text-2xl">
                {nfeSem}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">
                  Usuários
                </CardTitle>
              </CardHeader>
              <CardContent className="font-display text-2xl">
                {countUsuariosAtivos(f1.users)}
              </CardContent>
            </Card>
          </div>
          <DataTable
            columns={[
              { key: "titulo", label: "Tarefa" },
              { key: "responsavel", label: "Responsável" },
              { key: "prazo", label: "Prazo" },
              { key: "status", label: "Status" },
            ]}
            rows={f1.tasks.slice(0, 4).map((t) => ({
              titulo: t.titulo,
              responsavel: t.responsavelNome ?? "—",
              prazo: t.prazo,
              status: <StatusPill tone="info">{t.status}</StatusPill>,
            }))}
          />
        </ModuleSection>
      </div>
    </div>
  );
}
