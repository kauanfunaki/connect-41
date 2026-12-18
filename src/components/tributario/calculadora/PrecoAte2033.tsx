"use client";

// Preço por item de 2027 a 2033 (17/12/2026, FUN-1434): os impostos da empresa,
// a lista de produtos e serviços e o preço de cada ano que mantém a margem. A
// conta é de `precoPorItem.ts` e roda aqui mesmo, a cada tecla. A equipe também
// guarda a simulação por cliente; o portal simula e usa a planilha.

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, FileSpreadsheet, Pencil, Plus, Tags, Trash2, Upload } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormFooter } from "@/components/ui/FormFooter";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { CabecalhoDeAcoes, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { formatarReais } from "@/lib/format";
import { percentual } from "@/lib/tributario/calculadora/regras";
import {
  MAXIMO_DE_ITENS_DO_PRECO,
  ROTA_DOS_PRECOS,
  calcularPrecoDoItem,
  itemInicial,
  itemParaDigitar,
  lerItem,
  lerPerfil,
  perfilInicial,
  perfilParaDigitar,
  type ItemDigitadoDoPreco,
  type SimulacaoDePreco,
} from "@/lib/tributario/calculadora/precoPorItem";
import type { ArquivoDoPreco, LeituraDaPlanilha, SimulacaoAberta } from "@/lib/tributario/calculadora/precoPorItemServidor";
import { ImpostosDaEmpresa } from "./ImpostosDaEmpresa";
import { JanelaDoItemDoPreco } from "./JanelaDoItemDoPreco";
import { PrecoAnoAAno, variacaoComSinal } from "./PrecoAnoAAno";

const SEM_CONEXAO = "Não deu para falar com o servidor. Confira a conexão e tente de novo.";
const TIPO_DO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Props = {
  inicial?: SimulacaoAberta;
  baixar: (dados: SimulacaoDePreco | null) => Promise<ArquivoDoPreco>;
  ler: (form: FormData) => Promise<LeituraDaPlanilha>;
  /** Só na equipe, com permissão de agir no módulo. */
  guardar?: {
    salvar: (e: {
      id: string | null;
      revisao: number;
      nome: string;
      companyId: string | null;
      dados: SimulacaoDePreco;
    }) => Promise<{ error: string } | { ok: true; id: string; revisao: number }>;
    empresas: React.ComponentProps<typeof CampoDeEmpresa>["opcoes"];
  };
  portal?: boolean;
};

const proximoId = (lista: ItemDigitadoDoPreco[]) => Math.max(0, ...lista.map((i) => Number(i.id) || 0)) + 1;

function baixarNoNavegador(nome: string, conteudo: Uint8Array) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(conteudo)], { type: TIPO_DO_XLSX }));
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PrecoAte2033({ inicial, baixar, ler, guardar, portal = false }: Props) {
  const router = useRouter();
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const arquivoRef = useRef<HTMLInputElement>(null);

  const [perfil, setPerfil] = useState(() => (inicial ? perfilParaDigitar(inicial.dados.perfil) : perfilInicial()));
  const [itens, setItens] = useState<ItemDigitadoDoPreco[]>(() => inicial?.dados.itens.map(itemParaDigitar) ?? []);
  const [nome, setNome] = useState(inicial?.nome ?? "");
  const [companyId, setCompanyId] = useState(inicial?.companyId ?? "");
  const [revisao, setRevisao] = useState(inicial?.revisao ?? 0);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [janela, setJanela] = useState<{ item: ItemDigitadoDoPreco; novo: boolean } | null>(null);
  const [errosDaPlanilha, setErrosDaPlanilha] = useState<{ linha: number; mensagem: string }[]>([]);
  const [erro, setErro] = useState("");
  const [gravando, iniciarGravacao] = useTransition();
  const [comPlanilha, iniciarPlanilha] = useTransition();

  const retrato = JSON.stringify([nome.trim(), companyId, perfil, itens]);
  const [gravado, setGravado] = useState(retrato);
  const mudou = retrato !== gravado;

  const leituraDoPerfil = useMemo(() => lerPerfil(perfil), [perfil]);
  const linhas = useMemo(
    () =>
      itens.map((digitado) => {
        const lido = lerItem(digitado);
        const calculo = lido.ok && leituraDoPerfil.ok ? calcularPrecoDoItem(leituraDoPerfil.dados, lido.dados) : null;
        return { digitado, item: lido.ok ? lido.dados : null, calculo };
      }),
    [itens, leituraDoPerfil]
  );
  const aberta = linhas.find((l) => l.digitado.id === escolhido) ?? linhas[0];
  const cheia = itens.length >= MAXIMO_DE_ITENS_DO_PRECO;

  // A simulação pronta para gravar ou virar planilha; `null` quando algum campo não fecha.
  const prontos = linhas.flatMap((l) => (l.item ? [l.item] : []));
  const dados: SimulacaoDePreco | null =
    leituraDoPerfil.ok && prontos.length > 0 && prontos.length === linhas.length ? { versao: 1, perfil: leituraDoPerfil.dados, itens: prontos } : null;

  function aplicarItem(item: ItemDigitadoDoPreco) {
    setItens((l) => (l.some((i) => i.id === item.id) ? l.map((i) => (i.id === item.id ? item : i)) : [...l, item]));
    setEscolhido(item.id);
    setJanela(null);
  }

  function baixarPlanilha(conteudo: SimulacaoDePreco | null) {
    setErro("");
    iniciarPlanilha(async () => {
      try {
        const r = await baixar(conteudo);
        if ("error" in r) setErro(r.error);
        else baixarNoNavegador(r.nome, r.conteudo);
      } catch {
        setErro(SEM_CONEXAO);
      }
    });
  }

  function subirPlanilha(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro("");
    setErrosDaPlanilha([]);
    const form = new FormData();
    form.set("planilha", arquivo);
    iniciarPlanilha(async () => {
      try {
        const r = await ler(form);
        if ("error" in r) {
          setErro(r.error);
          return;
        }
        const cabem = r.itens.slice(0, MAXIMO_DE_ITENS_DO_PRECO - itens.length);
        const base = proximoId(itens);
        const novos = cabem.map((i, n) => ({ ...i, id: String(base + n) }));
        setItens((l) => [...l, ...novos]);
        if (novos.length > 0) {
          setEscolhido(novos[0].id);
          toast.success(novos.length === 1 ? "1 item adicionado." : `${novos.length} itens adicionados.`);
        }
        setErrosDaPlanilha(r.erros);
        if (cabem.length < r.itens.length) setErro(`A simulação vai até ${MAXIMO_DE_ITENS_DO_PRECO} itens: ${r.itens.length - cabem.length} ficaram de fora.`);
      } catch {
        setErro(SEM_CONEXAO);
      }
    });
  }

  function salvar() {
    if (!guardar) return;
    setErro("");
    if (!nome.trim()) {
      setErro("Dê um nome à simulação.");
      document.getElementById("simulacao-nome")?.focus();
      return;
    }
    if (!dados) {
      setErro(itens.length === 0 ? "Adicione ao menos um item antes de salvar." : "Confira os campos marcados antes de salvar.");
      return;
    }
    const enviado = retrato;
    iniciarGravacao(async () => {
      try {
        const r = await guardar.salvar({ id: inicial?.id ?? null, revisao, nome: nome.trim(), companyId: companyId || null, dados });
        if ("error" in r) {
          setErro(r.error);
          return;
        }
        setRevisao(r.revisao);
        setGravado(enviado);
        toast.success("Simulação salva.");
        if (inicial) router.refresh();
        else router.replace(`${ROTA_DOS_PRECOS}/${r.id}`);
      } catch {
        setErro(SEM_CONEXAO);
      }
    });
  }

  return (
    <div className={`flex flex-col gap-4 ${portal ? "max-md:[&_.h-9]:h-11 max-md:[&_.h-8]:h-11" : ""}`.trim()}>
      {dialog}
      <input
        ref={arquivoRef}
        type="file"
        accept=".xlsx"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          subirPlanilha(e.target.files?.[0]);
          // Escolher o mesmo arquivo de novo, já corrigido, também dispara.
          e.target.value = "";
        }}
      />

      {portal && <Aviso tom="info">Esta é uma simulação para ajudar a planejar. Antes de mudar preço, nota ou contrato, fale com a equipe do escritório.</Aviso>}

      {guardar && (
        <SecaoDaTela titulo="Simulação">
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoForm label="Nome" htmlFor="simulacao-nome" required>
              <Input id="simulacao-nome" value={nome} maxLength={160} autoComplete="off" placeholder="Tabela de preços de 2027" onChange={(e) => setNome(e.target.value)} />
            </CampoForm>
            <CampoForm label="Cliente" htmlFor="simulacao-cliente" helper="Opcional.">
              <CampoDeEmpresa id="simulacao-cliente" opcoes={guardar.empresas} value={companyId} onChange={(v) => setCompanyId(v)} vazioLabel="Sem cliente" />
            </CampoForm>
          </div>
        </SecaoDaTela>
      )}

      <ImpostosDaEmpresa perfil={perfil} onChange={setPerfil} problemas={leituraDoPerfil.ok ? [] : leituraDoPerfil.problemas} />

      <ListaComTitulo
        titulo="Produtos e serviços"
        contagem={itens.length}
        rotuloDaContagem={itens.length === 1 ? "1 item" : `${itens.length} itens`}
        acao={
          <>
            {itens.length > 0 && (
              <Button type="button" variant="ghost" size="sm" disabled={comPlanilha || !dados} onClick={() => baixarPlanilha(dados)}>
                <Download size={14} aria-hidden /> Baixar Excel
              </Button>
            )}
            <Button type="button" variant="ghost" size="sm" disabled={comPlanilha} onClick={() => baixarPlanilha(null)}>
              <FileSpreadsheet size={14} aria-hidden /> Baixar modelo
            </Button>
            <Button type="button" variant="secondary" size="sm" loading={comPlanilha} loadingLabel="Aguarde…" disabled={cheia} onClick={() => arquivoRef.current?.click()}>
              <Upload size={14} aria-hidden /> Importar planilha
            </Button>
            <Button type="button" size="sm" disabled={cheia} onClick={() => setJanela({ item: itemInicial(String(proximoId(itens)), itens.at(-1)?.tipo), novo: true })}>
              <Plus size={14} aria-hidden /> Adicionar item
            </Button>
          </>
        }
      >
        {itens.length === 0 ? (
          <EmptyState
            icon={<Tags />}
            title="Nenhum item ainda"
            description="Adicione um produto ou serviço, com o preço e o custo de hoje. Para vários de uma vez, baixe o modelo, preencha e importe."
          />
        ) : (
          <TabelaPadrao className="rounded-t-none border-0">
            <table className="w-full min-w-160">
              <thead>
                <tr>
                  <th className="c41-a-esquerda">Item</th>
                  <th>Preço de hoje</th>
                  <th>Margem</th>
                  <th>Em 2027</th>
                  <th>Em 2033</th>
                  <th>2033 sobre hoje</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {linhas.map(({ digitado, item, calculo }) => {
                  const r = calculo?.ok ? calculo.resultado : null;
                  const ultimo = r?.anos[r.anos.length - 1];
                  const ativa = digitado.id === aberta?.digitado.id;
                  return (
                    <tr key={digitado.id} className={`border-b border-border ${ativa && itens.length > 1 ? "bg-selected-bg" : ""}`}>
                      <td className="c41-a-esquerda">
                        <Button type="button" variant="link" aria-pressed={ativa} onClick={() => setEscolhido(digitado.id)} className="max-w-full">
                          <TextoDaCelula title={digitado.nome}>{digitado.nome}</TextoDaCelula>
                        </Button>
                        <span className="block text-micro text-fg-muted">{digitado.tipo === "servico" ? "Serviço" : "Produto"}</span>
                      </td>
                      <td className="tabular-nums">{item ? formatarReais(item.precoHoje) : "—"}</td>
                      <td className="tabular-nums text-fg-secondary">{r ? percentual(r.margemUsada, "duasCasas") : "—"}</td>
                      <td className="font-semibold tabular-nums">{r ? formatarReais(r.anos[0].total) : "—"}</td>
                      <td className="tabular-nums">{ultimo ? formatarReais(ultimo.total) : "—"}</td>
                      <td className="tabular-nums text-fg-secondary">{ultimo ? variacaoComSinal(ultimo.variacao) : "—"}</td>
                      <td>
                        <span className="flex gap-1">
                          <IconButton aria-label={`Editar ${digitado.nome}`} onClick={() => setJanela({ item: digitado, novo: false })}>
                            <Pencil size={16} />
                          </IconButton>
                          <IconButton
                            aria-label={`Tirar ${digitado.nome} da lista`}
                            onClick={() =>
                              requestConfirm({ title: `Tirar “${digitado.nome}” da lista?`, confirmLabel: "Tirar", destructive: true }, async () => {
                                setItens((l) => l.filter((i) => i.id !== digitado.id));
                              })
                            }
                          >
                            <Trash2 size={16} />
                          </IconButton>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </ListaComTitulo>

      {errosDaPlanilha.length > 0 && (
        <Aviso tom="atencao">
          <p className="font-semibold">{errosDaPlanilha.length === 1 ? "1 linha da planilha ficou de fora:" : `${errosDaPlanilha.length} linhas da planilha ficaram de fora:`}</p>
          <ul className="mt-1 space-y-0.5">
            {errosDaPlanilha.slice(0, 10).map((e) => (
              <li key={e.linha}>
                Linha {e.linha}: {e.mensagem}
              </li>
            ))}
          </ul>
          {errosDaPlanilha.length > 10 && <p className="mt-1">E mais {errosDaPlanilha.length - 10}.</p>}
        </Aviso>
      )}

      {!leituraDoPerfil.ok && itens.length > 0 && <Aviso>Confira os impostos da empresa para ver os preços.</Aviso>}
      {aberta?.calculo && !aberta.calculo.ok && <Aviso>{aberta.calculo.mensagem}</Aviso>}
      {aberta?.item && aberta.calculo?.ok && leituraDoPerfil.ok && (
        <PrecoAnoAAno
          perfil={leituraDoPerfil.dados}
          item={aberta.item}
          resultado={aberta.calculo.resultado}
          itens={itens.map((i) => ({ id: i.id, nome: i.nome }))}
          onEscolher={setEscolhido}
        />
      )}

      {guardar ? (
        <FormFooter
          pending={gravando}
          pendingLabel="Salvando…"
          submitLabel="Salvar simulação"
          onSubmit={salvar}
          submitDisabled={!mudou}
          erro={erro || undefined}
          nota={mudou ? "Há alterações não salvas." : undefined}
          cancelHref={ROTA_DOS_PRECOS}
          cancelLabel="Voltar"
        />
      ) : (
        erro && <Aviso>{erro}</Aviso>
      )}

      {janela && (
        <JanelaDoItemDoPreco key={janela.item.id} item={janela.item} novo={janela.novo} simples={perfil.regime === "simples"} noDas={perfil.regime === "simples" && !perfil.simplesPorFora} onSalvar={aplicarItem} onFechar={() => setJanela(null)} />
      )}
    </div>
  );
}
