-- API do Connect, fase 2 (08/12/2026, FUN-1217): o Idempotency-Key da escrita pela chave do escritório (api_idempotency_keys), guardado por 24 horas. A mesma chave com o mesmo pedido devolve a mesma resposta; com outro pedido, 409.
-- Só cria uma tabela nova, vazia.

-- CreateTable
CREATE TABLE `api_idempotency_keys` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `apiKeyId` VARCHAR(191) NOT NULL,
    `idemKey` VARCHAR(255) NOT NULL,
    `method` VARCHAR(8) NOT NULL,
    `route` VARCHAR(120) NOT NULL,
    `requestHash` CHAR(64) NOT NULL,
    `status` SMALLINT NULL,
    `responseBody` MEDIUMTEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,

    INDEX `api_idempotency_keys_expiresAt_idx`(`expiresAt`),
    UNIQUE INDEX `api_idempotency_keys_tenantId_idemKey_key`(`tenantId`, `idemKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `api_idempotency_keys` ADD CONSTRAINT `api_idempotency_keys_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

