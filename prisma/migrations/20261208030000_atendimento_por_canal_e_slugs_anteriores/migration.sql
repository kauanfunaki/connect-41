-- Atendimento por canal (08/12/2026, MEL-1211, decisão 2.4 do Kauan): a
-- configuração, os desfechos, as mensagens prontas e os modelos da Meta ganham
-- o canal — "escritorio" (o Atendimento) ou "recrutamento" (o assistente do
-- WhatsApp do Recrutamento). Aditiva: as linhas de hoje ficam como
-- "escritorio" pelo DEFAULT, e nada muda no comportamento até alguém editar o
-- canal do Recrutamento. As chaves únicas passam a incluir o canal; as novas
-- são criadas antes de as antigas caírem. Cada DROP INDEX só roda se o índice
-- existir (information_schema), para não travar se a produção tiver outro nome.

-- AlterTable
ALTER TABLE `atendimento_configs` ADD COLUMN `canal` VARCHAR(20) NOT NULL DEFAULT 'escritorio';

-- AlterTable
ALTER TABLE `atendimento_desfechos` ADD COLUMN `canal` VARCHAR(20) NOT NULL DEFAULT 'escritorio';

-- AlterTable
ALTER TABLE `atendimento_mensagens_padrao` ADD COLUMN `canal` VARCHAR(20) NOT NULL DEFAULT 'escritorio';

-- AlterTable
ALTER TABLE `atendimento_modelos` ADD COLUMN `canal` VARCHAR(20) NOT NULL DEFAULT 'escritorio';

-- CreateIndex
CREATE UNIQUE INDEX `atendimento_configs_tenantId_canal_key` ON `atendimento_configs`(`tenantId`, `canal`);

-- CreateIndex
CREATE INDEX `atendimento_desfechos_tenantId_canal_ativo_ordem_idx` ON `atendimento_desfechos`(`tenantId`, `canal`, `ativo`, `ordem`);

-- CreateIndex
CREATE UNIQUE INDEX `atendimento_desfechos_tenantId_canal_label_key` ON `atendimento_desfechos`(`tenantId`, `canal`, `label`);

-- CreateIndex
CREATE INDEX `atendimento_mensagens_padrao_tenantId_canal_ativo_idx` ON `atendimento_mensagens_padrao`(`tenantId`, `canal`, `ativo`);

-- CreateIndex
CREATE INDEX `atendimento_modelos_tenantId_canal_ativo_idx` ON `atendimento_modelos`(`tenantId`, `canal`, `ativo`);

-- DropIndex
SET @c41_sql := (SELECT IF(COUNT(*) > 0, 'DROP INDEX `atendimento_configs_tenantId_key` ON `atendimento_configs`', 'DO 0') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'atendimento_configs' AND INDEX_NAME = 'atendimento_configs_tenantId_key');
PREPARE c41_stmt FROM @c41_sql;
EXECUTE c41_stmt;
DEALLOCATE PREPARE c41_stmt;

-- DropIndex
SET @c41_sql := (SELECT IF(COUNT(*) > 0, 'DROP INDEX `atendimento_desfechos_tenantId_ativo_ordem_idx` ON `atendimento_desfechos`', 'DO 0') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'atendimento_desfechos' AND INDEX_NAME = 'atendimento_desfechos_tenantId_ativo_ordem_idx');
PREPARE c41_stmt FROM @c41_sql;
EXECUTE c41_stmt;
DEALLOCATE PREPARE c41_stmt;

-- DropIndex
SET @c41_sql := (SELECT IF(COUNT(*) > 0, 'DROP INDEX `atendimento_desfechos_tenantId_label_key` ON `atendimento_desfechos`', 'DO 0') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'atendimento_desfechos' AND INDEX_NAME = 'atendimento_desfechos_tenantId_label_key');
PREPARE c41_stmt FROM @c41_sql;
EXECUTE c41_stmt;
DEALLOCATE PREPARE c41_stmt;

-- DropIndex
SET @c41_sql := (SELECT IF(COUNT(*) > 0, 'DROP INDEX `atendimento_mensagens_padrao_tenantId_ativo_idx` ON `atendimento_mensagens_padrao`', 'DO 0') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'atendimento_mensagens_padrao' AND INDEX_NAME = 'atendimento_mensagens_padrao_tenantId_ativo_idx');
PREPARE c41_stmt FROM @c41_sql;
EXECUTE c41_stmt;
DEALLOCATE PREPARE c41_stmt;

-- DropIndex
SET @c41_sql := (SELECT IF(COUNT(*) > 0, 'DROP INDEX `atendimento_modelos_tenantId_ativo_idx` ON `atendimento_modelos`', 'DO 0') FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'atendimento_modelos' AND INDEX_NAME = 'atendimento_modelos_tenantId_ativo_idx');
PREPARE c41_stmt FROM @c41_sql;
EXECUTE c41_stmt;
DEALLOCATE PREPARE c41_stmt;

-- Links antigos do slug do tenant (08/12/2026, MIG-1195, decisão 2.5 do
-- Kauan): o slug que o escritório tinha antes do `scripts/tenants/unificar-41.ts`
-- trocar. `/carreiras/<antigo>/…` e `/pedido/<antigo>/…` redirecionam (308)
-- para o slug de agora. Tabela nova e vazia: nada muda até o script rodar.

-- CreateTable
CREATE TABLE `tenant_slugs_anteriores` (
    `slug` VARCHAR(60) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `tenant_slugs_anteriores_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`slug`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
