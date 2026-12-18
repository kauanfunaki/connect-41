"use client";
import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";
import { SlideOver } from "@/components/ui/SlideOver";
import { FormFooter } from "@/components/ui/FormFooter";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { BotaoDaDica } from "@/components/ui/BotaoDaDica";
import { useToast } from "@/components/ui/Toast";
import { salvarRegra } from "@/app/(app)/sped-contabil/actions";
import { aplicarCoringas, fornecedorNoFim, HISTORICO_PADRAO, CORINGAS_DO_HISTORICO, type ContaDoPlano, type Entrada, type Regra } from "@/lib/contabil/lancamentos";
import type { DadosDaRegra } from "@/lib/contabil/regras";
import type { Sugestao } from "@/lib/contabil/sugestao";
import { percentualDaSemelhanca } from "@/lib/contabil/pendencias";

export function CampoConta({ nome, valor, mudar, contas, sugerida }: { nome: string; valor: string; mudar: (v: string) => void; contas: ContaDoPlano[]; sugerida?: Sugestao | null }) {
  const id = useId();
  const [buscando, setBuscando] = useState(false);
  const conta = contas.find((c) => c.reduzido === valor);
  return <div className="space-y-1">
    <label htmlFor={id} className="block text-label text-fg-secondary">{nome}</label>
    <div className="flex gap-2"><Input id={id} aria-describedby={id + "-descricao"} value={valor} inputMode="numeric" maxLength={20} onChange={(e) => mudar(e.target.value.replace(/\D/g, ""))} /><Button aria-label={"Buscar " + nome} type="button" variant="secondary" size="sm" disabled={!contas.length} onClick={() => setBuscando((v) => !v)}>Buscar</Button></div>
    {buscando && <Select aria-label={"Buscar " + nome + " no plano"} value="" onChange={(e) => { mudar(e.target.value); setBuscando(false); }}><option value="">Escolher no plano</option>{contas.map((c) => <option key={c.reduzido} value={c.reduzido}>{c.reduzido + " · " + c.classificacao + " · " + c.nome}</option>)}</Select>}
    <p id={id + "-descricao"} className="text-helper text-fg-muted">{conta ? conta.nome : valor && contas.length ? "Conta fora do plano carregado." : "Código reduzido da Domínio."}{sugerida && sugerida.reduzido === valor && ` (sugerida pelo nome, ${percentualDaSemelhanca(sugerida.semelhanca)} parecida)`}</p>
  </div>;
}

/**
 * `pendencia` (18/12/2026, MIG-1085, desenho B das Pendências): a regra aberta
 * ao lado de uma pendência. "Gravar regra" leva à próxima (`aoGravar`),
 * "Próxima pendência" pula sem gravar, e "Não vai para a contabilidade…" tira
 * com motivo. Sem ela, o editor de sempre, que fecha ao gravar.
 */
export type PendenciaNoEditor = { sugestao: Sugestao | null; aoGravar?: () => void; proxima?: () => void; naoVai: () => void };

/** O código do histórico com a descrição da relação da Domínio enviada (MIG-1085), como o `CampoConta`. */
function CampoHistorico({ valor, mudar, historicos }: { valor: string; mudar: (v: string) => void; historicos: readonly { codigo: string; descricao: string }[] }) {
  const id = useId();
  const achado = valor ? historicos.find((h) => h.codigo === String(Number(valor))) : undefined;
  return <div className="space-y-1">
    <label htmlFor={id} className="block text-label text-fg-secondary">Código do histórico (opcional)</label>
    <Input id={id} aria-describedby={id + "-descricao"} list={historicos.length ? id + "-lista" : undefined} value={valor} inputMode="numeric" maxLength={10} onChange={(e) => mudar(e.target.value.replace(/\D/g, ""))} />
    {historicos.length > 0 && <datalist id={id + "-lista"}>{historicos.map((h) => <option key={h.codigo} value={h.codigo}>{h.descricao}</option>)}</datalist>}
    <p id={id + "-descricao"} className="text-helper text-fg-muted">{achado ? achado.descricao : valor && historicos.length ? "Código fora da relação de históricos enviada." : historicos.length ? "Da relação de históricos da Domínio." : "Envie a relação em De-para contábil › Históricos da Domínio para ver a descrição."}</p>
  </div>;
}

export function EditorDeRegra({ empresaId, mes, inicial, contas, notas, fechar, pendencia, historicos = [] }: { empresaId: string; mes: string; inicial: Partial<Regra> & { id?: string }; contas: ContaDoPlano[]; notas: Entrada[]; fechar: () => void; pendencia?: PendenciaNoEditor; historicos?: readonly { codigo: string; descricao: string }[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [erro, setErro] = useState("");
  const [r, setR] = useState<DadosDaRegra>(() => ({
    empresa: empresaId, id: inicial.id, cnpjFornecedor: inicial.cnpjFornecedor ?? "", cfop: inicial.cfop ?? "", nomeFornecedor: inicial.nomeFornecedor ?? "",
    contaDebito: inicial.contaDebito ?? "", contaCredito: inicial.contaCredito ?? "", codigoHistorico: inicial.codigoHistorico ?? "", historico: inicial.historico ?? "",
    observacao: inicial.observacao ?? "", dataLancamento: inicial.dataLancamento ?? "", valor: inicial.valorCentavos == null ? "" : (inicial.valorCentavos / 100).toFixed(2).replace(".", ","),
    iniciaLote: (inicial.iniciaLote ?? "") as "" | "S" | "N", codigoFilial: inicial.codigoFilial ?? "", centroCustoDebito: inicial.centroCustoDebito ?? "", centroCustoCredito: inicial.centroCustoCredito ?? "", desconsiderar: inicial.desconsiderar ?? false,
    motivoDesconsiderar: inicial.motivoDesconsiderar ?? "",
  }));
  const mudar = (chave: keyof DadosDaRegra, valor: string | boolean) => setR((v) => ({ ...v, [chave]: valor }));
  const [leitura, setLeitura] = useState<{ chave: string; notas: Entrada[]; erro?: string; carregando?: boolean } | null>(null);
  const chaveDasNotas = r.cnpjFornecedor + "|" + r.cfop;
  useEffect(() => {
    if (notas.length || !/^(\d{11}|\d{14})$/.test(r.cnpjFornecedor) || !/^(\d{4})?$/.test(r.cfop)) return;
    const abortar = new AbortController();
    const relogio = setTimeout(() => {
      setLeitura({ chave: chaveDasNotas, notas: [], carregando: true });
      const q = new URLSearchParams({ empresa: empresaId, mes, fornecedor: r.cnpjFornecedor, cfop: r.cfop });
      fetch("/api/contabil/documentos?" + q, { signal: abortar.signal }).then(async (resposta) => {
        if (!resposta.ok) throw new Error("Não foi possível consultar as notas deste fornecedor.");
        const dados = await resposta.json() as { notas: Entrada[] };
        if (!abortar.signal.aborted) setLeitura({ chave: chaveDasNotas, notas: dados.notas });
      }).catch(() => { if (!abortar.signal.aborted) setLeitura({ chave: chaveDasNotas, notas: [], erro: "Não foi possível consultar as notas. Consulte Notas de entrada." }); });
    }, 250);
    return () => { clearTimeout(relogio); abortar.abort(); };
  }, [empresaId, mes, r.cnpjFornecedor, r.cfop, notas.length, chaveDasNotas]);
  const relacionadas = notas.length ? notas.filter((n) => n.cnpj === r.cnpjFornecedor && (!r.cfop || n.cfops.includes(r.cfop))) : leitura?.chave === chaveDasNotas ? leitura.notas : [];
  const exemplo: Entrada = relacionadas[0] ?? { chave: "", tipo: "NF-e", cnpj: r.cnpjFornecedor, nome: r.nomeFornecedor || "FORNECEDOR", numero: "123", serie: "1", data: "2026-10-15", centavos: 10000, cfops: r.cfop ? [r.cfop] : [], cancelada: false };
  const previa = fornecedorNoFim(aplicarCoringas(r.historico || HISTORICO_PADRAO, exemplo, r.nomeFornecedor || exemplo.nome), r.nomeFornecedor || exemplo.nome);
  const campo = (chave: keyof DadosDaRegra, nome: string, maxLength = 255) => <label className="grid gap-1 text-label text-fg-secondary">{nome}<Input maxLength={maxLength} value={String(r[chave] ?? "")} onChange={(e) => mudar(chave, e.target.value)} /></label>;
  const titulo = pendencia ? `${r.nomeFornecedor || "Fornecedor sem nome"}${r.cfop ? " · CFOP " + r.cfop : ""}` : r.id ? "Editar regra" : "Nova regra";
  return <SlideOver open onClose={() => { if (!pendente) fechar(); }} title={titulo} width="max-w-2xl">
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); iniciar(async () => { setErro(""); const x = await salvarRegra(r); if (!x.ok) { setErro(x.erro); return; } toast.success(x.mensagem); router.refresh(); (pendencia?.aoGravar ?? fechar)(); }); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-label text-fg-secondary">CPF/CNPJ do fornecedor<Input value={r.cnpjFornecedor} maxLength={14} inputMode="numeric" onChange={(e) => mudar("cnpjFornecedor", e.target.value.replace(/\D/g, ""))} /></label>
        <label className="grid gap-1 text-label text-fg-secondary">CFOP (vazio: todos do fornecedor)<Input value={r.cfop} maxLength={4} inputMode="numeric" onChange={(e) => mudar("cfop", e.target.value.replace(/\D/g, ""))} /></label>
      </div>
      {campo("nomeFornecedor", "Nome do fornecedor", 180)}
      <div className="grid gap-3 sm:grid-cols-2"><CampoConta nome="Conta de débito" valor={r.contaDebito} mudar={(v) => mudar("contaDebito", v)} contas={contas} /><CampoConta nome="Conta de crédito" valor={r.contaCredito} mudar={(v) => mudar("contaCredito", v)} contas={contas} sugerida={pendencia?.sugestao} /></div>
      <CampoHistorico valor={r.codigoHistorico} mudar={(v) => mudar("codigoHistorico", v)} historicos={historicos} />
      {campo("historico", "Complemento do histórico")}
      <div className="flex flex-wrap gap-1">{CORINGAS_DO_HISTORICO.map((c) => <Button key={c} type="button" size="xs" variant="ghost" onClick={() => mudar("historico", (r.historico ? r.historico + " " : "") + c)}>{c}</Button>)}</div>
      {/* Menos texto (MEL-979): a exceção do CT-e, da NFS-e e do imobilizado foi para o "?" da prévia. */}
      <div className="flex items-start gap-1 rounded-md bg-surface-hover p-3 text-helper text-fg-secondary"><p className="min-w-0 flex-1 py-1"><strong>Prévia {relacionadas.length ? "com uma nota do período" : "ilustrativa"}:</strong> {previa}</p><BotaoDaDica rotulo="a prévia" dica="CT-e, NFS-e e imobilizado configurados usam o histórico do modelo, não este." /></div>
      {!pendencia && <Checkbox label="Deixar fora dos lançamentos" checked={r.desconsiderar} onChange={(e) => mudar("desconsiderar", e.target.checked)} />}
      {!pendencia && r.desconsiderar && campo("motivoDesconsiderar", "Motivo de ficar de fora", 500)}
      <BlocoRecolhivel titulo="Opções avançadas">
        <div className="mt-4 space-y-3">
          <Aviso tom="info">Data e valor preenchidos substituem os de todas as notas da regra.</Aviso>
          {campo("observacao", "Observação", 500)}
          <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-label text-fg-secondary">Data substituta<CampoData value={r.dataLancamento} onChange={(v) => mudar("dataLancamento", v)} /></label>{campo("valor", "Valor substituto (sem milhar)", 16)}</div>
          <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-label text-fg-secondary">Inicia lote<Select value={r.iniciaLote} onChange={(e) => mudar("iniciaLote", e.target.value)}><option value="">Padrão</option><option value="S">Sim</option><option value="N">Não</option></Select></label>{campo("centroCustoDebito", "Centro de custo débito", 40)}{campo("centroCustoCredito", "Centro de custo crédito", 40)}</div>
        </div>
      </BlocoRecolhivel>
      <BlocoRecolhivel titulo={leitura?.chave === chaveDasNotas && leitura.carregando ? "Consultando notas…" : relacionadas.length + " nota(s) deste fornecedor no período"}>{leitura?.chave === chaveDasNotas && leitura.erro && <Aviso tom="atencao">{leitura.erro}</Aviso>}<ul className="mt-2 space-y-2">{relacionadas.slice(0, 50).map((n) => <li key={n.chave} className="text-helper"><Button size="xs" variant="link" href={"/documentos-fiscais/" + n.documentoId} target="_blank">{n.tipo + " " + n.numero + " · " + n.data.split("-").reverse().join("/")}</Button></li>)}</ul>{relacionadas.length > 50 && <Button variant="link" size="sm" href={"/sped-contabil?" + new URLSearchParams({ empresa: empresaId, mes, aba: "lancamentos", secao: "entradas", q: r.cnpjFornecedor, cfop: r.cfop })}>Consultar todas em Notas de entrada</Button>}</BlocoRecolhivel>
      {/* O rodapé fixo do FormFooter, o do painel lateral (02/12/2026, melhoria-974):
          o Salvar ia à esquerda do Cancelar e o erro ficava acima, fora da barra. */}
      <FormFooter fixo="lateral" pending={pendente} submitLabel={pendencia?.aoGravar ? "Gravar regra e ir à próxima" : "Salvar regra"} onCancel={fechar} erro={erro || undefined}
        secundaria={pendencia?.proxima ? { rotulo: "Próxima pendência", onClick: pendencia.proxima, variant: "ghost" } : undefined}
        esquerda={pendencia ? <Button type="button" variant="link" disabled={pendente} onClick={pendencia.naoVai}>Não vai para a contabilidade…</Button> : undefined} />
    </form>
  </SlideOver>;
}
