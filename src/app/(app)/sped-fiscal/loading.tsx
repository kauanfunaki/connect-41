import { PageContainer } from "@/components/shared/PageContainer";
import { EsqueletoFiscal } from "@/components/fiscal/EsqueletoFiscal";

// Ao entrar no Fiscal: a moldura vem daqui, porque o layout de /sped-fiscal não
// põe a sua (05/12/2026: sem ela o esqueleto ocupava a área inteira).
export default function LoadingFiscal() {
  return <PageContainer><EsqueletoFiscal /></PageContainer>;
}
