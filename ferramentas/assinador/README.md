# Assinador do Connect

> **Medida temporária** (decisão de 13/11/2026). Sai quando a assinatura definitiva entrar (CertificadoConnect ou certificado no servidor).

Programa do Windows que deixa o Connect usar o certificado digital **ligado no CertDigital** do computador de quem está trabalhando. O navegador não alcança o repositório de certificados do Windows, e o eSocial só atende quem se identifica com o certificado. Por isso a assinatura e a conversa com o eSocial acontecem aqui, e a chave nunca sai do computador.

Hoje ele atende a busca de colaboradores do DP 2 por CPF e admissão (funcionalidade-671):

| Rota | O que faz |
|---|---|
| `GET /status` | Versão, ambientes do envio (`["1","2"]`) e certificados do repositório pessoal (CurrentUser\My) com chave acessível de verdade |
| `POST /esocial/consultar-trabalhador` | Consulta os identificadores dos eventos de um CPF num período de até 31 dias |
| `POST /esocial/baixar` | Baixa os XML dos eventos pelos Id (até 50 por pedido) |
| `POST /esocial/enviar-lote` e `/esocial/consultar-lote` | Envia o lote e lê o retorno, no ambiente pedido pelo Connect (funcionalidade-668, FUN-1353) |
| `POST /consignado/consultar` | Os contratos do consignado da competência na API da Dataprev (funcionalidade-1105) |
| `POST /encerrar` | Fecha o Assinador. Só aceita outro programa do computador (sem `Origin`), para a versão nova substituir a antiga |

## Envio do lote: produção ou produção restrita (FUN-1353)

- O pedido de `/esocial/enviar-lote` e `/esocial/consultar-lote` leva `ambiente`: `"1"` = produção, `"2"` = produção restrita. Sem o campo, vale `"2"` (o Connect antigo continua só na produção restrita).
- Todo evento do lote precisa trazer `<tpAmb>` igual ao ambiente pedido; senão o lote inteiro é recusado e nada vai ao eSocial.
- A resposta diz `ambiente: "producao"` ou `"producao-restrita"`.
- Endereços (Manual do Desenvolvedor do eSocial):
  - produção: `webservices.envio.esocial.gov.br/.../WsEnviarLoteEventos.svc` e `webservices.consulta.esocial.gov.br/.../WsConsultarLoteEventos.svc`;
  - produção restrita: `webservices.producaorestrita.esocial.gov.br/...` (envio e consulta no mesmo host).

## Consignado na Dataprev (manual "Dados de consignações para empregadores" v1.7)

- `GET dados-consignacoes-empregador?codigoInscricao=1&numeroInscricao={raiz do CNPJ}&competencia=AAAAMM`, com o certificado na conexão (mTLS, TLS 1.2 ou superior). Sem cadastro, subscrição ou token.
- Certificado: o e-CNPJ do empregador, ou e-CNPJ/e-CPF com procuração dele no e-CAC (códigos 00137, 00142 ou 88888).
- Pedido: `{ cnpj, competencia: "AAAA-MM", thumbprint, homologacao }`. Com `homologacao`, vai a `hapidf-mssl.dataprev.gov.br`, que devolve dados simulados quando não há registros.
- Resposta: `{ ok, certificado, ambiente, semContratos, json }`. O `json` vem como a Dataprev mandou, com os campos do arquivo do Emprega Brasil. O código LF (sem registros) vira `semContratos`; os outros códigos do 412 (CT, PR, SJ, SP, OZ) viram a mensagem de erro.
- Os dados de uma competência saem entre os dias 21 e 25. O serviço funciona das 00h às 23h59.

## Segurança

- Atende só em `127.0.0.1:47141`.
- Só aceita chamadas das origens do Connect: as padrão (app, dp e tech.useconnect.com.br e `http://localhost:3100`), mais as que o `appsettings.json` (`OrigensPermitidas`) acrescentar. Outros sites, e chamadas `POST` sem `Origin` (fora o `/encerrar`), recebem 403.
- Recusa `Host` diferente de `127.0.0.1`/`localhost` (contra DNS rebinding).
- Uma consulta por vez por empresa, como o eSocial exige.
- Não grava log com CPF nem com o conteúdo dos eventos.

## Regras do eSocial (Manual do Desenvolvedor v1.16, 7.7 e 7.8)

- 10 acessos por dia por empregador, somando consulta e download. Quem conta é o Connect, no servidor (`dp2_buscas_esocial`).
- Nenhuma consulta do dia 1 ao 7 de cada mês.
- Consulta de trabalhador só por CPF, com período de recepção de até 31 dias e fim até 1 hora antes de agora.
- Assinatura XMLDSig enveloped, RSA-SHA256, SHA-256, C14N, `Reference URI=""`, só o certificado final.
- Esquemas e WSDL do Pacote de Comunicação v1.6 (`v1_0_0`). Os testes validam o XML assinado contra os XSD oficiais (`Assinador.Tests/xsd`).

## Gerar o executável

Precisa do SDK do .NET 10.

```powershell
cd ferramentas/assinador
dotnet test Assinador.Tests/Assinador.Tests.csproj
dotnet publish Assinador/Assinador.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o publicar
```

Sai `publicar/AssinadorDoConnect.exe` mais o `appsettings.json`. O executável já leva o .NET, então a máquina do DP não precisa instalá-lo, e funciona sem o `appsettings.json` (porta 47141 e as origens do Connect são o padrão).

No deploy, o Dockerfile do Connect compila o exe (estágio `assinador`) e o põe em `/app/ferramentas/AssinadorDoConnect.exe`; o Connect entrega em `GET /api/dp/assinador`, só para quem vê o eSocial, os Colaboradores ou a Competência do DP (e registra na Auditoria). A versão fica no `<Version>` do `Assinador.csproj` e em `src/lib/dp2/esocial/versaoDoAssinador.ts` (um teste confere que são iguais): ao subir uma, suba a outra.

## Instalar na máquina do DP (pelo Connect)

1. No Connect, baixe o `AssinadorDoConnect.exe` (`/api/dp/assinador`) e dê dois cliques.
2. Na primeira vez ele se copia para `%LOCALAPPDATA%\Programs\AssinadorDoConnect` (com o `appsettings.json`, se estiver ao lado), grava a abertura com o Windows em `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` (valor `AssinadorDoConnect`, sem pedir administrador), abre a cópia instalada e avisa que está ativo.
3. Versão nova: baixe e dê dois cliques de novo. Ela pede para a antiga fechar (`/encerrar`; nas versões antigas, encerra o processo) e se põe no lugar.
4. Com o CertDigital ligado, abra `http://127.0.0.1:47141/status` no navegador: deve listar o certificado com `"chaveAcessivel": true`.

Para tirar: `AssinadorDoConnect.exe --remover` (apaga a entrada do Run e a pasta). `--sem-instalar` abre sem instalar (teste).

### Alternativa: instalação pela TI

1. Copie a pasta `publicar` para `C:\Program Files\AssinadorDoConnect`.
2. Crie um atalho na pasta Inicializar do usuário (`shell:startup`) para abrir com `--sem-instalar` (senão, no primeiro clique, ele se instala na pasta do usuário).
3. Confira o `/status` e, em DP 2 › Colaboradores › Importar do eSocial, o quadro "Buscar no eSocial por CPF e admissão" deve mostrar o certificado.

Se o endereço do Connect mudar, acrescente a origem em `OrigensPermitidas` no `appsettings.json` e reabra o programa.
