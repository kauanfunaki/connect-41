"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { EmpresaNaCelula } from "@/components/shared/EmpresaNaCelula";
import { COLUNA_PELO_CONTEUDO, CabecalhoDeAcoes, Cartao, CartoesNoCelular, InfoDoCartao, PeDoCartao, TabelaNoDesktop, TextoDaCelula, TopoDoCartao } from "@/components/shared/ListaResponsiva";
import { formatInstantDateTime } from "@/lib/format";
import { rotuloDoTipo, type RegraNaLista } from "@/lib/drive/regrasDaPasta/listaDasRegras";
import { RegrasDaPasta } from "./RegrasDaPasta";

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

const ultima = (r: RegraNaLista) => (r.ultimaEm ? formatInstantDateTime(new Date(r.ultimaEm), QUANDO) : null);

function Situacao({ regra }: { regra: RegraNaLista }) {
  return <Selo tom={regra.ativa ? "sucesso" : "neutro"}>{regra.ativa ? "Ligada" : "Desligada"}</Selo>;
}

/** Quantos arquivos pararam: é o que traz a pessoa a esta tela. */
function ParaRevisar({ regra }: { regra: RegraNaLista }) {
  if (regra.paraRevisar === 0) return <span className="text-fg-muted">—</span>;
  return <Selo tom="perigo">{regra.paraRevisar === 1 ? "1 arquivo" : `${regra.paraRevisar} arquivos`}</Selo>;
}

const Dona = ({ regra }: { regra: RegraNaLista }) =>
  regra.empresa ? (
    <EmpresaNaCelula nome={regra.empresa.nome} logoUrl={regra.empresa.logoUrl} href={`/arquivos/empresa/${regra.empresa.id}`} className="max-w-64" />
  ) : (
    <span className="text-fg-secondary">Pastas do escritório</span>
  );

/** As regras das pastas, uma por linha (17/12/2026, FUN-1420). "Abrir regra" é a janela do "⋯" da pasta. */
export function TabelaDeRegras({ regras }: { regras: RegraNaLista[] }) {
  const [aberta, setAberta] = useState<string | null>(null);
  const abrir = (r: RegraNaLista) => (
    <Button type="button" variant="secondary" size="xs" onClick={() => setAberta(r.pastaId)} aria-label={`${r.podeConfigurar ? "Abrir" : "Ver"} a regra de ${r.caminho}`}>
      {r.podeConfigurar ? "Abrir regra" : "Ver regra"}
    </Button>
  );
  return (
    <>
      <CartoesNoCelular className="p-2">
        {regras.map((r) => (
          <Cartao key={r.id}>
            <TopoDoCartao nome={r.caminho} />
            <InfoDoCartao>{r.empresa?.nome ?? "Pastas do escritório"}</InfoDoCartao>
            <InfoDoCartao>{rotuloDoTipo(r.tipo)}</InfoDoCartao>
            <InfoDoCartao>{ultima(r) ? `Último arquivo em ${ultima(r)}` : "Nenhum arquivo ainda"}</InfoDoCartao>
            <PeDoCartao>
              <Situacao regra={r} />
              {r.paraRevisar > 0 && <Selo tom="perigo">{r.paraRevisar} para revisar</Selo>}
              <span className="ml-auto">{abrir(r)}</span>
            </PeDoCartao>
          </Cartao>
        ))}
      </CartoesNoCelular>
      <TabelaNoDesktop padrao>
        <table className="w-full min-w-180">
          <thead>
            <tr>
              <th>Empresa</th>
              <th>Pasta</th>
              <th>O que faz</th>
              <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
              <th className={COLUNA_PELO_CONTEUDO}>Último arquivo</th>
              <th className={COLUNA_PELO_CONTEUDO}>Para revisar</th>
              <CabecalhoDeAcoes />
            </tr>
          </thead>
          <tbody>
            {regras.map((r) => (
              <tr key={r.id}>
                <td>
                  <Dona regra={r} />
                </td>
                <td>
                  <TextoDaCelula linhas={2} title={r.caminho}>
                    <Link href={`/arquivos/pasta/${r.pastaId}`} className="font-medium text-fg hover:underline">
                      {r.caminho}
                    </Link>
                  </TextoDaCelula>
                </td>
                <td>
                  <TextoDaCelula linhas={2}>{rotuloDoTipo(r.tipo)}</TextoDaCelula>
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <Situacao regra={r} />
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>{ultima(r) ?? <span className="text-fg-muted">Nenhum ainda</span>}</td>
                <td className={COLUNA_PELO_CONTEUDO}>
                  <ParaRevisar regra={r} />
                </td>
                <td className={COLUNA_PELO_CONTEUDO}>{abrir(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>
      {aberta && <RegrasDaPasta key={aberta} pastaId={aberta} onClose={() => setAberta(null)} />}
    </>
  );
}
