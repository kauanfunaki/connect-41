-- Convocações do contrato intermitente (funcionalidade-759)
CREATE TABLE `dp2_convocacoes` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `personId` VARCHAR(191) NOT NULL,
    `convocadaEm` DATE NOT NULL,
    `inicio` DATE NOT NULL,
    `fim` DATE NOT NULL,
    `horas` DECIMAL(6, 2) NOT NULL,
    `descricao` VARCHAR(160) NULL,
    `situacao` VARCHAR(12) NOT NULL DEFAULT 'AGUARDANDO',
    `respondidaEm` DATE NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dp2_convocacoes_tenantId_companyId_idx`(`tenantId`, `companyId`),
    INDEX `dp2_convocacoes_personId_fim_idx`(`personId`, `fim`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `dp2_convocacoes` ADD CONSTRAINT `dp2_convocacoes_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `people`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
