"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, CalendarX2, FileText, Flag, UserRound } from "lucide-react";
import { useSelecaoDasLinhas } from "@/components/shared/useSelecaoDasLinhas";
import { BulkActionBar } from "@/components/shared/BulkActionBar";
import { Cartao, CartoesNoCelular, InfoDoCartao, TabelaNoDesktop, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import { JanelaDeAtestadoOuFalta, type ColaboradorDaEscolha } from "@/components/dp2/JanelaDeAtestadoOuFalta";
import type { AcaoDoDp2 } from "@/components/dp2/Formulario";

export type LinhaDoColaborador = {
  id: string;
  nome: string;
  cargo: string | null;
  categoria: string;
  admissao: string | null;
  /** "R$ 2.150,00", "R$ 18,50/h", "Restrito" ou null (sem contrato). */
  salario: string | null;
  situacao: { texto: string; tom: TomDoSelo | null };
  temContrato: boolean;
  /** Ativo, com contrato e sem desligamento: entra no lote, no atestado e na transferência. */
  ativo: boolean;
  professor: boolean;
  comNivel: boolean;
  hrefDoContrato: string;
  hrefDaFicha: string;
  hrefDaOcorrencia: string;
  hrefDosDocumentos: string;
};

/** Uma ação da barra do lote: abre a janela com a data e o S-2206 (I2). */
export type AcaoEmLote = {
  chave: string;
  rotulo: string;
  titulo: string;
  apoio?: string;
  acao: AcaoDoDp2;
  rotuloDoBotao: string;
  campos: React.ReactNode;
  confirmar?: { titulo: string; texto: string; rotulo: string };
  /** Só os marcados que servem: o professor na hora-aula, quem tem nível no "Aplicar nível". */
  so?: "professor" | "nivel";
};

/**
 * A lista de colaboradores da empresa (09/12/2026, MEL-1280, escolhas C2, C3 e
 * I2 da página de opções do DP), dentro do casco da tela: Nome (o cargo
 * embaixo) · Categoria · Admissão · Salário · Situação · ⋯.
 *
 * - A linha abre o contrato (C3): o link é o nome, com o `::after` cobrindo a
 *   linha; a caixa de marcar e o "⋯" ficam por cima (DESIGN-SYSTEM-TABELAS).
 * - O "⋯" leva Abrir a ficha, Lançar atestado (a janela da aba, com a pessoa
 *   escolhida), Registrar ocorrência, Transferir para outra empresa (I4) e
 *   Documentos (o formulário da aba, com a pessoa escolhida).
 * - Marcar as linhas abre a barra do lote (I2), com uma janela por mudança.
 */
export function ListaDeColaboradores({
  linhas,
  podeAgir,
  acoesEmLote,
  atestado,
  transferencia,
}: {
  linhas: LinhaDoColaborador[];
  podeAgir: boolean;
  acoesEmLote: AcaoEmLote[];
  atestado: { acao: AcaoDoDp2; companyId: string; pessoas: ColaboradorDaEscolha[]; tetoDoArquivoMb: number; bloqueado: string | null } | null;
  transferencia: { acao: AcaoDoDp2; campos: React.ReactNode } | null;
}) {
  const selecionaveis = linhas.filter((l) => podeAgir && l.temContrato);
  const [selecionadas, setSelecionadas] = useSelecaoDasLinhas(selecionaveis.map((l) => l.id));
  const [emLote, setEmLote] = useState<AcaoEmLote | null>(null);
  const [atestadoDe, setAtestadoDe] = useState<string | null>(null);
  const [transferirDe, setTransferirDe] = useState<LinhaDoColaborador | null>(null);
  const comSelecao = podeAgir && selecionaveis.length > 0;
  const todas = comSelecao && selecionadas.size === selecionaveis.length;

  const alternar = (id: string) =>
    setSelecionadas((antes) => {
      const depois = new Set(antes);
      if (depois.has(id)) depois.delete(id);
      else depois.add(id);
      return depois;
    });
  const marcadasPara = (a: AcaoEmLote) =>
    linhas.filter((l) => selecionadas.has(l.id) && (a.so === "professor" ? l.professor : a.so === "nivel" ? l.comNivel : true)).map((l) => l.id);

  const menu = (l: LinhaDoColaborador) => (
    <MenuDeMaisAcoes align="right" width={240} sempreMenu rotulo={`Mais ações de ${l.nome}`}>
      {({ close }) => (
        <>
          <ItemDoMenu href={l.hrefDaFicha} icone={<UserRound />} onClick={close}>
            Abrir a ficha
          </ItemDoMenu>
          {atestado && l.ativo && (
            <ItemDoMenu
              icone={<CalendarX2 />}
              onClick={() => {
                close();
                setAtestadoDe(l.id);
              }}
            >
              Lançar atestado
            </ItemDoMenu>
          )}
          {l.temContrato && (
            <ItemDoMenu href={l.hrefDaOcorrencia} icone={<Flag />} onClick={close}>
              Registrar ocorrência
            </ItemDoMenu>
          )}
          {transferencia && l.ativo && (
            <ItemDoMenu
              icone={<ArrowRightLeft />}
              onClick={() => {
                close();
                setTransferirDe(l);
              }}
            >
              Transferir para outra empresa
            </ItemDoMenu>
          )}
          {l.temContrato && (
            <ItemDoMenu href={l.hrefDosDocumentos} icone={<FileText />} onClick={close}>
              Documentos…
            </ItemDoMenu>
          )}
        </>
      )}
    </MenuDeMaisAcoes>
  );

  const nome = (l: LinhaDoColaborador) => (
    <Link href={l.hrefDoContrato} scroll={false} aria-label={`Abrir o contrato de ${l.nome}`} className="font-medium text-fg hover:text-brand transition-colors after:absolute after:inset-0 after:content-['']">
      {l.nome}
    </Link>
  );
  const situacao = (l: LinhaDoColaborador) => (l.situacao.tom ? <Selo tom={l.situacao.tom}>{l.situacao.texto}</Selo> : <span className="text-fg-secondary">{l.situacao.texto}</span>);

  return (
    <>
      <CartoesNoCelular>
        {linhas.map((l) => (
          <Cartao key={l.id} className={`relative ${selecionadas.has(l.id) ? "bg-selected-bg" : ""}`}>
            <div className="flex items-start gap-2.5">
              {comSelecao && l.temContrato && (
                <Checkbox checked={selecionadas.has(l.id)} onChange={() => alternar(l.id)} aria-label={`Marcar ${l.nome}`} className="relative z-10 mt-1" />
              )}
              <div className="min-w-0 flex-1">
                {nome(l)}
                <InfoDoCartao>{[l.cargo, l.categoria, l.admissao ? `Admissão ${l.admissao}` : null, l.salario].filter(Boolean).join(" · ")}</InfoDoCartao>
                <div className="mt-1.5">{situacao(l)}</div>
              </div>
              <span className="relative z-10">{menu(l)}</span>
            </div>
          </Cartao>
        ))}
      </CartoesNoCelular>
      <TabelaNoDesktop padrao>
        <table className="w-full min-w-180">
          <thead>
            <tr>
              {comSelecao && (
                <th className="w-10">
                  <Checkbox checked={todas} onChange={() => setSelecionadas(todas ? new Set() : new Set(selecionaveis.map((l) => l.id)))} aria-label="Marcar todos" />
                </th>
              )}
              <th>Nome</th>
              <th className={COLUNA_PELO_CONTEUDO}>Categoria</th>
              <th className={COLUNA_PELO_CONTEUDO}>Admissão</th>
              <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Salário</th>
              <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className={`relative ${selecionadas.has(l.id) ? "bg-selected-bg" : ""}`}>
                {comSelecao && (
                  <td className="w-10">
                    {l.temContrato && <Checkbox checked={selecionadas.has(l.id)} onChange={() => alternar(l.id)} aria-label={`Marcar ${l.nome}`} className="relative z-10" />}
                  </td>
                )}
                <td>
                  {nome(l)}
                  {l.cargo && <span className="block text-helper text-fg-muted">{l.cargo}</span>}
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>{l.categoria}</td>
                <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.admissao ?? <span className="text-fg-muted">—</span>}</td>
                <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>
                  {l.salario === null ? <span className="text-fg-muted">—</span> : l.salario === "Restrito" ? <span className="text-fg-muted">Restrito</span> : l.salario}
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>{situacao(l)}</td>
                <td className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                  <span className="relative z-10 inline-flex">{menu(l)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>

      {comSelecao && acoesEmLote.length > 0 && (
        <BulkActionBar count={selecionadas.size} onClear={() => setSelecionadas(new Set())}>
          {acoesEmLote.map((a) => (
            <Button key={a.chave} variant="secondary" size="sm" disabled={marcadasPara(a).length === 0} onClick={() => setEmLote(a)}>
              {a.rotulo}
            </Button>
          ))}
        </BulkActionBar>
      )}
      {emLote && (
        <JanelaDeAcaoDoDp2
          acao={emLote.acao}
          titulo={emLote.titulo}
          apoio={`${emLote.apoio ? `${emLote.apoio} ` : ""}Vale para ${marcadasPara(emLote).length} colaborador(es) marcado(s).`}
          rotulo={emLote.rotuloDoBotao}
          aberta
          aoFechar={() => setEmLote(null)}
          ocultos={{ personId: marcadasPara(emLote) }}
          confirmar={emLote.confirmar}
        >
          {emLote.campos}
        </JanelaDeAcaoDoDp2>
      )}
      {atestado && (
        <JanelaDeAtestadoOuFalta
          key={atestadoDe ?? "nenhum"}
          acao={atestado.acao}
          companyId={atestado.companyId}
          pessoas={atestado.pessoas}
          tetoDoArquivoMb={atestado.tetoDoArquivoMb}
          bloqueado={atestado.bloqueado}
          personIdInicial={atestadoDe ?? undefined}
          aberta={atestadoDe !== null}
          aoFechar={() => setAtestadoDe(null)}
        />
      )}
      {transferencia && transferirDe && (
        <JanelaDeAcaoDoDp2
          acao={transferencia.acao}
          titulo={`Transferir ${transferirDe.nome}`}
          apoio="O contrato passa para a matriz ou outra filial do grupo sem rescisão: admissão, férias, médias e histórico vão junto. A transferência entra nas Ocorrências, com os eventos do eSocial."
          rotulo="Transferir"
          aberta
          aoFechar={() => setTransferirDe(null)}
          ocultos={{ personId: transferirDe.id }}
          confirmar={{
            titulo: "Transferir o colaborador?",
            texto: "Ele sai desta empresa e passa para a escolhida, com o mesmo contrato. No mês da transferência, cada empresa calcula os dias dela. Os eventos do eSocial (S-2299 e S-2200) saem pela aba Ocorrências.",
            rotulo: "Transferir",
          }}
        >
          {transferencia.campos}
        </JanelaDeAcaoDoDp2>
      )}
    </>
  );
}
