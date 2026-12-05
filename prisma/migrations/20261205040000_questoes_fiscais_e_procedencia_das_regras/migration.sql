-- CreateTable
CREATE TABLE `sped_fiscal_questions` (
    `id` VARCHAR(36) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `raiz` VARCHAR(8) NOT NULL,
    `companyId` VARCHAR(191) NULL,
    `competence` VARCHAR(7) NULL,
    `question` VARCHAR(500) NOT NULL,
    `context` TEXT NULL,
    `amount` DECIMAL(15, 2) NULL,
    `blocksDelivery` BOOLEAN NOT NULL DEFAULT false,
    `status` VARCHAR(12) NOT NULL DEFAULT 'aberta',
    `answer` TEXT NULL,
    `askedById` VARCHAR(191) NOT NULL,
    `answeredById` VARCHAR(191) NULL,
    `answeredAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `sped_fiscal_questions_tenantId_raiz_status_idx`(`tenantId`, `raiz`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sped_fiscal_rule_sources` (
    `tenantId` VARCHAR(191) NOT NULL,
    `ruleKey` VARCHAR(160) NOT NULL,
    `source` TEXT NOT NULL,
    `note` VARCHAR(500) NULL,
    `updatedById` VARCHAR(191) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`tenantId`, `ruleKey`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
