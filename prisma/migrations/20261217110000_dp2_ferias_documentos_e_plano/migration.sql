-- Férias do DP (17/12/2026, FUN-1276): a 1ª parcela do 13º paga junto com as
-- férias (Lei 4.749/1965, art. 2º, § 2º), a data do aviso (CLT art. 135) e se
-- o gozo é de férias coletivas (CLT art. 139).
ALTER TABLE `dp2_ferias`
    ADD COLUMN `decimoAdiantado` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `dataAviso` DATE NULL,
    ADD COLUMN `coletiva` BOOLEAN NOT NULL DEFAULT false;

-- O planejamento: quando cada um deve sair, antes de gravar as férias.
CREATE TABLE `dp2_planos_de_ferias` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `personId` VARCHAR(191) NOT NULL,
    `aquisitivoInicio` DATE NOT NULL,
    `inicioPrevisto` DATE NOT NULL,
    `dias` INTEGER NOT NULL,
    `abono` INTEGER NOT NULL DEFAULT 0,
    `observacao` VARCHAR(300) NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `dp2_planos_de_ferias_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `dp2_planos_de_ferias_personId_aquisitivoInicio_key`(`personId`, `aquisitivoInicio`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `dp2_planos_de_ferias` ADD CONSTRAINT `dp2_planos_de_ferias_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `people`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
