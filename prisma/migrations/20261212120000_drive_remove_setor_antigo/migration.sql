-- Arquivos: sai o setor único antigo da pasta (12/12/2026, MIG-1120, passo B, segunda parte).
-- Desde a 20261211150000_drive_pasta_varios_setores, os setores da pasta e da pasta do modelo
-- estão nas tabelas filhas (drive_folder_sectors e drive_template_folder_sectors), e a coluna
-- `sectorCode` ficou só para o código antigo não cair entre aquela migration e o deploy.
--
-- RODAR SÓ DEPOIS DO DEPLOY DO #1060 (o código que já não lê a coluna). Antes de apagar, repete
-- a cópia: uma pasta criada com setor pelo código antigo, nesse meio-tempo, entra na lista e não
-- fica aberta. IGNORE: o que já está na lista não duplica (a chave é pasta + setor).

INSERT IGNORE INTO `drive_folder_sectors` (`folderId`, `tenantId`, `sectorCode`)
SELECT `id`, `tenantId`, `sectorCode` FROM `drive_folders` WHERE `sectorCode` IS NOT NULL AND `sectorCode` <> '';

INSERT IGNORE INTO `drive_template_folder_sectors` (`templateFolderId`, `sectorCode`)
SELECT `id`, `sectorCode` FROM `drive_template_folders` WHERE `sectorCode` IS NOT NULL AND `sectorCode` <> '';

-- AlterTable
ALTER TABLE `drive_folders` DROP COLUMN `sectorCode`;

-- AlterTable
ALTER TABLE `drive_template_folders` DROP COLUMN `sectorCode`;
