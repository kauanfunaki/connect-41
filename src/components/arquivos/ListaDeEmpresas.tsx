import Link from "next/link";
import { Building2, CircleAlert, Folder } from "lucide-react";
import { BotaoDeOrdenar, CabecalhoQueOrdena } from "@/components/shared/CabecalhoQueOrdena";
import { Cartao, CartoesNoCelular, COLUNA_PELO_CONTEUDO, InfoDoCartao, TabelaNoDesktop } from "@/components/shared/ListaResponsiva";
import { Selo } from "@/components/ui/Selo";
import { formatarNumero, formatCnpj, formatInstantDateTime } from "@/lib/format";
import type { Ordem } from "@/lib/drive/ordem";
import { dataRelativa, rotuloDeArquivos, type EmpresaNaTela } from "@/lib/drive/tela";

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };
const ESQUERDA = "c41-a-esquerda";
const CURTA = `${COLUNA_PELO_CONTEUDO} ${ESQUERDA} text-fg-secondary`;
const NUMERO = `${COLUNA_PELO_CONTEUDO} c41-a-direita`;

/** Abre as pastas da empresa — direto em "Enviados pelo cliente" quando há novidade. */
const hrefDaEmpresa = (e: EmpresaNaTela) => `/arquivos/empresa/${e.id}${e.novos > 0 ? "?pasta=enviados" : ""}`;

const COLUNAS = [
  { chave: "nome", rotulo: "Nome" },
  { chave: "cnpj", rotulo: "CNPJ" },
  { chave: "data", rotulo: "Último arquivo" },
  { chave: "arquivos", rotulo: "Arquivos" },
] as const;

function SeloDosNovos({ novos }: { novos: number }) {
  if (novos === 0) return null;
  return (
    <Selo tom="atencao" icone={<CircleAlert />} className="shrink-0 tabular-nums" dica="O cliente mandou e ninguém da equipe abriu ainda.">
      {novos} {novos === 1 ? "envio novo" : "envios novos"}
    </Selo>
  );
}

/** "1.284 arquivos": o número forte, a palavra miúda (A1). Toda linha conta a mesma coisa. */
function Quantidade({ n }: { n: number }) {
  return (
    <span className="whitespace-nowrap tabular-nums">
      <span className="font-semibold text-fg">{formatarNumero(n, 0)}</span> <span className="text-helper text-fg-muted">{n === 1 ? "arquivo" : "arquivos"}</span>
    </span>
  );
}

/** "Hoje, 09:42" em tom forte; o resto, secundário. A data inteira na dica. */
function Quando({ iso, hoje }: { iso: string | null; hoje: string }) {
  if (!iso) return <span className="text-fg-muted">—</span>;
  const { texto, deHoje } = dataRelativa(iso, hoje);
  return (
    <span className={deHoje ? "text-fg" : undefined} data-dica={formatInstantDateTime(new Date(iso), QUANDO)}>
      {texto}
    </span>
  );
}

/**
 * As empresas em colunas, como as pastas no Explorador do Windows (17/12/2026,
 * MEL-1418): nome, CNPJ, último arquivo e quantos arquivos.
 *
 * Desde 18/12/2026 (MEL-1476):
 * - A1: a quantidade é sempre "N arquivos", com o número em destaque, à
 *   direita, inclusive na linha "Pastas do escritório" (que dizia "12 pastas");
 *   a data é relativa ("Hoje, 09:42", "Ontem").
 * - C1: todas as colunas ordenam, o CNPJ também; a seta fica à vista na coluna
 *   da ordem; no celular, o botão "Ordenar".
 */
export function ListaDeEmpresas({
  empresas,
  ordem,
  hrefDaOrdem,
  hrefDeSempre,
  doEscritorio,
  hoje,
}: {
  empresas: EmpresaNaTela[];
  ordem?: Ordem | null;
  /** Para onde leva o clique em cada coluna; sem isto, a lista não ordena. */
  hrefDaOrdem?: Record<string, string>;
  /** Volta à ordem de sempre (novidade do cliente primeiro, depois o nome). */
  hrefDeSempre?: string;
  /** A linha "Pastas do escritório", em cima das empresas, na primeira página. */
  doEscritorio?: { arquivos: number; ultimoEm: string | null } | null;
  /** O dia em Brasília ("AAAA-MM-DD"), para a data relativa. */
  hoje: string;
}) {
  const sentidoDa = (chave: string) => (ordem?.por === chave ? ordem.sentido : null);
  const coluna = (chave: string, rotulo: string, className: string) =>
    hrefDaOrdem ? (
      <CabecalhoQueOrdena key={chave} rotulo={rotulo} href={hrefDaOrdem[chave]} sentido={sentidoDa(chave)} className={className} />
    ) : (
      <th key={chave} className={className}>
        {rotulo}
      </th>
    );
  return (
    <>
      <TabelaNoDesktop padrao>
        <table className="w-full">
          <thead>
            <tr>
              {coluna("nome", "Nome", ESQUERDA)}
              {coluna("cnpj", "CNPJ", `${COLUNA_PELO_CONTEUDO} ${ESQUERDA}`)}
              {coluna("data", "Último arquivo", `${COLUNA_PELO_CONTEUDO} ${ESQUERDA}`)}
              {coluna("arquivos", "Arquivos", NUMERO)}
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
                <td className={CURTA}>
                  <span className="relative z-10">
                    <Quando iso={doEscritorio.ultimoEm} hoje={hoje} />
                  </span>
                </td>
                <td className={NUMERO}>
                  <Quantidade n={doEscritorio.arquivos} />
                </td>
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
                <td className={`${CURTA} tabular-nums`}>{e.cnpj ? formatCnpj(e.cnpj) : "—"}</td>
                <td className={CURTA}>
                  <span className="relative z-10">
                    <Quando iso={e.ultimoEm} hoje={hoje} />
                  </span>
                </td>
                <td className={NUMERO}>
                  <Quantidade n={e.documentos} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaNoDesktop>

      {hrefDaOrdem && (
        <div className="mb-2 flex justify-end md:hidden">
          <BotaoDeOrdenar
            opcoes={COLUNAS.map((c) => ({ chave: c.chave, rotulo: c.rotulo, sentido: sentidoDa(c.chave), href: hrefDaOrdem[c.chave] }))}
            deSempre={hrefDeSempre ? { href: hrefDeSempre } : undefined}
          />
        </div>
      )}
      <CartoesNoCelular>
        {doEscritorio && (
          <Cartao className="relative">
            <Link href="/arquivos/internas" className="flex items-center gap-2 font-medium text-fg after:absolute after:inset-0 after:content-['']">
              <Folder size={16} className="shrink-0 text-brand" aria-hidden /> Pastas do escritório
            </Link>
            <InfoDoCartao className="tabular-nums">
              {rotuloDeArquivos(doEscritorio.arquivos)}
              {doEscritorio.ultimoEm && ` · último ${dataRelativa(doEscritorio.ultimoEm, hoje).texto.toLowerCase()}`}
            </InfoDoCartao>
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
              {e.ultimoEm && ` · último ${dataRelativa(e.ultimoEm, hoje).texto.toLowerCase()}`}
            </InfoDoCartao>
          </Cartao>
        ))}
      </CartoesNoCelular>
    </>
  );
}
