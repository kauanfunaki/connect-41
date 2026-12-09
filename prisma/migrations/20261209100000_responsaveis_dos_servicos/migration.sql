-- Mais de um responsável por setor contratado (09/12/2026, MEL-1283).
--
-- Só aditiva: a tabela nova guarda os responsáveis de cada serviço, e o
-- responsável de hoje (`company_services.responsibleUserId`) entra como o
-- primeiro da lista. A coluna antiga fica e passa a espelhar o primeiro da
-- lista (o principal), gravada junto pela ficha da empresa; quem precisa de
-- uma pessoa só (o analista da Carteira do BPO, a obrigação gerada) segue
-- lendo dela. Sai numa migration futura, quando esses leitores passarem à
-- lista.

-- CreateTable
CREATE TABLE `company_service_responsibles` (
    `serviceId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `company_service_responsibles_tenantId_userId_idx`(`tenantId`, `userId`),
    INDEX `company_service_responsibles_userId_idx`(`userId`),
    PRIMARY KEY (`serviceId`, `userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `company_service_responsibles` ADD CONSTRAINT `company_service_responsibles_serviceId_fkey` FOREIGN KEY (`serviceId`) REFERENCES `company_services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_service_responsibles` ADD CONSTRAINT `company_service_responsibles_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- O responsável de hoje vira o primeiro (e único) da lista. A chave estrangeira
-- da coluna antiga garante que o usuário existe.
INSERT INTO `company_service_responsibles` (`serviceId`, `userId`, `tenantId`, `createdAt`)
SELECT cs.`id`, cs.`responsibleUserId`, cs.`tenantId`, CURRENT_TIMESTAMP(3)
FROM `company_services` cs
WHERE cs.`responsibleUserId` IS NOT NULL;
