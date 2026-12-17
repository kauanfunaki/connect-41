-- O que cada colaborador trouxe de antes do DP (17/12/2026, FUN-1274): as
-- férias já gozadas, o 13º adiantado no ano e o saldo do FGTS.
CREATE TABLE `dp2_saldo_inicial_pessoas` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `personId` VARCHAR(191) NOT NULL,
    `feriasQuitadasAte` DATE NULL,
    `decimoAno` INTEGER NULL,
    `decimoAdiantado` DECIMAL(12, 2) NULL,
    `saldoFgts` DECIMAL(12, 2) NULL,
    `saldoFgtsEm` DATE NULL,
    `conferidoEm` DATETIME(3) NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dp2_saldo_inicial_pessoas_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `dp2_saldo_inicial_pessoas_personId_key`(`personId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `dp2_saldo_inicial_ferias` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `personId` VARCHAR(191) NOT NULL,
    `aquisitivoInicio` DATE NOT NULL,
    `aquisitivoFim` DATE NOT NULL,
    `diasGozados` INTEGER NOT NULL DEFAULT 0,
    `diasAbonados` INTEGER NOT NULL DEFAULT 0,
    `faltas` INTEGER NOT NULL DEFAULT 0,
    `conferidoEm` DATETIME(3) NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dp2_saldo_inicial_ferias_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `dp2_saldo_inicial_ferias_personId_aquisitivoInicio_key`(`personId`, `aquisitivoInicio`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `dp2_saldo_inicial_pessoas` ADD CONSTRAINT `dp2_saldo_inicial_pessoas_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `people`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `dp2_saldo_inicial_ferias` ADD CONSTRAINT `dp2_saldo_inicial_ferias_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `people`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- A reintegração (S-2298 aceito, BUG-1402): quando voltou a trabalhar e desde
-- quando a folha paga. A rescisão fica guardada.
ALTER TABLE `dp2_rescisoes`
    ADD COLUMN `reintegradoEm` DATE NULL,
    ADD COLUMN `reintegradoDesde` DATE NULL;
