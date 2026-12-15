-- As regras automáticas das pastas dos Arquivos (15/12/2026, FUN-1335, lote 1):
-- a regra de cada pasta e a fila/histórico do que ela fez com cada arquivo.
-- Só cria tabelas novas; nada muda nas que existem.

-- CreateTable
CREATE TABLE `drive_folder_rules` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `folderId` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(20) NOT NULL,
    `padrao` VARCHAR(40) NOT NULL,
    `incluirSubpastas` BOOLEAN NOT NULL DEFAULT true,
    `moverParaPrestador` BOOLEAN NOT NULL DEFAULT true,
    `abrirCartao` BOOLEAN NOT NULL DEFAULT true,
    `setorDoCartao` VARCHAR(40) NULL,
    `ativa` BOOLEAN NOT NULL DEFAULT true,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `drive_folder_rules_tenantId_ativa_idx`(`tenantId`, `ativa`),
    UNIQUE INDEX `drive_folder_rules_folderId_key`(`folderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `drive_rule_runs` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `ruleId` VARCHAR(191) NOT NULL,
    `fileId` VARCHAR(191) NOT NULL,
    `loteId` VARCHAR(36) NOT NULL,
    `origem` VARCHAR(20) NOT NULL,
    `situacao` VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
    `motivo` VARCHAR(255) NULL,
    `tentativas` INTEGER NOT NULL DEFAULT 0,
    `proximaEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `escopo` VARCHAR(60) NOT NULL,
    `sha256` CHAR(64) NULL,
    `chaveDaNota` VARCHAR(80) NULL,
    `nomeAntes` VARCHAR(160) NOT NULL,
    `nomeDepois` VARCHAR(160) NULL,
    `pastaAntesId` VARCHAR(191) NULL,
    `pastaDepoisId` VARCHAR(191) NULL,
    `dados` JSON NULL,
    `concluidaEm` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `drive_rule_runs_situacao_proximaEm_idx`(`situacao`, `proximaEm`),
    INDEX `drive_rule_runs_tenantId_fileId_idx`(`tenantId`, `fileId`),
    INDEX `drive_rule_runs_tenantId_escopo_sha256_idx`(`tenantId`, `escopo`, `sha256`),
    INDEX `drive_rule_runs_tenantId_escopo_chaveDaNota_idx`(`tenantId`, `escopo`, `chaveDaNota`),
    INDEX `drive_rule_runs_ruleId_createdAt_idx`(`ruleId`, `createdAt`),
    INDEX `drive_rule_runs_tenantId_loteId_idx`(`tenantId`, `loteId`),
    UNIQUE INDEX `drive_rule_runs_ruleId_fileId_key`(`ruleId`, `fileId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `drive_folder_rules` ADD CONSTRAINT `drive_folder_rules_folderId_fkey` FOREIGN KEY (`folderId`) REFERENCES `drive_folders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `drive_rule_runs` ADD CONSTRAINT `drive_rule_runs_ruleId_fkey` FOREIGN KEY (`ruleId`) REFERENCES `drive_folder_rules`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `drive_rule_runs` ADD CONSTRAINT `drive_rule_runs_fileId_fkey` FOREIGN KEY (`fileId`) REFERENCES `drive_files`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

