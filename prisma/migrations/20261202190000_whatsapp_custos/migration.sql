-- O custo do WhatsApp oficial (02/12/2026, FUN-966): a cobrança da Meta lida do
-- `pricing` de cada status de envio, nas mensagens do Recrutamento e do
-- Atendimento, e a tabela de preço por categoria do escritório, em R$.
-- Aditiva: só colunas que aceitam NULL, uma tabela nova e um índice.

-- AlterTable
ALTER TABLE `whatsapp_messages` ADD COLUMN `cobrancaCategoria` VARCHAR(40) NULL,
    ADD COLUMN `cobrancaNaJanela` BOOLEAN NULL,
    ADD COLUMN `cobrancaTipo` VARCHAR(40) NULL,
    ADD COLUMN `cobravel` BOOLEAN NULL;

-- AlterTable
ALTER TABLE `atendimento_mensagens` ADD COLUMN `cobrancaCategoria` VARCHAR(40) NULL,
    ADD COLUMN `cobrancaNaJanela` BOOLEAN NULL,
    ADD COLUMN `cobrancaTipo` VARCHAR(40) NULL,
    ADD COLUMN `cobravel` BOOLEAN NULL;

-- CreateTable
CREATE TABLE `whatsapp_precos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `categoria` VARCHAR(20) NOT NULL,
    `dentroDaJanela` DECIMAL(10, 4) NOT NULL,
    `foraDaJanela` DECIMAL(10, 4) NOT NULL,
    `vigenteDesde` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `whatsapp_precos_tenantId_categoria_vigenteDesde_key`(`tenantId`, `categoria`, `vigenteDesde`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `atendimento_mensagens_tenantId_direcao_createdAt_idx` ON `atendimento_mensagens`(`tenantId`, `direcao`, `createdAt`);
