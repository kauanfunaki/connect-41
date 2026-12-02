-- A data de conclusão do item do Controle interno (02/12/2026, melhoria-956):
-- a aba Entregas saiu e o período de conclusão virou filtro e coluna da lista.
-- Coluna nova e nula, gravada quando o item vai para Concluído e limpa se ele
-- reabre. Os itens que já estão concluídos recebem a data da última mudança de
-- situação para "Concluído" no histórico (tech_internal_changes.changes, um
-- array JSON de { field, before, after }); o que não tiver essa mudança no
-- histórico fica com a data da última alteração do item.

-- AlterTable
ALTER TABLE `tech_internal_items` ADD COLUMN `completedAt` DATETIME(3) NULL;

-- CreateIndex
CREATE INDEX `tech_internal_items_tenantId_completedAt_idx` ON `tech_internal_items`(`tenantId`, `completedAt`);

-- Preenche os concluídos a partir do histórico.
UPDATE `tech_internal_items` AS i
JOIN (
  SELECT c.`tenantId`, c.`itemId`, MAX(c.`createdAt`) AS `concluidoEm`
  FROM `tech_internal_changes` AS c
  WHERE JSON_CONTAINS(c.`changes`, JSON_OBJECT('field', 'Situação', 'after', 'Concluído'))
  GROUP BY c.`tenantId`, c.`itemId`
) AS u ON u.`tenantId` = i.`tenantId` AND u.`itemId` = i.`id`
SET i.`completedAt` = u.`concluidoEm`
WHERE i.`status` = 'DONE';

-- Concluído sem a mudança no histórico: a última alteração do item.
UPDATE `tech_internal_items` SET `completedAt` = `updatedAt` WHERE `status` = 'DONE' AND `completedAt` IS NULL;
