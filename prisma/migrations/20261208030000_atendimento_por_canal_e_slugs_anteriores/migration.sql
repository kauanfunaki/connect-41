-- Atendimento por canal (08/12/2026, MEL-1211, decisão 2.4 do Kauan): a
-- configuração, os desfechos, as mensagens prontas e os modelos da Meta ganham
-- o canal — "escritorio" (o Atendimento) ou "recrutamento" (o assistente do
-- WhatsApp do Recrutamento). Aditiva: as linhas de hoje ficam como
-- "escritorio" pelo DEFAULT, e nada muda no comportamento até alguém editar o
-- canal do Recrutamento. As chaves únicas passam a incluir o canal; as novas
-- são criadas antes de as antigas caírem.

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
DROP INDEX `atendimento_configs_tenantId_key` ON `atendimento_configs`;

-- DropIndex
DROP INDEX `atendimento_desfechos_tenantId_ativo_ordem_idx` ON `atendimento_desfechos`;

-- DropIndex
DROP INDEX `atendimento_desfechos_tenantId_label_key` ON `atendimento_desfechos`;

-- DropIndex
DROP INDEX `atendimento_mensagens_padrao_tenantId_ativo_idx` ON `atendimento_mensagens_padrao`;

-- DropIndex
DROP INDEX `atendimento_modelos_tenantId_ativo_idx` ON `atendimento_modelos`;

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
