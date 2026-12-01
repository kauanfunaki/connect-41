-- Bases de cálculo personalizadas (01/12/2026, funcionalidade-862).
CREATE TABLE `dp2_bases_de_calculo` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `codigo` VARCHAR(10) NOT NULL,
    `nome` VARCHAR(120) NOT NULL,
    `termos` JSON NOT NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `dp2_bases_de_calculo_tenantId_codigo_key`(`tenantId`, `codigo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `dp2_rubricas` ADD COLUMN `baseDeCalculoId` VARCHAR(36) NULL;
