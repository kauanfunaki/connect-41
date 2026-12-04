-- O registro da Agenda (04/12/2026, FUN-1039): compromisso ou anotação marcado
-- à mão, sem convite nem link de chamada, público para um setor ou privado.
-- Tabela nova, só acrescenta.

-- CreateTable
CREATE TABLE `agenda_registros` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `titulo` VARCHAR(180) NOT NULL,
    `anotacao` TEXT NULL,
    `inicio` DATETIME(3) NOT NULL,
    `fim` DATETIME(3) NULL,
    `diaInteiro` BOOLEAN NOT NULL DEFAULT false,
    `visibilidade` VARCHAR(10) NOT NULL,
    `sectorCode` VARCHAR(40) NULL,
    `companyId` VARCHAR(191) NULL,
    `createdByUserId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `agenda_registros_tenantId_sectorCode_inicio_idx`(`tenantId`, `sectorCode`, `inicio`),
    INDEX `agenda_registros_tenantId_createdByUserId_inicio_idx`(`tenantId`, `createdByUserId`, `inicio`),
    INDEX `agenda_registros_companyId_idx`(`companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `agenda_registros` ADD CONSTRAINT `agenda_registros_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `agenda_registros` ADD CONSTRAINT `agenda_registros_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `agenda_registros` ADD CONSTRAINT `agenda_registros_createdByUserId_fkey` FOREIGN KEY (`createdByUserId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

