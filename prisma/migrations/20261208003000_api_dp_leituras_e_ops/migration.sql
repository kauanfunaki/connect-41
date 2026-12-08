-- API do Connect, fase 5 (08/12/2026, FUN-1220): o índice (tenantId, updatedAt, id) nas quatro tabelas da leitura da fase 5 (tarefas, pendências ao cliente, guias e os vínculos do DP), para o updated_since e o cursor; e a cópia das chaves do Ops Center para api_keys, mantendo o hash, com o escopo ops:* (a chave única).
-- Os índices são ADD INDEX do InnoDB (online, sem travar a escrita). A cópia só insere: as tabelas do Ops continuam valendo para o token ops_ por um ciclo, e a chave já copiada (o mesmo hash) não entra de novo.

-- CreateIndex
CREATE INDEX `pipeline_items_tenantId_updatedAt_id_idx` ON `pipeline_items`(`tenantId`, `updatedAt`, `id`);

-- CreateIndex
CREATE INDEX `client_requests_tenantId_updatedAt_id_idx` ON `client_requests`(`tenantId`, `updatedAt`, `id`);

-- CreateIndex
CREATE INDEX `dp2_vinculos_tenantId_updatedAt_id_idx` ON `dp2_vinculos`(`tenantId`, `updatedAt`, `id`);

-- CreateIndex
CREATE INDEX `guias_tenantId_updatedAt_id_idx` ON `guias`(`tenantId`, `updatedAt`, `id`);

-- A credencial do Ops do escritório (uma por escritório).
INSERT INTO `api_keys` (`id`, `tenantId`, `name`, `hint`, `keyHash`, `scopes`, `environment`, `createdAt`, `updatedAt`)
SELECT UUID(), c.`tenantId`, 'Ops Center (chave do escritório)', 'ops_…', c.`tokenHash`, 'ops:*', 'producao', NOW(3), NOW(3)
FROM `ops_api_credentials` c
WHERE c.`tokenHash` IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM `api_keys` k WHERE k.`keyHash` = c.`tokenHash`);

-- As chaves adicionais do Ops, com o nome.
INSERT INTO `api_keys` (`id`, `tenantId`, `name`, `hint`, `keyHash`, `scopes`, `environment`, `createdAt`, `updatedAt`)
SELECT UUID(), o.`tenantId`, LEFT(CONCAT('Ops Center: ', o.`name`), 120), 'ops_…', o.`tokenHash`, 'ops:*', 'producao', NOW(3), NOW(3)
FROM `ops_api_keys` o
WHERE o.`tokenHash` IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM `api_keys` k WHERE k.`keyHash` = o.`tokenHash`);
