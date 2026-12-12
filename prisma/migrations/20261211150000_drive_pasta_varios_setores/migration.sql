-- Arquivos: pasta com mais de um setor (11/12/2026, MIG-1120, passo B). "Contrato com a 41" é da
-- Controladoria e do Societário; "Débitos e parcelamentos", do Societário e do Fiscal. O setor único
-- (`sectorCode`) da pasta e da pasta do modelo vira uma lista, numa tabela filha de cada uma.
--
-- - drive_folder_sectors: os setores de cada pasta. Basta alcançar um deles para ver a pasta.
-- - drive_template_folder_sectors: o mesmo para as pastas do modelo.
-- - O setor de hoje de cada pasta entra na lista (INSERT ... SELECT). Pasta sem setor continua sem linha
--   (aberta a quem vê a empresa).
-- - A coluna `sectorCode` das duas tabelas FICA nesta migration: a migration roda antes do deploy, e o
--   código antigo ainda lê a coluna nesse meio-tempo. Nada novo lê nem grava nela. Ela sai numa migration
--   depois do deploy, que antes repete o INSERT IGNORE ... SELECT abaixo para levar o que o código antigo
--   tiver gravado no meio-tempo.

-- CreateTable
CREATE TABLE `drive_folder_sectors` (
    `folderId` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `sectorCode` VARCHAR(40) NOT NULL,

    INDEX `drive_folder_sectors_tenantId_sectorCode_idx`(`tenantId`, `sectorCode`),
    PRIMARY KEY (`folderId`, `sectorCode`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `drive_template_folder_sectors` (
    `templateFolderId` VARCHAR(191) NOT NULL,
    `sectorCode` VARCHAR(40) NOT NULL,

    PRIMARY KEY (`templateFolderId`, `sectorCode`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `drive_folder_sectors` ADD CONSTRAINT `drive_folder_sectors_folderId_fkey` FOREIGN KEY (`folderId`) REFERENCES `drive_folders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `drive_template_folder_sectors` ADD CONSTRAINT `drive_template_folder_sectors_templateFolderId_fkey` FOREIGN KEY (`templateFolderId`) REFERENCES `drive_template_folders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- O setor de hoje entra na lista. IGNORE: rodar de novo não duplica (a chave é pasta + setor).
INSERT IGNORE INTO `drive_folder_sectors` (`folderId`, `tenantId`, `sectorCode`)
SELECT `id`, `tenantId`, `sectorCode` FROM `drive_folders` WHERE `sectorCode` IS NOT NULL AND `sectorCode` <> '';

INSERT IGNORE INTO `drive_template_folder_sectors` (`templateFolderId`, `sectorCode`)
SELECT `id`, `sectorCode` FROM `drive_template_folders` WHERE `sectorCode` IS NOT NULL AND `sectorCode` <> '';
