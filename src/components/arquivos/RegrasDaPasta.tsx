"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Info } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoNumero } from "@/components/ui/CampoNumero";
import { FormFooter } from "@/components/ui/FormFooter";
import { FormSection } from "@/components/ui/FormSection";
import { Input } from "@/components/ui/Input";
import { LinhaDeAjuste } from "@/components/ui/LinhaDeAjuste";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";
import { Select } from "@/components/ui/Select";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { useToast } from "@/components/ui/Toast";
import { centavosEmReais } from "@/lib/drive/regrasDaPasta/dinheiro";
import type { RegraDigitada } from "@/lib/drive/regrasDaPasta/regras";
import type { LinhaDaPrevia } from "@/lib/drive/regrasDaPasta/servidor";
import {
  DEFINICAO_DO_TIPO,
  MAX_DA_SUBPASTA,
  MAX_DO_PREFIXO,
  PADROES_DE_NOME,
  TETO_DE_IA_MAXIMO,
  ehTipoDeRegra,
  padraoDeNome,
  padraoInicial,
  type OpcoesDaRegra,
  type TipoDeRegra,
} from "@/lib/drive/regrasDaPasta/tipos";
import { abrirRegraDaPasta, salvarRegraDaPasta, tentarDeNovoNaRegra, verPreviaDaRegra, type PainelDaRegra } from "@/app/(app)/arquivos/regrasActions";
import { EscolhaDoTipoDeRegra, SeloDeIa } from "./EscolhaDoTipoDeRegra";
import { HistoricoDaRegra, PreviaDaRegra } from "./HistoricoDaRegra";

export { SeloDaSituacao } from "./HistoricoDaRegra";

/** O nome que a subpasta ganha ao ligar o ajuste. */
const SUBPASTA_SUGERIDA = "Prontos";

/**
 * "Regras desta pasta" (15/12/2026, FUN-1335; os outros robôs em 17/12/2026,
 * FUN-1420): a regra automática da pasta, aberta pelo "⋯" dela ou pela tela
 * "Regras das pastas". A regra nova começa pela escolha do que ela faz, em
 * cartões; depois vêm só os ajustes que valem para esse tipo. A prévia lê os
 * arquivos mais novos da pasta sem mexer em nada; o histórico, fechado, traz cada
 * envio com o resumo na linha e o "Tentar de novo" no que precisou de revisão.
 */
export function RegrasDaPasta({ pastaId, onClose }: { pastaId: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [painel, setPainel] = useState<PainelDaRegra | null>(null);
  const [regra, setRegra] = useState<RegraDigitada | null>(null);
  /** A escolha do tipo está aberta: na regra nova, ou depois do "Trocar". */
  const [escolhendo, setEscolhendo] = useState<{ tipo: string } | null>(null);
  const [naSubpasta, setNaSubpasta] = useState(false);
  const [teto, setTeto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [previa, setPrevia] = useState<LinhaDaPrevia[] | null>(null);
  const [lendo, startLendo] = useTransition();
  const [salvando, startSalvando] = useTransition();
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    let vivo = true;
    abrirRegraDaPasta(pastaId).then((r) => {
      if (!vivo) return;
      setCarregando(false);
      if ("error" in r) {
        setErro(r.error);
        return;
      }
      setPainel(r);
      setRegra(r.regra);
      setNaSubpasta(r.regra.opcoes.subpasta !== "");
      setTeto(String(r.regra.opcoes.tetoIaCentavos / 100));
      if (!r.regra.id && r.podeConfigurar) setEscolhendo({ tipo: "" });
    });
    return () => {
      vivo = false;
    };
  }, [pastaId]);

  /** Depois do "Tentar de novo": o histórico novo, sem perder o que está sendo editado. */
  function recarregar() {
    abrirRegraDaPasta(pastaId).then((r) => {
      if (!("error" in r)) setPainel(r);
    });
  }

  const travado = !painel?.podeConfigurar;
  const mudar = (m: Partial<RegraDigitada>) => {
    setRegra((r) => (r ? { ...r, ...m } : r));
    setPrevia(null);
  };
  const ajustar = (m: Partial<OpcoesDaRegra>) => {
    setRegra((r) => (r ? { ...r, opcoes: { ...r.opcoes, ...m } } : r));
    setPrevia(null);
  };
  /** A regra como vai para o servidor, com o interruptor da subpasta e o teto, que aqui é texto. */
  const digitada = (r: RegraDigitada): RegraDigitada => ({
    ...r,
    opcoes: { ...r.opcoes, subpasta: naSubpasta ? r.opcoes.subpasta : "", tetoIaCentavos: Math.round(Number(teto) * 100) },
  });

  function escolherTipo() {
    if (!escolhendo || !regra) return;
    if (escolhendo.tipo !== regra.tipo) mudar({ tipo: escolhendo.tipo, padrao: padraoInicial(escolhendo.tipo) });
    setErro(null);
    setEscolhendo(null);
  }

  function verPrevia() {
    if (!regra) return;
    setErro(null);
    startLendo(async () => {
      const r = await verPreviaDaRegra(pastaId, digitada(regra));
      if ("error" in r) setErro(r.error);
      else setPrevia(r.linhas);
    });
  }

  function salvar() {
    if (!regra) return;
    setErro(null);
    startSalvando(async () => {
      const r = await salvarRegraDaPasta(pastaId, digitada(regra));
      if ("error" in r) {
        setErro(r.error);
        return;
      }
      toast.success(regra.ativa ? "Regra salva e ligada." : "Regra salva, desligada.");
      router.refresh();
      onClose();
    });
  }

  function tentarDeNovo(execucaoId: string) {
    startLendo(async () => {
      const r = await tentarDeNovoNaRegra(execucaoId);
      if ("error" in r) {
        toast.error(r.error);
        return;
      }
      toast.success("O arquivo voltou para a fila. Em até um minuto a regra lê de novo.");
      recarregar();
      router.refresh();
    });
  }

  const tipo = regra && ehTipoDeRegra(regra.tipo) ? regra.tipo : null;
  const fechar = (
    <RodapeDaJanela>
      <Button type="button" variant="secondary" size="sm" onClick={onClose}>
        Fechar
      </Button>
    </RodapeDaJanela>
  );

  return (
    <Modal open onClose={onClose} title="Regras desta pasta" maxWidth="max-w-2xl">
      {carregando && !painel ? (
        <VazioDeSecao anunciar>Carregando a regra…</VazioDeSecao>
      ) : !painel || !regra ? (
        <Aviso>{erro ?? "Não deu para abrir a regra desta pasta."}</Aviso>
      ) : escolhendo ? (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            escolherTipo();
          }}
        >
          <p className="text-helper text-fg-muted">
            O que o Connect faz com cada arquivo que chegar em <strong className="text-fg">{painel.pasta.nome}</strong>?
          </p>
          <RegraHerdada painel={painel} />
          <EscolhaDoTipoDeRegra valor={escolhendo.tipo} onChange={(t) => setEscolhendo({ tipo: t })} />
          <FormFooter
            pending={false}
            submitLabel="Continuar"
            submitDisabled={!escolhendo.tipo}
            cancelLabel={tipo ? "Voltar" : "Cancelar"}
            onCancel={tipo ? () => setEscolhendo(null) : onClose}
            fixo="modal"
          />
        </form>
      ) : !tipo ? (
        <>
          <Aviso tom="neutro">Esta pasta não tem regra. Quem coordena um dos setores dela pode criar uma.</Aviso>
          {fechar}
        </>
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            salvar();
          }}
        >
          <p className="text-helper text-fg-muted">
            O que chegar em <strong className="text-fg">{painel.pasta.nome}</strong> (pela tela, pelo portal, pela API ou pela pasta de rede) passa pela regra em até um minuto. O que der
            errado fica onde chegou, marcado para revisão. Nada é apagado.
          </p>
          <RegraHerdada painel={painel} />
          {travado && <Aviso tom="neutro">Só quem coordena um dos setores da pasta configura a regra. Você vê como ela está.</Aviso>}

          <OQueFaz tipo={tipo} aoTrocar={travado ? null : () => setEscolhendo({ tipo })} />
          <NomeDoArquivo tipo={tipo} regra={regra} travado={travado} mudar={mudar} ajustar={ajustar} />
          {DEFINICAO_DO_TIPO[tipo].ajustes.omie && <DadosDoOmie painel={painel} opcoes={regra.opcoes} travado={travado} ajustar={ajustar} />}
          {DEFINICAO_DO_TIPO[tipo].usaIa && <TetoDeIa tipo={tipo} painel={painel} teto={teto} travado={travado} aoMudar={setTeto} />}
          <Ajustes
            tipo={tipo}
            painel={painel}
            regra={regra}
            travado={travado}
            mudar={mudar}
            ajustar={ajustar}
            naSubpasta={naSubpasta}
            aoMudarSubpasta={(v) => {
              setNaSubpasta(v);
              ajustar(v && !regra.opcoes.subpasta ? { subpasta: SUBPASTA_SUGERIDA } : {});
            }}
          />

          {!travado && <PreviaDaRegra tipo={tipo} linhas={previa} lendo={lendo} aoPedir={verPrevia} />}
          {painel.regra.id && (
            <HistoricoDaRegra
              tipo={tipo}
              // A planilha é a do tipo gravado: trocar o tipo na janela, sem salvar, não muda o que já foi lido.
              planilha={tipo === painel.regra.tipo && DEFINICAO_DO_TIPO[tipo].planilha ? `/arquivos/regras/${painel.regra.id}/planilha` : null}
              lotes={painel.historico}
              lendo={lendo}
              aoTentar={tentarDeNovo}
            />
          )}

          {travado ? fechar : <FormFooter pending={salvando} submitLabel="Salvar regra" pendingLabel="Salvando…" onCancel={onClose} erro={erro ?? undefined} fixo="modal" />}
        </form>
      )}
    </Modal>
  );
}

function RegraHerdada({ painel }: { painel: PainelDaRegra }) {
  if (!painel.herdada) return null;
  return (
    <Aviso tom="info" icone={<Info size={14} />}>
      A regra de{" "}
      <Link href={`/arquivos/pasta/${painel.herdada.pastaId}`} className="underline">
        {painel.herdada.pastaNome}
      </Link>{" "}
      já vale aqui. Uma regra nesta pasta passa a valer no lugar dela.
    </Aviso>
  );
}

function OQueFaz({ tipo, aoTrocar }: { tipo: TipoDeRegra; aoTrocar: (() => void) | null }) {
  const d = DEFINICAO_DO_TIPO[tipo];
  return (
    <FormSection title="O que a regra faz">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-label font-semibold text-fg">
            {d.rotulo}
            {d.usaIa && <SeloDeIa />}
          </p>
          <p className="mt-0.5 text-helper text-fg-muted">
            {d.explicacao} Lê {d.arquivos}; o resto que chegar fica como veio.
          </p>
        </div>
        {aoTrocar && (
          <Button type="button" variant="secondary" size="sm" onClick={aoTrocar}>
            Trocar
          </Button>
        )}
      </div>
    </FormSection>
  );
}

type Mudancas = { travado: boolean; mudar: (m: Partial<RegraDigitada>) => void; ajustar: (m: Partial<OpcoesDaRegra>) => void };

/** O nome que o arquivo ganha (ou a pasta para onde vai), com o exemplo. Com um padrão só, não há o que escolher. */
function NomeDoArquivo({ tipo, regra, travado, mudar, ajustar }: { tipo: TipoDeRegra; regra: RegraDigitada } & Mudancas) {
  const { gera, ajustes } = DEFINICAO_DO_TIPO[tipo];
  const padroes = PADROES_DE_NOME.filter((p) => p.tipo === tipo);
  const escolhido = padraoDeNome(regra.padrao);
  const prefixo = ajustes.prefixo ? regra.opcoes.prefixo.trim() : "";
  const exemplo = escolhido ? `Ex.: ${prefixo ? `${prefixo} - ` : ""}${escolhido.exemplo}` : undefined;
  return (
    <FormSection title={gera ? "O arquivo criado" : tipo === "xml-cnpj" ? "A pasta de cada XML" : "O nome do arquivo"}>
      <div className="grid gap-4 sm:grid-cols-2">
        {padroes.length > 1 ? (
          <CampoForm label="Padrão do nome" htmlFor="regra-padrao" helper={exemplo} className="sm:col-span-2">
            <Select id="regra-padrao" value={regra.padrao} disabled={travado} onChange={(e) => mudar({ padrao: e.target.value })}>
              {padroes.map((p) => (
                <option key={p.codigo} value={p.codigo}>
                  {p.modelo}
                </option>
              ))}
            </Select>
          </CampoForm>
        ) : (
          <div className="min-w-0 sm:col-span-2">
            <p className="text-label font-medium text-fg wrap-anywhere">{escolhido?.modelo}</p>
            <p className="mt-1 text-helper text-fg-muted wrap-anywhere">{exemplo}</p>
          </div>
        )}
        {ajustes.prefixo && (
          <CampoForm label="Começo do nome (opcional)" htmlFor="regra-prefixo" dica="Um texto curto antes de tudo, como o apelido da empresa. Serve para juntar os arquivos dela numa pasta misturada.">
            <Input id="regra-prefixo" value={regra.opcoes.prefixo} maxLength={MAX_DO_PREFIXO} disabled={travado} placeholder="Ex.: MATRIZ" onChange={(e) => ajustar({ prefixo: e.target.value })} />
          </CampoForm>
        )}
      </div>
    </FormSection>
  );
}

/** O que a planilha de contas a receber do Omie pede e a fatura não traz. */
function DadosDoOmie({ painel, opcoes, travado, ajustar }: { painel: PainelDaRegra; opcoes: OpcoesDaRegra } & Omit<Mudancas, "mudar">) {
  const automatico = painel.planilhas.find((p) => /^modelo/i.test(p.nome));
  return (
    <FormSection title="Para o Omie" descricao="Escreva como está no cadastro do Omie: o importador só aceita o nome igual.">
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoForm label="Categoria" htmlFor="regra-omie-categoria" required>
          <Input id="regra-omie-categoria" value={opcoes.omieCategoria} maxLength={120} required disabled={travado} onChange={(e) => ajustar({ omieCategoria: e.target.value })} />
        </CampoForm>
        <CampoForm label="Conta corrente" htmlFor="regra-omie-conta" required>
          <Input id="regra-omie-conta" value={opcoes.omieConta} maxLength={120} required disabled={travado} onChange={(e) => ajustar({ omieConta: e.target.value })} />
        </CampoForm>
        <CampoForm label="Projeto" htmlFor="regra-omie-projeto" helper="Vazio: o nome desta pasta.">
          <Input id="regra-omie-projeto" value={opcoes.omieProjeto} maxLength={120} disabled={travado} placeholder={painel.pasta.nome} onChange={(e) => ajustar({ omieProjeto: e.target.value })} />
        </CampoForm>
        <CampoForm
          label="Modelo do Omie"
          htmlFor="regra-omie-modelo"
          dica="A planilha de contas a receber que se baixa no Omie para importar. Guarde uma em branco nesta pasta. Com uma planilha de placas (nome começando por PLACAS ou FROTA), o departamento sai pela placa."
          helper={automatico || opcoes.modeloId ? undefined : "Falta o modelo: guarde nesta pasta a planilha do Omie, com o nome começando por MODELO."}
        >
          <Select id="regra-omie-modelo" value={opcoes.modeloId ?? ""} disabled={travado} onChange={(e) => ajustar({ modeloId: e.target.value || null })}>
            <option value="">{automatico ? `Automático (${automatico.nome})` : "Automático (o que começa com MODELO)"}</option>
            {painel.planilhas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome}
              </option>
            ))}
          </Select>
        </CampoForm>
      </div>
    </FormSection>
  );
}

/** A IA tem custo por documento: o teto do mês, o que já gastou e o aviso de quando está desligada no escritório. */
function TetoDeIa({ tipo, painel, teto, travado, aoMudar }: { tipo: TipoDeRegra; painel: PainelDaRegra; teto: string; travado: boolean; aoMudar: (v: string) => void }) {
  return (
    <FormSection title="Leitura por IA" descricao="O documento é enviado à IA configurada pelo escritório. O que ela lê é conferido com o PDF; na dúvida, o arquivo fica para revisão.">
      {!painel.ia.ligadaNo.includes(tipo) && (
        <Aviso tom="atencao" icone={<Info size={14} />}>
          Esta leitura está desligada no escritório. Um administrador liga em Configurações › Inteligência artificial. Até lá, o que chegar fica para revisão.
        </Aviso>
      )}
      <CampoForm
        label="Teto por mês, em reais"
        htmlFor="regra-teto"
        helper={`Neste mês a regra gastou R$ ${centavosEmReais(painel.ia.gastoNoMes)}. No teto, ela para de ler até o mês virar, e o que chegar fica para revisão.`}
      >
        <CampoNumero id="regra-teto" value={teto} min={1} max={TETO_DE_IA_MAXIMO / 100} required disabled={travado} onChange={(e) => aoMudar(e.target.value)} />
      </CampoForm>
    </FormSection>
  );
}

function Ajustes({
  tipo,
  painel,
  regra,
  travado,
  mudar,
  ajustar,
  naSubpasta,
  aoMudarSubpasta,
}: { tipo: TipoDeRegra; painel: PainelDaRegra; regra: RegraDigitada; naSubpasta: boolean; aoMudarSubpasta: (v: boolean) => void } & Mudancas) {
  const { ajustes, emitente } = DEFINICAO_DO_TIPO[tipo];
  return (
    <div className="divide-y divide-border rounded-lg border border-border">
      <LinhaDeAjuste
        titulo="Regra ligada"
        dica="Desligada, a regra fica guardada e não lê o que chegar."
        ligado={regra.ativa}
        aoMudar={(v) => mudar({ ativa: v })}
        desligado="O que chegar fica como veio."
        disabled={travado}
      />
      <LinhaDeAjuste
        titulo="Vale para as subpastas"
        dica="O que chegar nas pastas de dentro também passa pela regra, menos onde houver regra própria."
        ligado={regra.incluirSubpastas}
        aoMudar={(v) => mudar({ incluirSubpastas: v })}
        desligado="Só o que chegar nesta pasta."
        disabled={travado}
      />
      {ajustes.lerTudo && (
        <LinhaDeAjuste
          titulo="Ler tudo para a planilha"
          dica="Lê também o endereço, as datas e o ISS, que vão na planilha para baixar. Usa a IA em toda nota."
          ligado={regra.opcoes.lerTudo}
          aoMudar={(v) => ajustar({ lerTudo: v })}
          desligado="Só o número, o fornecedor e o valor. A IA entra quando a leitura pronta não basta, e gasta menos."
          disabled={travado}
        />
      )}
      {ajustes.moverParaEmpresa && (
        <LinhaDeAjuste
          titulo={`Mover para a pasta do ${emitente}`}
          dica={`Pelo CNPJ do ${emitente} lido na nota: a subpasta tem o nome da empresa no Connect e é criada na primeira vez.`}
          ligado={regra.moverParaPrestador}
          aoMudar={(v) => mudar({ moverParaPrestador: v })}
          desligado="Não separa por empresa."
          disabled={travado}
        />
      )}
      {ajustes.subpasta && !(ajustes.moverParaEmpresa && regra.moverParaPrestador) && (
        <LinhaDeAjuste
          titulo="Guardar numa subpasta depois de pronto"
          dica="Separa o que já foi lido do que ainda vai chegar. A subpasta é criada na primeira vez."
          ligado={naSubpasta}
          aoMudar={aoMudarSubpasta}
          desligado="Fica na pasta onde chegou."
          disabled={travado}
        >
          <CampoForm label="Nome da subpasta" htmlFor="regra-subpasta" required>
            <Input id="regra-subpasta" value={regra.opcoes.subpasta} maxLength={MAX_DA_SUBPASTA} required disabled={travado} onChange={(e) => ajustar({ subpasta: e.target.value })} />
          </CampoForm>
        </LinhaDeAjuste>
      )}
      <LinhaDeAjuste
        titulo="Abrir cartão quando precisar de revisão"
        dica="Um cartão por envio, no quadro do setor que tiver o gatilho “Arquivo precisa de revisão” ligado na Abertura automática."
        ligado={regra.abrirCartao}
        aoMudar={(v) => mudar({ abrirCartao: v })}
        desligado="O arquivo fica marcado, sem cartão."
        disabled={travado}
      >
        <CampoForm label="Setor do quadro" htmlFor="regra-setor">
          <Select id="regra-setor" value={regra.setorDoCartao ?? ""} disabled={travado} onChange={(e) => mudar({ setorDoCartao: e.target.value || null })}>
            <option value="">Escolha o setor</option>
            {painel.setores.map((s) => (
              <option key={s.code} value={s.code}>
                {s.label}
              </option>
            ))}
          </Select>
        </CampoForm>
      </LinhaDeAjuste>
    </div>
  );
}
