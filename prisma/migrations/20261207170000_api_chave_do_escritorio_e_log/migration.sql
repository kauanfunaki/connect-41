-- API do Connect, fase 1 (07/12/2026, FUN-1161): a chave de API do escritório (api_keys, só o hash, mostrada uma vez), o log de cada chamada feita com ela (api_request_logs, 90 dias, filtro "API" da Auditoria) e o índice (tenantId, updatedAt, id) nas quatro tabelas da leitura da onda 1, para o updated_since e o cursor.
-- Só cria: duas tabelas novas e quatro índices. Os índices são ADD INDEX do InnoDB (online, sem travar a escrita); o de fiscal_documents é o mais demorado (~250 mil linhas na produção).

-- CreateTable
CREATE TABLE `api_keys` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `hint` VARCHAR(24) NOT NULL,
    `keyHash` CHAR(64) NOT NULL,
    `scopes` VARCHAR(500) NOT NULL,
    `environment` VARCHAR(10) NOT NULL DEFAULT 'producao',
    `expiresAt` DATETIME(3) NULL,
    `allowedIps` VARCHAR(1000) NULL,
    `previousKeyId` VARCHAR(191) NULL,
    `createdById` VARCHAR(191) NULL,
    `lastUsedAt` DATETIME(3) NULL,
    `lastUsedIp` VARCHAR(45) NULL,
    `revokedAt` DATETIME(3) NULL,
    `revokedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `api_keys_keyHash_key`(`keyHash`),
    INDEX `api_keys_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `api_request_logs` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `apiKeyId` VARCHAR(191) NULL,
    `keyName` VARCHAR(120) NOT NULL,
    `method` VARCHAR(8) NOT NULL,
    `route` VARCHAR(120) NOT NULL,
    `status` SMALLINT NOT NULL,
    `errorCode` VARCHAR(40) NULL,
    `durationMs` INTEGER NOT NULL,
    `records` INTEGER NULL,
    `ip` VARCHAR(45) NULL,
    `userAgent` VARCHAR(255) NULL,
    `requestId` VARCHAR(128) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `api_request_logs_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
    INDEX `api_request_logs_apiKeyId_createdAt_idx`(`apiKeyId`, `createdAt`),
    INDEX `api_request_logs_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `helpdesk_tickets_tenantId_updatedAt_id_idx` ON `helpdesk_tickets`(`tenantId`, `updatedAt`, `id`);

-- CreateIndex
CREATE INDEX `companies_tenantId_updatedAt_id_idx` ON `companies`(`tenantId`, `updatedAt`, `id`);

-- CreateIndex
CREATE INDEX `fiscal_documents_tenantId_updatedAt_id_idx` ON `fiscal_documents`(`tenantId`, `updatedAt`, `id`);

-- CreateIndex
CREATE INDEX `drive_files_tenantId_updatedAt_id_idx` ON `drive_files`(`tenantId`, `updatedAt`, `id`);

-- AddForeignKey
ALTER TABLE `api_keys` ADD CONSTRAINT `api_keys_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `api_request_logs` ADD CONSTRAINT `api_request_logs_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

