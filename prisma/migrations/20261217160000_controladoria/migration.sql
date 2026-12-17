-- A área da Controladoria (17/12/2026, FUN-1427 a FUN-1432): a data em que a
-- tarefa do quadro foi concluída, a entrada e a saída de clientes e o
-- relatório mensal. Só acrescenta.

-- AlterTable
ALTER TABLE `pipeline_items` ADD COLUMN `concludedAt` DATETIME(3) NULL;

-- As tarefas que já estão na coluna concluída ganham a data do último
-- movimento registrado no histórico; sem histórico, a da última edição, que é
-- o que as telas usavam até aqui. `updatedAt` não muda.
UPDATE `pipeline_items` i
JOIN `pipeline_stages` s ON s.`id` = i.`stageId` AND s.`type` = 'DONE'
LEFT JOIN (
  SELECT `pipelineItemId`, MAX(`createdAt`) AS quando
  FROM `activities`
  WHERE `type` IN ('COMPLETED', 'STATUS_CHANGE')
  GROUP BY `pipelineItemId`
) a ON a.`pipelineItemId` = i.`id`
SET i.`concludedAt` = COALESCE(a.quando, i.`updatedAt`), i.`updatedAt` = i.`updatedAt`;

-- CreateTable
CREATE TABLE `company_movements` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(10) NOT NULL,
    `data` DATE NOT NULL,
    `motivo` VARCHAR(30) NULL,
    `observacao` VARCHAR(500) NULL,
    `registradoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `company_movements_tenantId_tipo_data_idx`(`tenantId`, `tipo`, `data`),
    INDEX `company_movements_companyId_data_idx`(`companyId`, `data`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `controladoria_relatorios` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `mes` VARCHAR(7) NOT NULL,
    `comentario` TEXT NULL,
    `dados` JSON NULL,
    `enviadoEm` DATETIME(3) NULL,
    `enviadoPara` JSON NULL,
    `enviadoPorId` VARCHAR(191) NULL,
    `atualizadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `controladoria_relatorios_tenantId_mes_key`(`tenantId`, `mes`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `pipeline_items_tenantId_dueDate_idx` ON `pipeline_items`(`tenantId`, `dueDate`);

-- AddForeignKey
ALTER TABLE `company_movements` ADD CONSTRAINT `company_movements_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
