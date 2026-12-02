-- Régua da pendência e fechamento do chamado resolvido (02/12/2026, funcionalidade-980).
-- AlterTable
ALTER TABLE `helpdesk_tickets` ADD COLUMN `finalizedAt` DATETIME(3) NULL,
    ADD COLUMN `pendingSince` DATETIME(3) NULL;
-- CreateTable
CREATE TABLE `helpdesk_reguas` (
    `tenantId` VARCHAR(191) NOT NULL,
    `diasParaFechar` INTEGER NOT NULL DEFAULT 3,
    `primeiroLembrete` INTEGER NOT NULL DEFAULT 2,
    `segundoLembrete` INTEGER NOT NULL DEFAULT 4,
    `encerrarNoDia` INTEGER NOT NULL DEFAULT 5,
    `updatedAt` DATETIME(3) NOT NULL,
    PRIMARY KEY (`tenantId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
