-- Pastas do escritório na carga da pasta de rede (12/12/2026, MIG-1120, passo E).
--
-- O que o robô traz das pastas do escritório não tem empresa: `companyId` passa
-- a aceitar nulo. O índice único sai de `companyId` para `escopoId` (o id da
-- empresa, ou o literal "escritorio"): no MySQL, NULL não colide com NULL, e um
-- único com `companyId` nulo deixaria o mesmo arquivo entrar duas vezes.
--
-- As linhas que já existem são todas de empresa: `escopoId` = `companyId`, e a
-- chave de cada uma continua a mesma de antes — nenhuma colide com outra.
-- A chave estrangeira para `companies` (ON DELETE CASCADE) fica como está.

-- AlterTable: a coluna nasce aceitando nulo, é preenchida, e só depois fica obrigatória.
ALTER TABLE `drive_network_files` ADD COLUMN `escopoId` VARCHAR(40) NULL,
    MODIFY `companyId` VARCHAR(191) NULL;

UPDATE `drive_network_files` SET `escopoId` = `companyId`;

ALTER TABLE `drive_network_files` MODIFY `escopoId` VARCHAR(40) NOT NULL;

-- CreateIndex: o novo antes de largar o antigo, para não ficar um instante sem único.
CREATE UNIQUE INDEX `drive_network_files_tenantId_escopoId_pathHash_sha256_key` ON `drive_network_files`(`tenantId`, `escopoId`, `pathHash`, `sha256`);

-- DropIndex
DROP INDEX `drive_network_files_tenantId_companyId_pathHash_sha256_key` ON `drive_network_files`;
