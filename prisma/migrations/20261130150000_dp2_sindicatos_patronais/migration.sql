-- Sindicatos patronais, tabela da contribuição patronal e GRCSU (funcionalidade-774)
CREATE TABLE `dp2_sindicatos_patronais` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(160) NOT NULL,
    `cnpj` VARCHAR(14) NULL,
    `codigoSindical` VARCHAR(30) NULL,
    `anoDaTabela` INTEGER NULL,
    `faixas` JSON NOT NULL,
    `minimo` DECIMAL(12, 2) NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `dp2_sindicatos_patronais_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `dp2_empresas_config`
    ADD COLUMN `sindicatoPatronalId` VARCHAR(191) NULL,
    ADD COLUMN `recolhePatronal` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `capitalSindical` DECIMAL(14, 2) NULL;
