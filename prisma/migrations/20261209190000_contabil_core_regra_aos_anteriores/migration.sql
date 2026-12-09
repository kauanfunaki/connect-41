-- Contábil Core: aplicar uma regra aos lançamentos já classificados, com aprovação (09/12/2026, porte do ADR-021
-- e da migration 0045 do contabil-core `453cce8`). Duas tabelas novas; nada existente é alterado.
--
-- - core_regras_retroativas: o pedido (período, motivo, a regra e a prévia congeladas) e a decisão. O índice
--   único parcial do original (um pedido pendente por regra) vira a coluna `chavePendente`, nula fora de
--   "pendente" (chaves.ts). Quem decide não pode ser quem pediu: CHECK, além da regra no domínio.
-- - core_regras_retroativas_alteracoes: o antes e o depois de cada lançamento reescrito.
-- No Connect, quem decide é quem gere o setor Contábil (decisão do Angelo, 09/12/2026); no original, o cargo
-- coordenador. Desenho em docs/CONTABIL-CORE.md.

-- CreateTable
CREATE TABLE `core_regras_retroativas` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `regraId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'pendente',
    `dataDe` DATE NOT NULL,
    `dataAte` DATE NOT NULL,
    `motivo` VARCHAR(500) NOT NULL,
    `regraSnapshot` JSON NOT NULL,
    `previaSolicitacao` JSON NOT NULL,
    `solicitadoPorId` VARCHAR(191) NOT NULL,
    `decididoPorId` VARCHAR(191) NULL,
    `decididoEm` DATETIME(3) NULL,
    `decisaoObservacao` VARCHAR(500) NULL,
    `termoAceito` TEXT NULL,
    `previaDecisao` JSON NULL,
    `lancamentosAlterados` INTEGER NULL,
    `chavePendente` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `core_regras_retroativas_empresaId_status_idx`(`empresaId`, `status`),
    INDEX `core_regras_retroativas_tenantId_status_idx`(`tenantId`, `status`),
    UNIQUE INDEX `core_regras_retroativas_chavePendente_key`(`chavePendente`),
    PRIMARY KEY (`id`),
    CONSTRAINT `core_regras_retroativas_status_check` CHECK (`status` IN ('pendente', 'aprovada', 'rejeitada', 'cancelada')),
    CONSTRAINT `core_regras_retroativas_decisor_check` CHECK (`decididoPorId` IS NULL OR `decididoPorId` <> `solicitadoPorId`),
    CONSTRAINT `core_regras_retroativas_periodo_check` CHECK (`dataDe` <= `dataAte`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `core_regras_retroativas_alteracoes` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `solicitacaoId` VARCHAR(191) NOT NULL,
    `transacaoId` VARCHAR(191) NOT NULL,
    `origem` VARCHAR(20) NOT NULL,
    `emPeriodoExportado` BOOLEAN NOT NULL,
    `antes` JSON NOT NULL,
    `depois` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `core_regras_retroativas_alteracoes_solicitacaoId_idx`(`solicitacaoId`),
    INDEX `core_regras_retroativas_alteracoes_transacaoId_idx`(`transacaoId`),
    INDEX `core_regras_retroativas_alteracoes_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `core_regras_retroativas` ADD CONSTRAINT `core_regras_retroativas_empresaId_fkey` FOREIGN KEY (`empresaId`) REFERENCES `core_empresas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_regras_retroativas` ADD CONSTRAINT `core_regras_retroativas_regraId_fkey` FOREIGN KEY (`regraId`) REFERENCES `core_regras`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_regras_retroativas_alteracoes` ADD CONSTRAINT `core_regras_retroativas_alteracoes_solicitacaoId_fkey` FOREIGN KEY (`solicitacaoId`) REFERENCES `core_regras_retroativas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_regras_retroativas_alteracoes` ADD CONSTRAINT `core_regras_retroativas_alteracoes_transacaoId_fkey` FOREIGN KEY (`transacaoId`) REFERENCES `core_transacoes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
