"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Trash2 } from "lucide-react";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { AcoesDeLinha } from "@/components/shared/AcoesDeLinha";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula, CartoesNoCelular, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo } from "@/components/ui/Selo";
import { Modal } from "@/components/ui/Modal";
import { useConfirm } from "@/components/ui/useConfirm";
import { ContatoForm, type EmpresaDaEscolha } from "@/components/contatos/ContatoForm";
import { EmpresaNaCelula } from "@/components/shared/EmpresaNaCelula";
import { PAPEIS_DO_CONTATO, corDoPapel, rotuloDoPapel, type PapelDoContato } from "@/lib/contatos/papeis";
import { eEmailDoBpo } from "@/lib/importAcessorias";
import { enderecoDe } from "@/lib/enderecoCurto";
import type { ActionState } from "@/lib/actionState";

export type LinhaDaTabelaDeContatos = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  active: boolean;
  empresas: { companyId: string; number: number; nome: string; logoUrl?: string | null; papeis: PapelDoContato[]; cargo: string | null }[];
};

type Props = {
  linhas: LinhaDaTabelaDeContatos[];
  /** Com o filtro de empresa, o papel mostrado é o desta empresa. */
  empresaDoFiltro: string | null;
  podeEditar: boolean;
  podeApagar: boolean;
  empresas: EmpresaDaEscolha[];
  emEdicao: string | null;
  atualizarContato: (id: string, prev: ActionState, form: FormData) => Promise<ActionState>;
  definirAtivoContato: (id: string, ativo: boolean) => Promise<ActionState>;
  excluirContato: (id: string) => Promise<ActionState>;
  /** Marcar ou tirar um papel dos marcados (16/12/2026, FUN-1372). */
  marcarPapelEmLote: (ids: string[], papel: string, marcar: boolean, companyId: string | null, soOndeFalta: boolean) => Promise<{ error: string } | { mudados: number }>;
};

const TETO_DE_PAPEIS = 2;

/**
 * Os papéis em selo neutro com um ponto na cor da área de uso (08/12/2026,
 * Notion 07/12, ponto 7, tema 10A, MEL-1187): com a empresa em link azul e os
 * papéis em selo azul, a tabela ficava monocromática. A cor fica só no ponto.
 */
function Papeis({ papeis }: { papeis: PapelDoContato[] }) {
  if (papeis.length === 0) return <span className="text-fg-muted">—</span>;
  const vistos = papeis.slice(0, TETO_DE_PAPEIS);
  const resto = papeis.slice(TETO_DE_PAPEIS);
  return (
    <span className="inline-flex flex-wrap justify-center gap-1">
      {vistos.map((p) => (
        <Selo key={p} tom="neutro" ponto={corDoPapel(p)}>
          {rotuloDoPapel(p)}
        </Selo>
      ))}
      {resto.length > 0 && <Selo dica={resto.map(rotuloDoPapel).join(", ")}>+{resto.length}</Selo>}
    </span>
  );
}

/**
 * A lista dos contatos das empresas (06/12/2026, MEL-1141). Uma linha por
 * contato: a empresa principal (a primeira) e as outras no "+N"; os papéis da
 * empresa do filtro, ou os da primeira. Editar abre a janela pelo
 * `?editar=<id>`, como os outros cadastros que abrem no painel.
 */
export function ContatosTable({ linhas, empresaDoFiltro, podeEditar, podeApagar, empresas, emEdicao, atualizarContato, definirAtivoContato, excluirContato, marcarPapelEmLote }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { requestConfirm, dialog } = useConfirm();
  const [marcados, setMarcados] = useSelecaoDasLinhas(linhas.map((c) => c.id));
  const [papelDoLote, setPapelDoLote] = useState<string>("recebe_guias");
  // Nulo: ninguém mexeu na caixa, e ela segue a seleção — vem marcada quando há
  // gente do BPO, que está em muitas empresas com contato do cliente (FUN-1388).
  const [escolhaOndeFalta, setEscolhaOndeFalta] = useState<boolean | null>(null);
  const [gravando, startTransition] = useTransition();
  const toast = useToast();
  const marcar = (id: string, ligado: boolean) =>
    setMarcados((antes) => {
      const n = new Set(antes);
      if (ligado) n.add(id);
      else n.delete(id);
      return n;
    });
  const selecionados = linhas.filter((c) => marcados.has(c.id));
  const empresasDosMarcados = new Set(selecionados.flatMap((c) => c.empresas.map((e) => e.companyId))).size;
  const podeSoOndeFalta = papelDoLote === "recebe_guias" && !empresaDoFiltro;
  const soOndeFalta = podeSoOndeFalta && (escolhaOndeFalta ?? selecionados.some((c) => eEmailDoBpo(c.email)));
  const limparMarcados = () => {
    setMarcados(new Set());
    setEscolhaOndeFalta(null);
  };
  const aplicarPapel = (ligar: boolean) =>
    startTransition(async () => {
      const r = await marcarPapelEmLote([...marcados], papelDoLote, ligar, empresaDoFiltro, soOndeFalta);
      if ("error" in r) return toast.error(r.error);
      const nome = rotuloDoPapel(papelDoLote);
      toast.success(r.mudados === 0 ? (ligar && soOndeFalta ? "Nada mudou: as empresas deles já têm quem receba guias." : "Nada mudou: já estava assim.") : `“${nome}” ${ligar ? "marcado em" : "tirado de"} ${r.mudados} ${r.mudados === 1 ? "contato" : "contatos"}${ligar && soOndeFalta ? ", só nas empresas sem ninguém que receba guias" : ""}.`);
      limparMarcados();
    });

  const hrefDeEditar = (id: string) => {
    const q = new URLSearchParams(params.toString());
    q.set("editar", id);
    return `${pathname}?${q.toString()}`;
  };
  const fecharEdicao = () => {
    const q = new URLSearchParams(params.toString());
    q.delete("editar");
    const s = q.toString();
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false });
  };
  const principal = (c: LinhaDaTabelaDeContatos) => c.empresas.find((e) => e.companyId === empresaDoFiltro) ?? c.empresas[0] ?? null;
  const contatoDe = (c: LinhaDaTabelaDeContatos) => [c.email, c.phone].filter(Boolean).join(" · ");

  const alternar = (c: LinhaDaTabelaDeContatos) =>
    c.active
      ? requestConfirm(
          { title: `Inativar ${c.name}?`, description: "O contato sai da lista e volta pelo filtro de situação.", confirmLabel: "Inativar", destructive: true },
          () => definirAtivoContato(c.id, false)
        )
      : void definirAtivoContato(c.id, true);
  const apagar = (c: LinhaDaTabelaDeContatos) =>
    requestConfirm(
      { title: `Excluir ${c.name}?`, description: "O contato e as ligações dele com as empresas saem de vez. Para só tirar da lista, use Inativar.", confirmLabel: "Excluir", destructive: true },
      () => excluirContato(c.id)
    );
  const acoes = (c: LinhaDaTabelaDeContatos) =>
    podeEditar ? (
      <AcoesDeLinha
        foraDeOperacao={!c.active}
        onToggle={() => alternar(c)}
        editarHref={hrefDeEditar(c.id)}
        itensExtras={
          podeApagar
            ? (close) => (
                <ItemDoMenu
                  icone={<Trash2 />}
                  danger
                  onClick={() => {
                    close();
                    apagar(c);
                  }}
                >
                  Excluir
                </ItemDoMenu>
              )
            : undefined
        }
      />
    ) : null;
  const empresaDaLinha = (c: LinhaDaTabelaDeContatos) => {
    const p = principal(c);
    if (!p) return <span className="text-fg-muted">Sem empresa</span>;
    const outras = c.empresas.filter((e) => e.companyId !== p.companyId);
    return (
      <span className="inline-flex items-center gap-1.5 min-w-0">
        {/* Como no cadastro de Empresas (tema 10A): o logo e o nome em texto
            normal, que sublinha no passar do mouse e abre a ficha. */}
        <EmpresaNaCelula nome={p.nome} logoUrl={p.logoUrl} href={enderecoDe("empresa", { id: p.companyId, number: p.number })} className="max-w-64" />
        {outras.length > 0 && <Selo dica={outras.map((e) => e.nome).join(", ")}>+{outras.length}</Selo>}
      </span>
    );
  };
  const editando = emEdicao ? linhas.find((c) => c.id === emEdicao) ?? null : null;

  return (
    <>
      <CartoesNoCelular className="p-2">
        {linhas.map((c) => (
          <Cartao key={c.id}>
            {podeEditar && <Checkbox label="Marcar" aria-label={`Marcar ${c.name}`} checked={marcados.has(c.id)} onChange={(e) => marcar(c.id, e.target.checked)} />}
            <TopoDoCartao nome={c.name} />
            <InfoDoCartao>{empresaDaLinha(c)}</InfoDoCartao>
            {principal(c)?.cargo && <InfoDoCartao>{principal(c)?.cargo}</InfoDoCartao>}
            {contatoDe(c) && <InfoDoCartao>{contatoDe(c)}</InfoDoCartao>}
            <PeDoCartao>
              <Papeis papeis={principal(c)?.papeis ?? []} />
              {!c.active && <Selo>Inativo</Selo>}
              <span className="ml-auto">{acoes(c)}</span>
            </PeDoCartao>
          </Cartao>
        ))}
      </CartoesNoCelular>

      <div className="c41-tabela scroll-x overflow-x-auto hidden md:block">
        <table className="w-full min-w-180">
          <thead>
            <tr className="border-b border-border bg-table-header-bg">
              {podeEditar && (
                <th className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                  <Checkbox
                    aria-label="Marcar todos os contatos desta página"
                    checked={marcados.size === linhas.length && linhas.length > 0}
                    onChange={(e) => setMarcados(new Set(e.target.checked ? linhas.map((c) => c.id) : []))}
                  />
                </th>
              )}
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">Empresa</th>
              <th className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>Papel</th>
              <th className="px-4 py-3">Contato</th>
              {podeEditar && <CabecalhoDeAcoes className="px-4 py-3 sticky right-0 z-10 bg-table-header-bg" />}
            </tr>
          </thead>
          <tbody>
            {linhas.map((c) => (
              <tr key={c.id} className="border-b border-border last:border-0 transition-colors hover:bg-surface-hover">
                {podeEditar && (
                  <td className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                    <Checkbox aria-label={`Marcar ${c.name}`} checked={marcados.has(c.id)} onChange={(e) => marcar(c.id, e.target.checked)} />
                  </td>
                )}
                <td className="px-4 py-3">
                  <span className="block font-medium text-fg">{c.name}</span>
                  {principal(c)?.cargo && <span className="block text-helper text-fg-muted">{principal(c)?.cargo}</span>}
                  {!c.active && <Selo className="mt-1">Inativo</Selo>}
                </td>
                <td className="px-4 py-3">{empresaDaLinha(c)}</td>
                <td className={`px-4 py-3 ${COLUNA_PELO_CONTEUDO}`}>
                  <Papeis papeis={principal(c)?.papeis ?? []} />
                </td>
                <td className="px-4 py-3">
                  {contatoDe(c) ? <TextoDaCelula>{contatoDe(c)}</TextoDaCelula> : <span className="text-fg-muted">—</span>}
                </td>
                {podeEditar && <td className={`px-4 py-3 sticky right-0 bg-surface ${COLUNA_PELO_CONTEUDO}`}>{acoes(c)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <BulkActionBar count={marcados.size} onClear={limparMarcados} alcance={empresaDoFiltro ? "nesta página, só na empresa do filtro" : `nesta página, em todas as empresas deles (${empresasDosMarcados})`}>
        <Select aria-label="Papel" value={papelDoLote} onChange={(e) => setPapelDoLote(e.target.value)} disabled={gravando} className="w-44">
          {PAPEIS_DO_CONTATO.map((p) => (
            <option key={p.codigo} value={p.codigo}>
              {p.rotulo}
            </option>
          ))}
        </Select>
        {podeSoOndeFalta && (
          <Checkbox label="Marcar só nas empresas sem ninguém que receba guias" checked={soOndeFalta} disabled={gravando} onChange={(e) => setEscolhaOndeFalta(e.target.checked)} />
        )}
        <Button size="sm" loading={gravando} loadingLabel="Salvando…" onClick={() => aplicarPapel(true)}>
          Marcar papel
        </Button>
        <Button size="sm" variant="secondary" disabled={gravando} onClick={() => aplicarPapel(false)}>
          Tirar papel
        </Button>
      </BulkActionBar>

      {podeEditar && (
        <Modal open={editando !== null} onClose={fecharEdicao} title="Editar contato" maxWidth="max-w-2xl">
          {editando && (
            <ContatoForm
              key={editando.id}
              action={atualizarContato.bind(null, editando.id)}
              empresas={empresas}
              inicial={{ name: editando.name, email: editando.email, phone: editando.phone, notes: editando.notes, empresas: editando.empresas }}
              submitLabel="Salvar contato"
              onSucesso={fecharEdicao}
              onCancelar={fecharEdicao}
            />
          )}
        </Modal>
      )}
      {dialog}
    </>
  );
}
