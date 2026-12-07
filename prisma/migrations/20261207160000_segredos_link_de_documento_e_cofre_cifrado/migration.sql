-- MEL-1157 (07/12/2026): o link público de documento passa a guardar só o hash
-- do token, com validade; o usuário e o endereço do cofre de senhas do Apoio
-- passam a ser cifrados (Text: o cifrado é maior que o valor).
--
-- Só estrutura, sem mexer em dado: o código anterior continua funcionando com
-- esta migration aplicada (o `token` só fica opcional). Quem passa os tokens
-- antigos para o hash e apaga o texto é o servidor novo, ao subir
-- (src/lib/envios/tokensAntigos.ts); quem cifra o usuário e o endereço antigos é
-- o scripts/seguranca/recifrar-segredos.ts --aplicar.

-- AlterTable
ALTER TABLE `client_document_recipients` ADD COLUMN `expiresAt` DATETIME(3) NULL,
    ADD COLUMN `tokenHash` CHAR(64) NULL,
    MODIFY `token` VARCHAR(64) NULL;

-- AlterTable
ALTER TABLE `bpo_credentials` MODIFY `username` TEXT NULL,
    MODIFY `url` TEXT NULL;

-- CreateIndex
CREATE UNIQUE INDEX `client_document_recipients_tokenHash_key` ON `client_document_recipients`(`tokenHash`);
