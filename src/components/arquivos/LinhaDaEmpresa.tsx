import Link from "next/link";
import { Building2, CircleAlert } from "lucide-react";
import { Selo } from "@/components/ui/Selo";
import { formatCnpj } from "@/lib/format";
import { rotuloDeArquivos, type EmpresaNaTela } from "@/lib/drive/tela";

/**
 * A linha de uma empresa nos Arquivos: nome, CNPJ e, à direita, quantos
 * arquivos ela tem ao todo e, em âmbar, quantos envios novos do cliente ninguém
 * da equipe abriu ainda. O clique abre as
 * pastas da empresa (direto em "Enviados pelo cliente" quando há novidade).
 *
 * Saiu da tela inicial em 16/11/2026 (melhoria-716) para a lista do início e
 * o grupo "Empresas" do resultado da busca terem o mesmo desenho. `noCasco` é
 * a linha dentro do cartão do resultado: no computador, o respiro lateral
 * acompanha o da barra e o da tabela.
 */
export function LinhaDaEmpresa({ empresa: e, noCasco = false }: { empresa: EmpresaNaTela; noCasco?: boolean }) {
  const arquivos = rotuloDeArquivos(e.documentos);
  const novos = `${e.novos} ${e.novos === 1 ? "envio novo" : "envios novos"}`;
  return (
    <li>
      <Link
        href={`/arquivos/empresa/${e.id}${e.novos > 0 ? "?pasta=enviados" : ""}`}
        className={`flex items-center gap-3 px-3 py-2.5 hover:bg-surface-hover transition-colors ${noCasco ? "md:px-4" : ""}`.trim()}
      >
        <Building2 size={16} className="text-fg-muted shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 text-fs-3 font-medium text-fg truncate">{e.nome}</span>
        {e.cnpj && <span className="text-micro text-fg-muted tabular-nums shrink-0 hidden sm:inline">{formatCnpj(e.cnpj)}</span>}
        {/* O total da empresa (Arquivos + Do Connect) por escrito, e o que o
            cliente mandou e ninguém abriu ao lado dele (17/12/2026, MEL-1403):
            o número sozinho não dizia o que contava, e o de novos tomava o
            lugar do total. */}
        {e.novos > 0 && (
          <Selo tom="atencao" icone={<CircleAlert />} className="shrink-0 tabular-nums" dica="O cliente mandou e ninguém da equipe abriu ainda.">
            {novos}
          </Selo>
        )}
        <Selo tom="neutro" className="shrink-0 tabular-nums" dica="O total da empresa, em todas as pastas que você vê.">
          {arquivos}
        </Selo>
      </Link>
    </li>
  );
}
