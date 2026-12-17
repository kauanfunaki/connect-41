"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, Info, RotateCcw } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { FormSection } from "@/components/ui/FormSection";
import { LinhaDeAjuste } from "@/components/ui/LinhaDeAjuste";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { useToast } from "@/components/ui/Toast";
import { formatInstantDateTime } from "@/lib/format";
import {
  ROTULO_DA_ORIGEM,
  ROTULO_DA_SITUACAO,
  TEXTOS_DO_TIPO,
  padraoInicial,
  podeTentarDeNovo,
  type OrigemDaExecucao,
  type RegraDigitada,
  type SituacaoDaExecucao,
  type TipoDeRegra,
} from "@/lib/drive/regrasDaPasta/regras";
import type { LinhaDaPrevia } from "@/lib/drive/regrasDaPasta/servidor";
import { abrirRegraDaPasta, salvarRegraDaPasta, tentarDeNovoNaRegra, verPreviaDaRegra, type PainelDaRegra } from "@/app/(app)/arquivos/regrasActions";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

/** O selo da situação de um arquivo na regra. */
export function SeloDaSituacao({ situacao, motivo }: { situacao: string; motivo?: string | null }) {
  const s = ROTULO_DA_SITUACAO[situacao as SituacaoDaExecucao] ?? { rotulo: situacao, tom: "neutro" as const };
  return (
    <Selo tom={s.tom} dica={motivo ?? undefined} className="shrink-0">
      {s.rotulo}
    </Selo>
  );
}

/**
 * "Regras desta pasta" (15/12/2026, FUN-1335, lote 1): a regra automática da
 * pasta, aberta pelo "⋯" dela. Em cima o que a regra faz (tipo, padrão do
 * nome) e os ajustes em linhas com interruptor; a prévia lê os arquivos mais novos
 * da pasta sem mexer em nada; o histórico, fechado, traz cada envio com o
 * resumo na linha e o "Tentar de novo" no que precisou de revisão.
 */
export function RegrasDaPasta({ pastaId, onClose }: { pastaId: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [painel, setPainel] = useState<PainelDaRegra | null>(null);
  const [regra, setRegra] = useState<RegraDigitada | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [previa, setPrevia] = useState<LinhaDaPrevia[] | null>(null);
  const [lendo, startLendo] = useTransition();
  const [salvando, startSalvando] = useTransition();
  const [carregando, setCarregando] = useState(true);

  function aplicar(r: Awaited<ReturnType<typeof abrirRegraDaPasta>>) {
    setCarregando(false);
    if ("error" in r) {
      setErro(r.error);
      return;
    }
    setPainel(r);
    setRegra((atual) => atual ?? r.regra);
  }

  useEffect(() => {
    let vivo = true;
    abrirRegraDaPasta(pastaId).then((r) => {
      if (vivo) aplicar(r);
    });
    return () => {
      vivo = false;
    };
  }, [pastaId]);

  /** Depois do "Tentar de novo": o histórico novo, sem perder o que está sendo editado. */
  function recarregar() {
    abrirRegraDaPasta(pastaId).then(aplicar);
  }

  const travado = !painel?.podeConfigurar;
  const mudar = (m: Partial<RegraDigitada>) => {
    setRegra((r) => (r ? { ...r, ...m } : r));
    setPrevia(null);
  };
  const padroes = painel?.padroes.filter((p) => p.tipo === regra?.tipo) ?? [];
  const padraoEscolhido = padroes.find((p) => p.codigo === regra?.padrao);
  const textos = TEXTOS_DO_TIPO[(regra?.tipo ?? "nfs") as TipoDeRegra] ?? TEXTOS_DO_TIPO.nfs;

  function verPrevia() {
    if (!regra) return;
    setErro(null);
    startLendo(async () => {
      const r = await verPreviaDaRegra(pastaId, regra);
      if ("error" in r) setErro(r.error);
      else setPrevia(r.linhas);
    });
  }

  function salvar() {
    if (!regra) return;
    setErro(null);
    startSalvando(async () => {
      const r = await salvarRegraDaPasta(pastaId, regra);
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

  return (
    <Modal open onClose={onClose} title="Regras desta pasta" maxWidth="max-w-2xl">
      {carregando && !painel ? (
        <VazioDeSecao anunciar>Carregando a regra…</VazioDeSecao>
      ) : !painel || !regra ? (
        <Aviso>{erro ?? "Não deu para abrir a regra desta pasta."}</Aviso>
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            salvar();
          }}
        >
          <p className="text-helper text-fg-muted">
            Quando chegar um {textos.formato} em <strong className="text-fg">{painel.pasta.nome}</strong> (pela tela, pelo portal, pela API ou pela pasta de rede), o Connect lê a nota,
            renomeia pelo padrão e guarda no lugar certo. O que der errado fica onde chegou, marcado para revisão. Nada é apagado.
          </p>

          {painel.herdada && (
            <Aviso tom="info" icone={<Info size={14} />}>
              A regra de{" "}
              <Link href={`/arquivos/pasta/${painel.herdada.pastaId}`} className="underline">
                {painel.herdada.pastaNome}
              </Link>{" "}
              já vale aqui. Uma regra nesta pasta passa a valer no lugar dela.
            </Aviso>
          )}
          {travado && <Aviso tom="neutro">Só quem coordena um dos setores da pasta configura a regra. Você vê como ela está.</Aviso>}

          <FormSection title="O que a regra faz">
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoForm label="Tipo de documento" htmlFor="regra-tipo">
                <Select id="regra-tipo" value={regra.tipo} disabled={travado} onChange={(e) => mudar({ tipo: e.target.value, padrao: padraoInicial(e.target.value) })}>
                  {painel.tipos.map((t) => (
                    <option key={t.codigo} value={t.codigo}>
                      {t.rotulo}
                    </option>
                  ))}
                </Select>
              </CampoForm>
              <CampoForm label="Padrão do nome" htmlFor="regra-padrao" helper={padraoEscolhido ? `Ex.: ${padraoEscolhido.exemplo}` : undefined}>
                <Select id="regra-padrao" value={regra.padrao} disabled={travado} onChange={(e) => mudar({ padrao: e.target.value })}>
                  {padroes.map((p) => (
                    <option key={p.codigo} value={p.codigo}>
                      {p.modelo}
                    </option>
                  ))}
                </Select>
              </CampoForm>
            </div>
          </FormSection>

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
            <LinhaDeAjuste
              titulo={`Mover para a pasta do ${textos.emitente}`}
              dica={`Pelo CNPJ do ${textos.emitente} lido na nota: a subpasta tem o nome da empresa no Connect e é criada na primeira vez.`}
              ligado={regra.moverParaPrestador}
              aoMudar={(v) => mudar({ moverParaPrestador: v })}
              desligado="Só renomeia, sem mover."
              disabled={travado}
            />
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

          {!travado && (
            <FormSection title="Prévia" descricao={`Lê os 5 ${textos.arquivos} mais novos desta pasta e mostra como ficariam. Não muda nada.`}>
              <div className="flex flex-col gap-3">
                <Button type="button" variant="secondary" size="sm" className="self-start" onClick={verPrevia} loading={lendo} loadingLabel="Lendo…">
                  <Eye size={14} aria-hidden /> Ver prévia
                </Button>
                {previa && previa.length === 0 && <VazioDeSecao>Não há {textos.formato} nesta pasta para a prévia.</VazioDeSecao>}
                {previa && previa.length > 0 && (
                  <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Prévia da regra">
                    {previa.map((l) => (
                      <li key={l.arquivoId} className="flex flex-col gap-1 px-3 py-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="min-w-0 truncate text-fs-3 text-fg-muted" data-dica={l.nomeAntes}>
                            {l.nomeAntes}
                          </span>
                          {l.nomeDepois && <ArrowRight size={12} className="shrink-0 text-fg-muted" aria-label="vira" />}
                          {l.nomeDepois && <span className="min-w-0 truncate text-fs-3 font-medium text-fg">{l.nomeDepois}</span>}
                          <span className="ml-auto">
                            <SeloDaSituacao situacao={l.situacao} />
                          </span>
                        </div>
                        {l.motivo && <p className="text-helper text-fg-muted">{l.motivo}</p>}
                        {l.destino && l.situacao === "FEITO" && <p className="text-helper text-fg-muted">Vai para a pasta “{l.destino}”.</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </FormSection>
          )}

          {painel.regra.id && (
            <BlocoRecolhivel
              titulo="Histórico"
              resumo={painel.historico.length === 0 ? "Nenhum envio ainda" : painel.historico.length === 1 ? "1 envio" : `${painel.historico.length} envios`}
            >
              {painel.historico.length === 0 ? (
                <VazioDeSecao>Nada chegou nesta pasta desde que a regra foi criada.</VazioDeSecao>
              ) : (
                <ul className="flex flex-col gap-3" aria-label="Histórico da regra">
                  {painel.historico.map((lote) => (
                    <li key={lote.loteId} className="flex flex-col gap-1">
                      <p className="text-helper text-fg-muted">
                        {formatInstantDateTime(new Date(lote.quando), QUANDO)} · {lote.resumo}
                      </p>
                      <ul className="divide-y divide-border rounded-lg border border-border">
                        {lote.execucoes.map((e) => (
                          <li key={e.id} className="flex flex-col gap-1 px-3 py-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="min-w-0 truncate text-fs-3 text-fg-muted" data-dica={e.nomeAntes}>
                                {e.nomeAntes}
                              </span>
                              {e.nomeDepois && e.situacao === "FEITO" && (
                                <>
                                  <ArrowRight size={12} className="shrink-0 text-fg-muted" aria-label="virou" />
                                  <span className="min-w-0 truncate text-fs-3 font-medium text-fg">{e.nomeDepois}</span>
                                </>
                              )}
                              <span className="ml-auto flex items-center gap-2">
                                <SeloDaSituacao situacao={e.situacao} />
                                {podeTentarDeNovo(e.situacao) && (
                                  <Button type="button" variant="ghost" size="xs" onClick={() => tentarDeNovo(e.id)} disabled={lendo}>
                                    <RotateCcw size={12} aria-hidden /> Tentar de novo
                                  </Button>
                                )}
                              </span>
                            </div>
                            <p className="text-helper text-fg-muted">
                              {ROTULO_DA_ORIGEM[e.origem as OrigemDaExecucao] ?? e.origem}
                              {e.motivo ? ` · ${e.motivo}` : ""}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </BlocoRecolhivel>
          )}

          {travado ? (
            <RodapeDaJanela>
              <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                Fechar
              </Button>
            </RodapeDaJanela>
          ) : (
            <FormFooter pending={salvando} submitLabel="Salvar regra" pendingLabel="Salvando…" onCancel={onClose} erro={erro ?? undefined} fixo="modal" />
          )}
        </form>
      )}
    </Modal>
  );
}
