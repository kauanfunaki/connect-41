-- Índices da varredura do banco (06/12/2026). Só acrescentam: nenhum índice ou
-- chave estrangeira sai, e no MySQL 8+ o CREATE INDEX é online (INPLACE, sem
-- travar a tabela). Ver o PR e o item do Controle interno.
-- CreateIndex
CREATE INDEX `activities_tenantId_createdAt_idx` ON `activities`(`tenantId`, `createdAt`);

-- CreateIndex
CREATE INDEX `bank_transactions_tenantId_status_idx` ON `bank_transactions`(`tenantId`, `status`);

-- CreateIndex
CREATE INDEX `notifications_tenantId_userId_read_archivedAt_type_idx` ON `notifications`(`tenantId`, `userId`, `read`, `archivedAt`, `type`);

-- CreateIndex
CREATE INDEX `drive_files_tenantId_folderId_deletedAt_createdAt_sizeBytes_idx` ON `drive_files`(`tenantId`, `folderId`, `deletedAt`, `createdAt`, `sizeBytes`);

