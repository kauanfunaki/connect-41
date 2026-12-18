"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { ArrowRightLeft, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, FileSearch, KeyRound, Plus, RefreshCw, Undo2 } from "lucide-react";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { BarraAndando } from "@/components/ui/BarraDeProgresso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Stepper } from "@/components/ui/Stepper";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { opcoesDeEmpresa, type EmpresaParaEscolher } from "@/lib/empresas/opcoesDoSeletor";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { MenuDaLinhaDoAdmin } from "@/components/admin/AcoesDoItem";
import {
  contasDoOmieAction,
  desfazerViradaAction,
  importarNotasOmieAction,
  previaDasNotasOmieAction,
  salvarContaOmieAction,
  testarContaOmieAction,
  virarParaOConnectAction,
} from "@/app/(app)/admin/integracoes/omie-actions";
import { useConfirm } from "@/components/ui/useConfirm";
import { formatInstantDate } from "@/lib/format";
import type { ContaOmieNaTela, PreviaDeChamada } from "@/lib/integracoes/omie/contas";
import type { ResumoDaLeituraDasContas } from "@/lib/integracoes/omie/financeiro";
import {
  ETAPAS_DO_OMIE,
  etapaInicial,
  etapaPossivel,
  passosDoOmie,
  regraDasEtapas,
  situacaoDaConta,
  type ChaveDaEtapa,
  type EstadoDaEmpresaNoOmie,
} from "@/lib/integracoes/omie/etapasDaEmpresa";
import { FormFooter } from "@/components/ui/FormFooter";
import {
  CabecalhoDeAcoes,
  Cartao,
  CartoesNoCelular,
  COLUNA_PELO_CONTEUDO,
  InfoDoCartao,
  PeDoCartao,
  TabelaNoDesktop,
  TextoDaCelula,
  TopoDoCartao,
} from "@/components/shared/ListaResponsiva";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

type PreviaDasNotas = { nfe: PreviaDeChamada; nfse: PreviaDeChamada } | { erro: string };
type Retorno = { ok: boolean; texto: string };
type Leitura = { ok: true; leitura: ResumoDaLeituraDasContas } | { ok: false; texto: string };

/** O que a tela guarda de cada empresa enquanto está aberta. */
type DaEmpresa = {
  teste?: Retorno;
  /** A prévia das contas (nada gravado). */
  previa?: Leitura;
  /** A importação das contas (gravação). */
  importacao?: Leitura;
  /** O retorno das ações raras do "⋯": importar notas, virada. */
  aviso?: Retorno;
  notas?: PreviaDasNotas;
};

type Acao = "testar" | "previa" | "importar" | "notas" | "importarNotas" | "virar";

const NUMERO = new Intl.NumberFormat("pt-BR");

// A chamada ao servidor pode cair (deploy no meio, proxy devolvendo 503):
// sem isto a empresa ficava "lendo" para sempre, sem mensagem — visto na
// bateria de testes de 25/09.
const FALHA_DE_REDE = "O servidor não respondeu. Tente de novo em alguns segundos.";

function BlocoDaPrevia({ titulo, p }: { titulo: string; p: PreviaDeChamada }) {
  return (
    <div className="min-w-0">
      <p className="text-fs-2 font-semibold mb-1">{titulo}</p>
      {!p.ok ? (
        <p className="text-fs-2 text-danger">{p.erro}</p>
      ) : (
        <div className="max-h-72 overflow-auto rounded border border-border-soft">
          <table className="w-full text-fs-1">
            <tbody>
              {p.estrutura.map((l) => (
                <tr key={l.caminho} className="border-b border-border-soft align-top">
                  <td className="py-0.5 px-1.5 font-mono text-fg-secondary break-all">{l.caminho}</td>
                  <td className="py-0.5 px-1.5 text-fg-muted whitespace-nowrap">{l.tipo}</td>
                  <td className="py-0.5 px-1.5 break-all">{l.exemplo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FormConta({ empresas, inicial, onFim }: { empresas: (EmpresaParaEscolher & { nome: string })[]; inicial?: { companyId: string; appKey: string }; onFim: () => void }) {
  const [companyId, setCompanyId] = useState(inicial?.companyId ?? "");
  const [appKey, setAppKey] = useState(inicial?.appKey ?? "");
  const [appSecret, setAppSecret] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  // A tela pode ter dois destes abertos (conta nova e troca de chave).
  const id = useId();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        startTransition(async () => {
          const r = await salvarContaOmieAction({ companyId, appKey, appSecret });
          if ("error" in r) setErro(r.error);
          else onFim();
        });
      }}
    >
      {inicial && <input type="hidden" name="companyId" value={companyId} />}
      {/* Conta nova na janela (15/10/2026): a empresa ocupa a linha, e as duas
          chaves dividem a de baixo. Na troca de chave, só as duas. */}
      <FieldGrid columns="sm:grid-cols-2">
        {!inicial && (
          <CampoForm label="Empresa" htmlFor={`${id}-empresa`} className="sm:col-span-2">
            <CampoDeEmpresa
              id={`${id}-empresa`}
              name="companyId"
              opcoes={opcoesDeEmpresa(empresas)}
              onChange={setCompanyId}
            />
          </CampoForm>
        )}
        <CampoForm label="App Key" htmlFor={`${id}-app-key`}>
          <Input id={`${id}-app-key`} value={appKey} onChange={(e) => setAppKey(e.target.value)} autoComplete="off" />
        </CampoForm>
        <CampoForm label="App Secret" htmlFor={`${id}-app-secret`}>
          <Input
            id={`${id}-app-secret`}
            type="password"
            value={appSecret}
            onChange={(e) => setAppSecret(e.target.value)}
            autoComplete="new-password"
            placeholder={inicial ? "Em branco mantém o atual" : ""}
          />
        </CampoForm>
      </FieldGrid>
      <FormFooter pending={pendente} onCancel={onFim} erro={erro} />
    </form>
  );
}

/** Enquanto o Omie responde: a barra que anda e a frase do que está sendo feito. */
function Andamento({ texto }: { texto: string }) {
  return (
    <div className="flex flex-col gap-1.5" role="status">
      <BarraAndando rotulo={texto} />
      <p className="text-helper text-fg-muted">{texto}</p>
    </div>
  );
}

function AvisoDoRetorno({ r }: { r: Retorno }) {
  return (
    <Aviso tom={r.ok ? "sucesso" : "perigo"} icone={r.ok ? <CircleCheck size={14} className="mt-0.5 shrink-0" /> : <CircleAlert size={14} className="mt-0.5 shrink-0" />}>
      {r.texto}
    </Aviso>
  );
}

/** O selo da conta, com a data da virada já escrita para a dica. */
const situacaoNaTela = (c: ContaOmieNaTela) => situacaoDaConta({ ...c, viradaEm: c.viradaEm ? formatInstantDate(c.viradaEm) : null });

const primeiraMaiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * A leitura das contas em números (09/12/2026, MEL-1287): os quatro cartões, o
 * que pede um olhar numa lista curta e a conciliação num bloco fechado. Era uma
 * frase só, com até vinte partes, dentro da linha da tabela.
 */
function NumerosDaLeitura({ leitura }: { leitura: ResumoDaLeituraDasContas }) {
  const { numeros: n, gravou, pontos, conciliacao } = leitura;
  return (
    <div className="flex flex-col gap-4">
      <FaixaDeTotais
        compacta
        destaque={false}
        className=""
        itens={[
          { rotulo: gravou ? "Contas novas" : "Contas que entram", valor: NUMERO.format(n.novas), tom: "text-brand" },
          { rotulo: gravou ? "Atualizadas" : "Seriam atualizadas", valor: NUMERO.format(n.atualizadas) },
          { rotulo: "Sem mudança", valor: NUMERO.format(n.semMudanca), tom: "text-fg-muted" },
          { rotulo: gravou ? "Categorias criadas" : "Categorias novas no plano", valor: NUMERO.format(n.categoriasNovas) },
        ]}
      />
      <p className="text-helper text-fg-muted">
        {NUMERO.format(n.lidos)} {n.lidos === 1 ? "movimento lido" : "movimentos lidos"} no Omie.
      </p>
      {pontos.length > 0 && (
        <div>
          <p className="text-label font-semibold text-fg">Para conferir</p>
          <ul className="mt-1.5 flex flex-col gap-1 text-ui text-fg-secondary">
            {pontos.map((p) => (
              <li key={p} className="flex items-start gap-2">
                <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-warning" />
                <span className="min-w-0">{primeiraMaiuscula(p)}.</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {conciliacao.length > 0 && (
        <BlocoRecolhivel titulo="Contas bancárias e conciliação" resumo={contarItens(conciliacao.length, "item", "itens")} className="bg-surface-2">
          <ul className="flex flex-col gap-1 text-ui text-fg-secondary">
            {conciliacao.map((p) => (
              <li key={p}>{primeiraMaiuscula(p)}.</li>
            ))}
          </ul>
        </BlocoRecolhivel>
      )}
    </div>
  );
}

/**
 * Uma conta do Omie por empresa cliente. A 41 opera o Omie dos clientes do BPO;
 * cada empresa tem App Key e App Secret próprios (no Omie, em Configurações ›
 * Aplicativos). Login e senha do Omie não servem para a API.
 *
 * Desde 09/12/2026 (MEL-1287, escolha B do Kauan) a janela tem duas telas: a
 * lista das empresas, limpa (empresa, App Key, um selo e "Abrir"), e a empresa
 * aberta, com as etapas 1 Testar → 2 Prévia → 3 Importar e "‹ Todas as
 * empresas" para voltar. O que volta de cada ação aparece na etapa, e não mais
 * dentro da linha da tabela.
 */
export function ContasOmie({
  contas,
  empresas,
  podeDesfazerVirada = false,
}: {
  contas: ContaOmieNaTela[];
  empresas: (EmpresaParaEscolher & { nome: string })[];
  /** Super Admin: o "Voltar a ler do Omie", para a virada feita por engano. */
  podeDesfazerVirada?: boolean;
}) {
  const { dialog, requestConfirm } = useConfirm();
  const [novo, setNovo] = useState(false);
  const [trocandoChave, setTrocandoChave] = useState(false);
  const [aberta, setAberta] = useState<string | null>(null);
  const [etapa, setEtapa] = useState<ChaveDaEtapa>("testar");
  const [notasAbertas, setNotasAbertas] = useState(false);
  const [porEmpresa, setPorEmpresa] = useState<Record<string, DaEmpresa>>({});
  const [ocupado, setOcupado] = useState<{ companyId: string; acao: Acao } | null>(null);
  const tituloDaEmpresa = useRef<HTMLHeadingElement>(null);

  const conta = aberta ? contas.find((c) => c.companyId === aberta) : undefined;
  const semConta = empresas.filter((e) => !contas.some((c) => c.companyId === e.id));

  // Ao abrir uma empresa, o foco vai para o nome dela: quem usa teclado ou
  // leitor de tela fica sabendo que a janela trocou de conteúdo.
  useEffect(() => {
    if (aberta) tituloDaEmpresa.current?.focus();
  }, [aberta]);

  function guardar(companyId: string, parte: Partial<DaEmpresa>) {
    setPorEmpresa((p) => ({ ...p, [companyId]: { ...p[companyId], ...parte } }));
  }

  function estadoDe(c: ContaOmieNaTela): EstadoDaEmpresaNoOmie {
    const local = porEmpresa[c.companyId];
    return {
      saude: c.saude,
      virada: Boolean(c.viradaEm),
      previaFeita: local?.previa?.ok === true,
      importou: c.importouAsContas || local?.importacao?.ok === true,
    };
  }

  async function rodar(companyId: string, acao: Acao, fn: () => Promise<void>, falha: (texto: string) => Partial<DaEmpresa>) {
    setOcupado({ companyId, acao });
    try {
      await fn();
    } catch {
      guardar(companyId, falha(FALHA_DE_REDE));
    } finally {
      setOcupado(null);
    }
  }

  const testar = (companyId: string) =>
    rodar(
      companyId,
      "testar",
      async () => {
        const r = await testarContaOmieAction(companyId);
        guardar(companyId, { teste: "error" in r ? { ok: false, texto: r.error } : { ok: true, texto: r.mensagem ?? "Conectado." } });
      },
      (texto) => ({ teste: { ok: false, texto } })
    );

  const lerContas = (companyId: string, gravar: boolean) =>
    rodar(
      companyId,
      gravar ? "importar" : "previa",
      async () => {
        const r = await contasDoOmieAction(companyId, gravar);
        const leitura: Leitura = "error" in r ? { ok: false, texto: r.error } : { ok: true, leitura: r.leitura };
        guardar(companyId, gravar ? { importacao: leitura } : { previa: leitura });
      },
      (texto) => (gravar ? { importacao: { ok: false, texto } } : { previa: { ok: false, texto } })
    );

  const lerNotas = (companyId: string) =>
    rodar(
      companyId,
      "notas",
      async () => guardar(companyId, { notas: await previaDasNotasOmieAction(companyId) }),
      (texto) => ({ notas: { erro: texto } })
    );

  const importarNotas = (companyId: string) =>
    rodar(
      companyId,
      "importarNotas",
      async () => {
        const r = await importarNotasOmieAction(companyId);
        guardar(companyId, { aviso: "error" in r ? { ok: false, texto: r.error } : { ok: true, texto: r.mensagem ?? "Notas lidas." } });
      },
      (texto) => ({ aviso: { ok: false, texto } })
    );

  // A virada para o Connect (lote E): a última leitura, e a leitura do
  // financeiro desliga. A confirmação diz o que muda, porque desfazer é só
  // com o Super Admin.
  function virar(c: ContaOmieNaTela) {
    requestConfirm(
      {
        title: `Virar ${c.empresa} para o Connect?`,
        description:
          "O Connect lê as contas do Omie uma última vez e desliga a leitura. Daí em diante as contas desta empresa — inclusive as que vieram do Omie — se editam, pagam e cancelam só no Connect, e o que mudar no Omie não chega mais aqui. Faça quando o BPO parar de lançar no Omie desta empresa. As notas emitidas no Omie continuam entrando.",
        confirmLabel: "Virar para o Connect",
      },
      () =>
        rodar(
          c.companyId,
          "virar",
          async () => {
            const r = await virarParaOConnectAction(c.companyId);
            guardar(c.companyId, { aviso: "error" in r ? { ok: false, texto: r.error } : { ok: true, texto: r.mensagem ?? "Virada feita." } });
          },
          (texto) => ({ aviso: { ok: false, texto } })
        )
    );
  }

  function desfazerVirada(c: ContaOmieNaTela) {
    requestConfirm(
      {
        title: `Voltar a ler ${c.empresa} do Omie?`,
        description:
          "A leitura das contas do Omie volta a ligar. A próxima reescreve, nas contas que vieram do Omie, o que foi mudado no Connect desde a virada — valor, vencimento, competência e categoria voltam aos do Omie. Use só para desfazer uma virada feita por engano.",
        confirmLabel: "Voltar a ler do Omie",
        destructive: true,
      },
      async () => {
        const r = await desfazerViradaAction(c.companyId);
        if ("error" in r) throw new Error(r.error);
        guardar(c.companyId, { aviso: { ok: true, texto: r.mensagem ?? "Virada desfeita." } });
      }
    );
  }

  function abrir(c: ContaOmieNaTela) {
    setAberta(c.companyId);
    setEtapa(etapaInicial(estadoDe(c)));
    setNotasAbertas(false);
  }

  // ─── A lista: uma linha da mesma altura por empresa ────────────────────────
  const lista = (
    <CascoDaTabela
      contagem={contas.length > 0 ? contarItens(contas.length, "empresa", "empresas") : undefined}
      acoes={
        <Button size="sm" onClick={() => setNovo(true)}>
          <Plus size={14} /> Adicionar empresa
        </Button>
      }
    >
      {contas.length === 0 ? (
        <div className="p-4"><VazioDeSecao>Nenhuma empresa com conta do Omie cadastrada ainda.</VazioDeSecao></div>
      ) : (
        <>
          <CartoesNoCelular>
            {contas.map((c) => {
              const s = situacaoNaTela(c);
              return (
                <Cartao key={c.companyId}>
                  <TopoDoCartao nome={c.empresa} />
                  <InfoDoCartao className="tnum">App Key {c.appKey || "—"}</InfoDoCartao>
                  <PeDoCartao>
                    <Selo tom={s.tom} dica={s.dica}>
                      {s.rotulo}
                    </Selo>
                    <Button variant="secondary" size="xs" className="ml-auto" onClick={() => abrir(c)}>
                      Abrir<span className="sr-only"> {c.empresa}</span> <ChevronRight size={12} aria-hidden />
                    </Button>
                  </PeDoCartao>
                </Cartao>
              );
            })}
          </CartoesNoCelular>
          <TabelaFiltravel linhas={contas.map((c) => ({ id: c.companyId, valores: { situacao: situacaoNaTela(c).rotulo } }))}>
            <TabelaNoDesktop padrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Empresa</th>
                    <th className={COLUNA_PELO_CONTEUDO}>App Key</th>
                    <th className={COLUNA_PELO_CONTEUDO}>
                      <FiltroDaColuna rotulo="Situação" chave="situacao" />
                    </th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {contas.map((c) => {
                    const s = situacaoNaTela(c);
                    return (
                      <LinhaFiltravel key={c.companyId} id={c.companyId} className="border-b border-border-soft">
                        <td>
                          <TextoDaCelula linhas={2} className="font-medium text-fg">{c.empresa}</TextoDaCelula>
                        </td>
                        <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary tnum`}>{c.appKey ? <TextoDaCelula largura="max-w-48">{c.appKey}</TextoDaCelula> : "—"}</td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <Selo tom={s.tom} dica={s.dica}>
                            {s.rotulo}
                          </Selo>
                        </td>
                        <td className={COLUNA_PELO_CONTEUDO}>
                          <Button variant="ghost" size="xs" onClick={() => abrir(c)}>
                            Abrir<span className="sr-only"> {c.empresa}</span> <ChevronRight size={12} aria-hidden />
                          </Button>
                        </td>
                      </LinhaFiltravel>
                    );
                  })}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </TabelaFiltravel>
        </>
      )}
    </CascoDaTabela>
  );

  return (
    <>
      {conta ? (
        <EmpresaAberta
          c={conta}
          local={porEmpresa[conta.companyId] ?? {}}
          estado={estadoDe(conta)}
          etapa={etapaPossivel(estadoDe(conta), etapa)}
          irPara={setEtapa}
          ocupado={ocupado}
          notasAbertas={notasAbertas}
          titulo={tituloDaEmpresa}
          voltar={() => setAberta(null)}
          testar={() => testar(conta.companyId)}
          verPrevia={() => lerContas(conta.companyId, false)}
          importar={() => {
            setEtapa("importar");
            lerContas(conta.companyId, true);
          }}
          abrirNotas={(abrirAgora) => {
            setNotasAbertas(abrirAgora);
            const n = porEmpresa[conta.companyId]?.notas;
            if (abrirAgora && (!n || "erro" in n) && ocupado === null) lerNotas(conta.companyId);
          }}
          maisAcoes={(fechar) => (
            <>
              <ItemDoMenu
                icone={<KeyRound />}
                onClick={() => {
                  fechar();
                  setTrocandoChave(true);
                }}
              >
                Trocar chave
              </ItemDoMenu>
              {conta.saude === "ok" && (
                <>
                  <ItemDoMenu
                    icone={<RefreshCw />}
                    descricao="Lê agora as notas emitidas no Omie e grava no acervo."
                    disabled={ocupado !== null}
                    onClick={() => {
                      fechar();
                      importarNotas(conta.companyId);
                    }}
                  >
                    Importar notas
                  </ItemDoMenu>
                  <ItemDoMenu
                    icone={<FileSearch />}
                    disabled={ocupado !== null}
                    onClick={() => {
                      fechar();
                      setNotasAbertas(true);
                      lerNotas(conta.companyId);
                    }}
                  >
                    Prévia das notas
                  </ItemDoMenu>
                </>
              )}
              {!conta.viradaEm && (
                <ItemDoMenu
                  icone={<ArrowRightLeft />}
                  descricao="A última leitura, e daí em diante as contas são do Connect."
                  disabled={ocupado !== null}
                  onClick={() => {
                    fechar();
                    virar(conta);
                  }}
                >
                  Virar para o Connect
                </ItemDoMenu>
              )}
              {conta.viradaEm && podeDesfazerVirada && (
                <ItemDoMenu
                  icone={<Undo2 />}
                  danger
                  onClick={() => {
                    fechar();
                    desfazerVirada(conta);
                  }}
                >
                  Voltar a ler do Omie
                </ItemDoMenu>
              )}
            </>
          )}
        />
      ) : (
        lista
      )}

      {/* Conta nova numa janela, com o rodapé padrão (P19, 15/10/2026). */}
      <Modal open={novo} onClose={() => setNovo(false)} title="Adicionar empresa" maxWidth="max-w-xl">
        {novo && <FormConta empresas={semConta} onFim={() => setNovo(false)} />}
      </Modal>
      {/* A troca de chave sai da linha da tabela para uma janela (MEL-1287). */}
      <Modal open={trocandoChave && Boolean(conta)} onClose={() => setTrocandoChave(false)} title={conta ? `Trocar a chave de ${conta.empresa}` : "Trocar a chave"} maxWidth="max-w-xl">
        {trocandoChave && conta && <FormConta empresas={[]} inicial={{ companyId: conta.companyId, appKey: conta.appKey }} onFim={() => setTrocandoChave(false)} />}
      </Modal>
      {dialog}
    </>
  );
}

/**
 * A empresa aberta na mesma janela: o nome com o selo e o "⋯", as etapas no
 * centro (`Stepper`) e a etapa atual embaixo. As etapas que ainda não abrem
 * ficam desabilitadas com o motivo na dica — o Importar até a prévia.
 */
function EmpresaAberta({
  c,
  local,
  estado,
  etapa,
  irPara,
  ocupado,
  notasAbertas,
  titulo,
  voltar,
  testar,
  verPrevia,
  importar,
  abrirNotas,
  maisAcoes,
}: {
  c: ContaOmieNaTela;
  local: DaEmpresa;
  estado: EstadoDaEmpresaNoOmie;
  etapa: ChaveDaEtapa;
  irPara: (e: ChaveDaEtapa) => void;
  ocupado: { companyId: string; acao: Acao } | null;
  notasAbertas: boolean;
  titulo: React.RefObject<HTMLHeadingElement | null>;
  voltar: () => void;
  testar: () => void;
  verPrevia: () => void;
  importar: () => void;
  abrirNotas: (abrir: boolean) => void;
  maisAcoes: (fechar: () => void) => React.ReactNode;
}) {
  const s = situacaoNaTela(c);
  const regras = regraDasEtapas(estado);
  const previaLiberada = regras[1].liberada;
  const fazendo = (a: Acao) => ocupado?.companyId === c.companyId && ocupado.acao === a;
  const travado = ocupado !== null;

  // O resultado do teste: o desta tela, senão o erro guardado, senão a conexão em dia.
  const teste: Retorno | null =
    local.teste ?? (c.lastError ? { ok: false, texto: c.lastError } : c.saude === "ok" ? { ok: true, texto: "Conexão em dia com o Omie." } : null);

  const novas = local.previa?.ok ? local.previa.leitura.numeros.novas : 0;
  const rotuloDoImportar = novas > 0 ? `Importar ${NUMERO.format(novas)} ${novas === 1 ? "conta nova" : "contas novas"}` : "Importar as contas";

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Button variant="link" className="inline-flex items-center gap-1 text-ui" onClick={voltar}>
          <ChevronLeft size={14} aria-hidden /> Todas as empresas
        </Button>
        <div className="mt-2 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 ref={titulo} tabIndex={-1} className="min-w-0 break-words text-card-title font-semibold text-fg outline-none">
                {c.empresa}
              </h3>
              <Selo tom={s.tom} dica={s.dica}>
                {s.rotulo}
              </Selo>
            </div>
            <p className="text-ui text-fg-muted tnum">App Key {c.appKey || "—"}</p>
          </div>
          <MenuDaLinhaDoAdmin rotulo={`Mais ações de ${c.empresa}`} largura={260}>
            {maisAcoes}
          </MenuDaLinhaDoAdmin>
        </div>
      </div>

      {fazendo("importarNotas") && <Andamento texto="Lendo as notas emitidas no Omie…" />}
      {fazendo("virar") && <Andamento texto="Fazendo a última leitura das contas no Omie…" />}
      {local.aviso && !fazendo("importarNotas") && !fazendo("virar") && <AvisoDoRetorno r={local.aviso} />}

      <Stepper steps={passosDoOmie(estado, etapa)} onStepClick={(i) => irPara(ETAPAS_DO_OMIE[i].chave)} />

      <section aria-label={ETAPAS_DO_OMIE.find((e) => e.chave === etapa)?.rotulo} className="flex flex-col gap-4">
        {etapa === "testar" && (
          <>
            <p className="text-ui text-fg-secondary">O Connect entra no Omie com a chave desta empresa e confere o CNPJ.</p>
            {fazendo("testar") ? <Andamento texto="Testando a conexão com o Omie…" /> : teste && <AvisoDoRetorno r={teste} />}
            {c.viradaEm && (
              <Aviso tom="neutro">
                Virou para o Connect em {formatInstantDate(c.viradaEm)}: as contas são do Connect, e as notas emitidas no Omie continuam entrando.
              </Aviso>
            )}
            {previaLiberada ? (
              <FormFooter
                pending={false}
                submitLabel="Ver a prévia"
                submitDisabled={travado}
                onSubmit={() => {
                  irPara("previa");
                  if (!estado.previaFeita) verPrevia();
                }}
                secundaria={{ rotulo: local.teste ? "Testar de novo" : "Testar", onClick: testar, disabled: travado }}
              />
            ) : (
              <FormFooter pending={fazendo("testar")} pendingLabel="Testando…" submitLabel={local.teste ? "Testar de novo" : "Testar"} submitDisabled={travado} onSubmit={testar} />
            )}
          </>
        )}

        {etapa === "previa" && (
          <>
            <p className="flex flex-wrap items-center gap-2 text-ui text-fg-secondary">
              O que entraria no Connect se você importar agora. <Selo tom="neutro">nada é gravado</Selo>
            </p>
            {fazendo("previa") ? (
              <Andamento texto="Lendo as contas no Omie… Conta grande leva alguns minutos." />
            ) : local.previa?.ok ? (
              <NumerosDaLeitura leitura={local.previa.leitura} />
            ) : local.previa ? (
              <AvisoDoRetorno r={{ ok: false, texto: local.previa.texto }} />
            ) : null}
            {local.previa?.ok ? (
              <FormFooter
                pending={false}
                submitLabel={rotuloDoImportar}
                submitDisabled={travado}
                onSubmit={importar}
                secundaria={{ rotulo: "Ver de novo", onClick: verPrevia, disabled: travado }}
              />
            ) : (
              <FormFooter pending={fazendo("previa")} pendingLabel="Lendo o Omie…" submitLabel={local.previa ? "Tentar de novo" : "Ver a prévia"} submitDisabled={travado} onSubmit={verPrevia} />
            )}
          </>
        )}

        {etapa === "importar" && (
          <>
            <p className="text-ui text-fg-secondary">
              Grava no Connect as contas a pagar e a receber do Omie desta empresa e cria no plano as categorias que faltam. Daqui em diante, o Connect lê as contas a cada 6 horas.
            </p>
            {fazendo("importar") ? (
              <Andamento texto="Importando as contas do Omie… Conta grande leva alguns minutos." />
            ) : local.importacao?.ok ? (
              <>
                <AvisoDoRetorno r={{ ok: true, texto: "Contas importadas. Daqui em diante, o Connect lê as contas do Omie desta empresa a cada 6 horas." }} />
                <NumerosDaLeitura leitura={local.importacao.leitura} />
              </>
            ) : local.importacao ? (
              <AvisoDoRetorno r={{ ok: false, texto: local.importacao.texto }} />
            ) : null}
            {local.importacao?.ok ? (
              <FormFooter pending={false} submitLabel="Voltar à lista" onSubmit={voltar} />
            ) : (
              <FormFooter
                pending={fazendo("importar")}
                pendingLabel="Importando…"
                submitLabel={local.importacao ? "Tentar de novo" : rotuloDoImportar}
                submitDisabled={travado}
                onSubmit={importar}
                secundaria={{ rotulo: "Voltar à prévia", onClick: () => irPara("previa"), disabled: travado }}
              />
            )}
          </>
        )}
      </section>

      {/* As notas são outra leitura, técnica: a estrutura que o Omie devolve,
          num bloco fechado, lida só quando se abre. */}
      {c.saude === "ok" && (
        <BlocoRecolhivel
          titulo="Notas fiscais: o que o Omie devolve"
          resumo="NF-e e NFS-e · técnico"
          aberto={notasAbertas}
          onAbertoChange={abrirNotas}
          className="bg-surface-2"
        >
          {fazendo("notas") ? (
            <Andamento texto="Lendo as notas no Omie…" />
          ) : local.notas ? (
            <>
              <p className="mb-2 text-helper text-fg-muted">Só leitura: nada foi gravado no Connect nem alterado no Omie.</p>
              {"erro" in local.notas ? (
                <p className="text-fs-2 text-danger">{local.notas.erro}</p>
              ) : (
                <div className="grid gap-3 lg:grid-cols-2">
                  <BlocoDaPrevia titulo="NF-e (produtos/nfconsultar · ListarNF)" p={local.notas.nfe} />
                  <BlocoDaPrevia titulo="NFS-e (servicos/nfse · ListarNFSEs)" p={local.notas.nfse} />
                </div>
              )}
            </>
          ) : null}
        </BlocoRecolhivel>
      )}
    </div>
  );
}
