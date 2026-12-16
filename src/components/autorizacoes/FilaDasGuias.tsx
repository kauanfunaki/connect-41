"use client";

import { useState } from "react";
import { Ban, Check, RotateCcw, Send, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useConfirm } from "@/components/ui/useConfirm";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { cancelarEnvioAction, confirmarQueChegouAction } from "@/app/(app)/autorizacoes/guias/actions";
import type { ParteDaFila } from "@/lib/guias/filaDeEnvio";
import type { SituacaoDoDestinatario, SituacaoDoEnvio } from "@/lib/guias/porEmail";
import { EnviarGuias, type GuiaParaEnviar } from "./EnviarGuias";

/** A linha já escrita pelo servidor: datas e valores em texto. */
export type LinhaDaFila = {
  id: string;
  companyId: string;
  empresa: string;
  descricao: string;
  competencia: string | null;
  vencimento: string;
  valor: string;
  arquivoId: string | null;
  para: { nome: string; email: string }[];
  saiEm: string | null;
  envio: {
    id: string;
    situacao: SituacaoDoEnvio;
    motivo: string | null;
    /** "16/12 14:30 por Fulano" ou "16/12 14:30, sozinha". */
    quando: string;
    destinatarios: { nome: string; email: string; situacao: SituacaoDoDestinatario; motivo: string | null }[];
  } | null;
};

const DO_ENVIO: Record<SituacaoDoEnvio, { rotulo: string; tom: TomDoSelo }> = {
  ENVIANDO: { rotulo: "Enviando", tom: "marca" },
  ENVIADO: { rotulo: "Enviada", tom: "sucesso" },
  PARCIAL: { rotulo: "Enviada em parte", tom: "atencao" },
  FALHOU: { rotulo: "Não saiu", tom: "perigo" },
  CONFERIR: { rotulo: "Sem resposta", tom: "atencao" },
  CANCELADO: { rotulo: "Cancelada", tom: "neutro" },
};
const DO_CONTATO: Record<SituacaoDoDestinatario, string> = {
  PENDENTE: "na vez",
  ENVIANDO: "enviando",
  ENVIADO: "enviado",
  RECUSADO: "endereço recusado",
  FALHOU: "não saiu",
  CONFERIR: "sem resposta",
};

/**
 * A fila das guias por e-mail (16/12/2026, FUN-1373). O que cada parte mostra e
 * deixa fazer: enviar (uma ou várias), escolher quem recebe, resolver o que não
 * deu certo e mandar de novo. Toda gravação é conferida no servidor.
 */
export function FilaDasGuias({ linhas, parte, total, podeEnviar }: { linhas: LinhaDaFila[]; parte: ParteDaFila; total: number; podeEnviar: boolean }) {
  const { dialog, requestConfirm } = useConfirm();
  const [aEnviar, setAEnviar] = useState<GuiaParaEnviar[] | null>(null);
  const emLote = parte === "enviar" && podeEnviar;
  const [selecionadas, setSelecionadas] = useSelecaoDasLinhas(emLote ? linhas.map((l) => l.id) : []);
  const escolhidas = linhas.filter((l) => selecionadas.has(l.id));

  const paraEnviar = (l: LinhaDaFila, opcoes?: GuiaParaEnviar["opcoes"]): GuiaParaEnviar => ({
    id: l.id,
    empresa: l.empresa,
    descricao: l.descricao,
    valor: l.valor,
    vencimento: l.vencimento,
    arquivoId: l.arquivoId,
    para: opcoes?.soQuemFalta ? quemFalta(l) : l.para,
    opcoes,
  });

  function alternar(id: string) {
    setSelecionadas((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }

  function cancelar(l: LinhaDaFila) {
    requestConfirm(
      { title: "Cancelar o envio automático?", description: `${l.descricao}, de ${l.empresa}, não sai sozinha. Ela continua em “A enviar”, para alguém mandar quando quiser.`, confirmLabel: "Cancelar envio", destructive: true },
      async () => {
        const r = await cancelarEnvioAction(l.id);
        return r.ok ? null : { error: r.erro };
      }
    );
  }

  function jaChegou(l: LinhaDaFila) {
    requestConfirm(
      { title: "O cliente recebeu esta guia?", description: `Confirme com ${l.empresa} antes. A guia passa a contar como enviada.`, confirmLabel: "Já chegou" },
      async () => {
        const r = await confirmarQueChegouAction(l.envio!.id);
        return r.ok ? null : { error: r.erro };
      }
    );
  }

  const lote =
    escolhidas.length > 0 ? (
      <>
        <span className="inline-flex items-center gap-2.5">
          <Checkbox checked onChange={() => setSelecionadas(new Set())} aria-label="Desmarcar todas" />
          <span aria-live="polite" className="font-semibold text-fg">
            {escolhidas.length} {escolhidas.length === 1 ? "selecionada" : "selecionadas"}
          </span>
        </span>
        <Button variant="ghost" size="xs" onClick={() => setSelecionadas(new Set())}>
          Limpar
        </Button>
        <span className="ml-auto">
          <Button size="sm" onClick={() => setAEnviar(escolhidas.map((l) => paraEnviar(l)))}>
            <Send size={14} aria-hidden /> Conferir e enviar
          </Button>
        </span>
      </>
    ) : undefined;

  return (
    <>
      <CascoDaTabela contagem={contarItens(total, "guia", "guias")} lote={lote}>
        <TabelaPadrao>
          <table className="w-full min-w-215">
            <thead>
              <tr>
                {emLote && (
                  <th className={COLUNA_PELO_CONTEUDO}>
                    <Checkbox
                      checked={escolhidas.length === linhas.length}
                      onChange={() => setSelecionadas(escolhidas.length === linhas.length ? new Set() : new Set(linhas.map((l) => l.id)))}
                      aria-label="Marcar as guias desta página"
                    />
                  </th>
                )}
                <th>Empresa</th>
                <th>Guia</th>
                <th className={COLUNA_PELO_CONTEUDO}>Vencimento</th>
                <th className={COLUNA_PELO_CONTEUDO}>Valor</th>
                <th>{parte === "enviadas" || parte === "conferir" ? "Envio" : "Para quem"}</th>
                <CabecalhoDeAcoes />
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.id}>
                  {emLote && (
                    <td>
                      <Checkbox checked={selecionadas.has(l.id)} onChange={() => alternar(l.id)} aria-label={`Marcar ${l.descricao} de ${l.empresa}`} />
                    </td>
                  )}
                  <td>
                    <TextoDaCelula linhas={2}>{l.empresa}</TextoDaCelula>
                  </td>
                  <td>
                    <TextoDaCelula linhas={2}>{l.descricao}</TextoDaCelula>
                    {l.arquivoId && (
                      <a href={`/api/arquivos/${l.arquivoId}?ver=1`} target="_blank" rel="noreferrer" className="text-fs-2 text-brand underline">
                        Ver o PDF
                      </a>
                    )}
                  </td>
                  <td className="tabular-nums whitespace-nowrap">{l.vencimento}</td>
                  <td className="tabular-nums whitespace-nowrap">{l.valor}</td>
                  <td>
                    {parte === "sem-destinatario" ? (
                      <span className="text-fs-2 text-fg-muted">Nenhum contato “Recebe guias” com e-mail</span>
                    ) : parte === "enviar" ? (
                      <ParaQuem linha={l} />
                    ) : (
                      l.envio && <OEnvio envio={l.envio} />
                    )}
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-2">
                      {parte === "sem-destinatario" && (
                        <Button href={`/contatos?empresa=${l.companyId}`} variant="secondary" size="xs">
                          <Users size={12} aria-hidden /> Contatos da empresa
                        </Button>
                      )}
                      {podeEnviar && parte === "enviar" && (
                        <>
                          <Button size="xs" variant="secondary" onClick={() => setAEnviar([paraEnviar(l)])}>
                            <Send size={12} aria-hidden /> Enviar
                          </Button>
                          {l.saiEm && (
                            <MenuDeMaisAcoes sempreMenu rotulo={`Mais ações de ${l.descricao}`}>
                              <ItemDoMenu danger icone={<Ban size={14} />} onClick={() => cancelar(l)}>
                                Cancelar envio
                              </ItemDoMenu>
                            </MenuDeMaisAcoes>
                          )}
                        </>
                      )}
                      {podeEnviar && l.envio && (parte === "conferir" || parte === "enviadas") && (
                        <AcoesDoEnvio linha={l} parte={parte} aoEnviar={(opcoes) => setAEnviar([paraEnviar(l, opcoes)])} aoConfirmar={() => jaChegou(l)} />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      </CascoDaTabela>
      {aEnviar && (
        <EnviarGuias
          guias={aEnviar}
          onClose={() => {
            setAEnviar(null);
            setSelecionadas(new Set());
          }}
        />
      )}
      {dialog}
    </>
  );
}

/** Os contatos de hoje que não receberam no último envio. */
function quemFalta(l: LinhaDaFila) {
  const receberam = new Set((l.envio?.destinatarios ?? []).filter((d) => d.situacao === "ENVIADO").map((d) => d.email.toLowerCase()));
  return l.para.filter((d) => !receberam.has(d.email.toLowerCase()));
}

function ParaQuem({ linha: l }: { linha: LinhaDaFila }) {
  return (
    <div className="space-y-0.5">
      {l.para.map((d) => (
        <TextoDaCelula key={d.email} title={`${d.nome} <${d.email}>`}>
          {d.nome} · {d.email}
        </TextoDaCelula>
      ))}
      {l.saiEm && <span className="block text-micro text-fg-muted">sai sozinha a partir de {l.saiEm}</span>}
      {l.envio?.situacao === "CANCELADO" && <span className="block text-micro text-fg-muted">automático cancelado {l.envio.quando}</span>}
      {l.envio?.situacao === "ENVIANDO" && <Selo tom="marca">Enviando</Selo>}
    </div>
  );
}

function OEnvio({ envio: e }: { envio: NonNullable<LinhaDaFila["envio"]> }) {
  return (
    <div className="space-y-0.5">
      <Selo tom={DO_ENVIO[e.situacao].tom}>{DO_ENVIO[e.situacao].rotulo}</Selo>
      <span className="block text-micro text-fg-muted">{e.quando}</span>
      {e.destinatarios.map((d) => (
        <TextoDaCelula key={d.email} title={`${d.nome} <${d.email}>${d.motivo ? `: ${d.motivo}` : ""}`}>
          {d.email} · {DO_CONTATO[d.situacao]}
        </TextoDaCelula>
      ))}
      {e.motivo && e.situacao !== "ENVIADO" && (
        <TextoDaCelula linhas={2} className="text-fs-2 text-fg-secondary">
          {e.motivo}
        </TextoDaCelula>
      )}
    </div>
  );
}

function AcoesDoEnvio({
  linha: l,
  parte,
  aoEnviar,
  aoConfirmar,
}: {
  linha: LinhaDaFila;
  parte: ParteDaFila;
  aoEnviar: (opcoes: GuiaParaEnviar["opcoes"]) => void;
  aoConfirmar: () => void;
}) {
  const envio = l.envio!;
  if (envio.situacao === "ENVIANDO") return null;
  // Sem contato hoje, reenviar não tem para onde ir.
  if (l.para.length === 0) {
    return (
      <Button href={`/contatos?empresa=${l.companyId}`} variant="secondary" size="xs">
        <Users size={12} aria-hidden /> Contatos da empresa
      </Button>
    );
  }
  const faltam = quemFalta(l);
  const aQuemFalta = faltam.length > 0 && faltam.length < l.para.length;
  const todos = { reenvioDe: envio.id };
  if (parte === "conferir" && envio.situacao === "FALHOU") {
    return (
      <Button size="xs" variant="secondary" onClick={() => aoEnviar(todos)}>
        <RotateCcw size={12} aria-hidden /> Enviar de novo
      </Button>
    );
  }
  return (
    <>
      {envio.situacao === "CONFERIR" && (
        <Button size="xs" variant="secondary" onClick={aoConfirmar}>
          <Check size={12} aria-hidden /> Já chegou
        </Button>
      )}
      <MenuDeMaisAcoes sempreMenu rotulo={`Mais ações de ${l.descricao}`}>
        {aQuemFalta && (
          <ItemDoMenu icone={<Send size={14} />} onClick={() => aoEnviar({ ...todos, soQuemFalta: true })}>
            Enviar a quem falta
          </ItemDoMenu>
        )}
        <ItemDoMenu icone={<RotateCcw size={14} />} onClick={() => aoEnviar(todos)}>
          {aQuemFalta ? "Enviar de novo a todos" : "Enviar de novo"}
        </ItemDoMenu>
      </MenuDeMaisAcoes>
    </>
  );
}
