-- Senhas, pastas de fluxos e manuais do Apoio compartilhados com outros setores (16/12/2026, FUN-1369).
-- Só cria uma tabela: nada do que existe muda de dono nem fica aberto.

-- CreateTable
CREATE TABLE `apoio_compartilhamentos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `sectorCode` VARCHAR(40) NOT NULL,
    `credentialId` VARCHAR(191) NULL,
    `flowFolderId` VARCHAR(191) NULL,
    `manualDocumentId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `apoio_compartilhamentos_tenantId_sectorCode_idx`(`tenantId`, `sectorCode`),
    UNIQUE INDEX `apoio_compartilhamentos_credentialId_sectorCode_key`(`credentialId`, `sectorCode`),
    UNIQUE INDEX `apoio_compartilhamentos_flowFolderId_sectorCode_key`(`flowFolderId`, `sectorCode`),
    UNIQUE INDEX `apoio_compartilhamentos_manualDocumentId_sectorCode_key`(`manualDocumentId`, `sectorCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `apoio_compartilhamentos` ADD CONSTRAINT `apoio_compartilhamentos_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `apoio_compartilhamentos` ADD CONSTRAINT `apoio_compartilhamentos_credentialId_fkey` FOREIGN KEY (`credentialId`) REFERENCES `bpo_credentials`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `apoio_compartilhamentos` ADD CONSTRAINT `apoio_compartilhamentos_flowFolderId_fkey` FOREIGN KEY (`flowFolderId`) REFERENCES `flow_folders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `apoio_compartilhamentos` ADD CONSTRAINT `apoio_compartilhamentos_manualDocumentId_fkey` FOREIGN KEY (`manualDocumentId`) REFERENCES `manual_documents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
