import { Info } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { EmptyState } from "@/components/ui/EmptyState";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { porcentagemBR, valorDaDemonstracao, type Demonstracao, type LinhaDaDemonstracao } from "@/lib/contabil/dominio/demonstracoes";
import { competenciaBR } from "@/lib/contabil/dominio/regras";

// As demonstrações do balancete da Domínio na tela (18/12/2026, FUN-1467): o Balanço, a DRE e a
// DFC/DLPA, cada uma numa aba de /balancete-razao. Só desenho: as somas vêm prontas de
// `src/lib/contabil/dominio/demonstracoes.ts`, as mesmas do PDF.

const celula = `${COLUNA_PELO_CONTEUDO} text-right tabular-nums`;

/** O valor: negativo entre parênteses, como na demonstração publicada. */
const Valor = ({ centavos }: { centavos: number }) => <span className={centavos < 0 ? "text-danger" : undefined}>{valorDaDemonstracao(centavos)}</span>;

/** Uma demonstração em tabela: descrição, valor e, quando pedidas, a vertical e a horizontal. */
export function TabelaDaDemonstracao({
  linhas,
  rotuloDaPrimeira,
  comAv = true,
  comparadoCom = null,
}: {
  linhas: readonly LinhaDaDemonstracao[];
  rotuloDaPrimeira: string;
  comAv?: boolean;
  comparadoCom?: string | null;
}) {
  const comAh = !!comparadoCom;
  return (
    <TabelaPadrao>
      <table className="w-full">
        <thead>
          <tr>
            <th>{rotuloDaPrimeira}</th>
            <th className={celula}>Valor (R$)</th>
            {comAv && <th className={celula}>AV</th>}
            {comAh && <th className={celula}>{competenciaBR(comparadoCom)} (R$)</th>}
            {comAh && <th className={celula}>AH</th>}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => {
            const forte = l.nivel === 0 ? "font-semibold text-fg" : "";
            return (
              <tr key={l.chave}>
                <td className={`${l.nivel === 1 ? "pl-8" : ""} ${forte}`.trim()}>{l.rotulo}</td>
                <td className={`${celula} ${forte}`.trim()}>
                  <Valor centavos={l.valor} />
                </td>
                {comAv && <td className={`${celula} text-fg-secondary`}>{porcentagemBR(l.av)}</td>}
                {comAh && <td className={celula}>{l.anterior == null ? <span className="text-fg-muted">—</span> : <Valor centavos={l.anterior} />}</td>}
                {comAh && <td className={`${celula} text-fg-secondary`}>{porcentagemBR(l.ah)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TabelaPadrao>
  );
}

/** Os avisos de uma demonstração, um por linha. */
export function AvisosDaDemonstracao({ avisos }: { avisos: readonly string[] }) {
  if (!avisos.length) return null;
  return (
    <Aviso tom="atencao">
      {avisos.length === 1 ? (
        avisos[0]
      ) : (
        <ul className="list-disc space-y-0.5 pl-5">
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
    </Aviso>
  );
}

/** A DFC ou a DLPA, ou o motivo de não sair. */
export function SecaoDaDemonstracao({ titulo, descricao, d }: { titulo: string; descricao: string; d: Demonstracao }) {
  return (
    <SecaoDaTela titulo={titulo} descricao={descricao}>
      {"motivo" in d ? (
        <EmptyState icon={<Info />} title="Não deu para montar" description={d.motivo} />
      ) : (
        <div className="flex flex-col gap-3">
          <AvisosDaDemonstracao avisos={d.avisos} />
          <TabelaDaDemonstracao linhas={d.linhas} rotuloDaPrimeira="Descrição" comAv={false} />
        </div>
      )}
    </SecaoDaTela>
  );
}
