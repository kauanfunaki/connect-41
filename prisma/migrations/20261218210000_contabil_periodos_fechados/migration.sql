-- O encerramento do razão próprio (18/12/2026, FUN-896): os meses fechados por
-- empresa. Tabela nova, vazia; o zeramento é um lote de origem "zeramento" nas
-- tabelas do razão, sem coluna nova.
-- CreateTable
CREATE TABLE `contabil_periodos_fechados` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `competencia` VARCHAR(7) NOT NULL,
    `fechadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `contabil_periodos_fechados_tenantId_idx`(`tenantId`),
    UNIQUE INDEX `contabil_periodos_fechados_companyId_competencia_key`(`companyId`, `competencia`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `contabil_periodos_fechados` ADD CONSTRAINT `contabil_periodos_fechados_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

