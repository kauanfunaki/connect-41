import { Aviso } from 'connect-41';

// O aviso dentro da tela ou da janela: a cor diz o tom, o texto diz o que fazer.
export function Tons() {
  return (
    <div className="flex max-w-xl flex-col gap-3 p-4">
      <Aviso tom="info">Os valores vêm do Omie e são lidos de novo a cada hora.</Aviso>
      <Aviso tom="atencao">Faltam dois documentos para fechar o mês.</Aviso>
      <Aviso tom="perigo">Não deu para gravar. Tente de novo em alguns minutos.</Aviso>
      <Aviso tom="sucesso">Tudo certo: a guia foi enviada ao cliente.</Aviso>
      <Aviso tom="neutro">Esta empresa ainda não tem contrato cadastrado.</Aviso>
    </div>
  );
}
