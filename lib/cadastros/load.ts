/**
 * Overlay de cadastros base a partir do Supabase (Etapa 3).
 */
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { DEMO_ORG_ID } from "@/lib/persist/store-keys";
import type { AppUser, Fase1State, Organization, Person } from "@/lib/domain/fase1-types";
import type { CarteiraState, Cartorio } from "@/lib/domain/carteira-types";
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

  const [cartRes, quotesRes] = await Promise.all([
    sb
      .from("cartorios")
      .select("id, nome, cidade, uf, contato")
      .eq("organization_id", orgId),
    sb
      .from("index_quotes")
      .select("id, indice, competencia, fator")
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

  return any ? patch : null;
}
