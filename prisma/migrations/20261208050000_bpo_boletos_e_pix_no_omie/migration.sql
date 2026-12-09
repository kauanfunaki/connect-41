-- O boleto e o PIX das contas a receber no Omie (08/12/2026, FUN-1263, módulo 6
-- do plano do BPO, MEL-1150, caminho A): o que o Omie respondeu ao gerar,
-- prorrogar e cancelar pelo Connect, o boleto gerado direto no Omie (lido com
-- as contas), a marca de "foi na remessa" e o último envio ao cliente. Só cria
-- uma tabela; nada é apagado.

-- CreateTable
CREATE TABLE `omie_boletos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `entryId` VARCHAR(191) NOT NULL,
    `omieTitleId` VARCHAR(20) NOT NULL,
    `status` VARCHAR(12) NULL,
    `origin` VARCHAR(10) NOT NULL,
    `number` VARCHAR(30) NULL,
    `bankNumber` VARCHAR(30) NULL,
    `barcode` VARCHAR(70) NULL,
    `digitableLine` VARCHAR(60) NULL,
    `issueDate` DATE NULL,
    `dueDate` DATE NULL,
    `pdfUrl` VARCHAR(500) NULL,
    `pdfUrlExpiresAt` DATETIME(3) NULL,
    `remittanceMarkedAt` DATETIME(3) NULL,
    `remittanceMarkedById` VARCHAR(191) NULL,
    `sentAt` DATETIME(3) NULL,
    `sentTo` VARCHAR(300) NULL,
    `sentById` VARCHAR(191) NULL,
    `pixId` VARCHAR(30) NULL,
    `pixIntegrationCode` VARCHAR(60) NULL,
    `pixCopyPaste` TEXT NULL,
    `pixUrl` VARCHAR(500) NULL,
    `pixStatus` VARCHAR(20) NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `omie_boletos_entryId_key`(`entryId`),
    INDEX `omie_boletos_tenantId_companyId_status_idx`(`tenantId`, `companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `omie_boletos` ADD CONSTRAINT `omie_boletos_entryId_fkey` FOREIGN KEY (`entryId`) REFERENCES `finance_entries`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
