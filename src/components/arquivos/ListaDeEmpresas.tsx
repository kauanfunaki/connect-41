import Link from "next/link";
import { Building2, CircleAlert, Folder } from "lucide-react";
import { CabecalhoQueOrdena } from "@/components/shared/CabecalhoQueOrdena";
import { Cartao, CartoesNoCelular, COLUNA_PELO_CONTEUDO, InfoDoCartao, TabelaNoDesktop } from "@/components/shared/ListaResponsiva";
import { Selo } from "@/components/ui/Selo";
import { formatarNumero, formatCnpj, formatInstantDateTime } from "@/lib/format";
import type { Ordem } from "@/lib/drive/ordem";
import { rotuloDeArquivos, type EmpresaNaTela } from "@/lib/drive/tela";

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };
const ESQUERDA = "c41-a-esquerda";
const CURTA = `${COLUNA_PELO_CONTEUDO} ${ESQUERDA} text-fg-secondary`;

/** Abre as pastas da empresa — direto em "Enviados pelo cliente" quando há novidade. */
const hrefDaEmpresa = (e: EmpresaNaTela) => `/arquivos/empresa/${e.id}${e.novos > 0 ? "?pasta=enviados" : ""}`;

function SeloDosNovos({ novos }: { novos: number }) {
  if (novos === 0) return null;
  return (
    <Selo tom="atencao" icone={<CircleAlert />} className="shrink-0 tabular-nums" dica="O cliente mandou e ninguém da equipe abriu ainda.">
      {novos} {novos === 1 ? "envio novo" : "envios novos"}
    </Selo>
  );
}

/**
 * As empresas em colunas, como as pastas no Explorador do Windows (17/12/2026,
 * MEL-1418): nome, CNPJ, último arquivo e quantos arquivos. A quantidade era uma
 * etiqueta cinza à direita, apagada no tema escuro. Serve o início e o grupo
 * "Empresas" da busca (sem ordenar: ali a ordem é a do resultado).
 */
export function ListaDeEmpresas({
  empresas,
  ordem,
  hrefDaOrdem,
  doEscritorio,
}: {
  empresas: EmpresaNaTela[];
  ordem?: Ordem | null;
  /** Para onde leva o clique em cada coluna; sem isto, a lista não ordena. */
  hrefDaOrdem?: Record<string, string>;
  /** A linha "Pastas do escritório", em cima das empresas, na primeira página. */
  doEscritorio?: { pastas: number } | null;
}) {
  const coluna = (chave: string, rotulo: string, className: string) =>
    hrefDaOrdem ? (
      <CabecalhoQueOrdena rotulo={rotulo} href={hrefDaOrdem[chave]} sentido={ordem?.por === chave ? ordem.sentido : null} className={className} />
    ) : (
      <th className={className}>{rotulo}</th>
    );
  const dasPastas = doEscritorio && (doEscritorio.pastas === 1 ? "1 pasta" : `${formatarNumero(doEscritorio.pastas, 0)} pastas`);
  return (
    <>
      <TabelaNoDesktop padrao>
        <table className="w-full">
          <thead>
            <tr>
              {coluna("nome", "Nome", ESQUERDA)}
              <th className={`${COLUNA_PELO_CONTEUDO} ${ESQUERDA}`}>CNPJ</th>
              {coluna("data", "Último arquivo", `${COLUNA_PELO_CONTEUDO} ${ESQUERDA}`)}
              {coluna("arquivos", "Arquivos", `${COLUNA_PELO_CONTEUDO} ${ESQUERDA}`)}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {doEscritorio && (
              <tr className="relative">
                <td className={ESQUERDA}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Folder size={18} className="shrink-0 text-brand" aria-hidden />
                    <Link href="/arquivos/internas" className="font-medium text-fg hover:text-brand after:absolute after:inset-0 after:content-['']">
                      Pastas do escritório
                    </Link>
                  </div>
                </td>
                <td className={CURTA}>—</td>
                <td className={CURTA}>—</td>
                <td className={CURTA}>{dasPastas}</td>
              </tr>
            )}
            {empresas.map((e) => (
              <tr key={e.id} className="relative">
                <td className={ESQUERDA}>
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Building2 size={18} className="shrink-0 text-fg-secondary" aria-hidden />
                    <Link href={hrefDaEmpresa(e)} className="min-w-0 font-medium text-fg hover:text-brand after:absolute after:inset-0 after:content-['']">
                      {e.nome}
                    </Link>
                    <SeloDosNovos novos={e.novos} />
                  </div>
                </td>
                <td className={CURTA}>{e.cnpj ? formatCnpj(e.cnpj) : "—"}</td>
                <td className={CURTA}>{e.ultimoEm ? formatInstantDateTime(new Date(e.ultimoEm), QUANDO) : "—"}</td>
                <td className={CURTA}>{formatarNumero(e.documentos, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>

      <CartoesNoCelular>
        {doEscritorio && (
          <Cartao className="relative">
            <Link href="/arquivos/internas" className="flex items-center gap-2 font-medium text-fg after:absolute after:inset-0 after:content-['']">
              <Folder size={16} className="shrink-0 text-brand" aria-hidden /> Pastas do escritório
            </Link>
            <InfoDoCartao>{dasPastas}</InfoDoCartao>
          </Cartao>
        )}
        {empresas.map((e) => (
          <Cartao key={e.id} className="relative">
            <div className="flex items-start justify-between gap-2">
              <Link href={hrefDaEmpresa(e)} className="min-w-0 font-medium text-fg after:absolute after:inset-0 after:content-['']">
                {e.nome}
              </Link>
              <SeloDosNovos novos={e.novos} />
            </div>
            <InfoDoCartao className="tabular-nums">
              {rotuloDeArquivos(e.documentos)}
              {e.ultimoEm && ` · último em ${formatInstantDateTime(new Date(e.ultimoEm), QUANDO)}`}
            </InfoDoCartao>
          </Cartao>
        ))}
      </CartoesNoCelular>
    </>
  );
}
