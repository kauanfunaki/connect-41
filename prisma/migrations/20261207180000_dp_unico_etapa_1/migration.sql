-- DP único, etapa 1: um menu só (07/12/2026, MIG-1173, docs/DP-UNICO.md).
--
-- O catálogo passou as telas do DP 2 (módulos `dp2_*`) do setor `dp2` para o
-- `dp` (decisão 5 do Kauan). Esta migration garante que ninguém que hoje vê
-- uma tela do DP 2 a perca depois do deploy. Só dado, nenhuma coluna.
--
-- Aditiva e idempotente: nenhuma linha do `dp2` é apagada (isso é a etapa 5),
-- e rodar de novo não acha nada a fazer. A prévia, com as contagens, é
--   npx tsx --env-file=.env scripts/dp-unico-etapa-1.ts --previa
-- antes e depois desta migration (depois, os "a fazer" ficam em zero).
--
-- Roda ANTES do deploy (como toda migration): com o código antigo, nada muda
-- para quem é do DP 2, e quem ganhou o DP passa a ver também as telas do DP
-- atual que ficam (Admissões, Afastamentos, Horas extras, Escalas,
-- Treinamentos, Avaliações, Quadro de pessoal) — é o DP único da decisão 5.

-- 1. O setor DP onde há o DP 2 e não há o DP (escritório que apagou o DP).
-- Nasce ativo, com a ordem e a regra do RH do DP 2. Escritório sem setor
-- nenhum fica de fora: o `ensureDefaultSectors` semeia o DP na primeira visita.
INSERT INTO `sectors` (`id`, `tenantId`, `code`, `label`, `color`, `active`, `order`, `hrCompanies`, `createdAt`, `updatedAt`)
SELECT UUID(), s2.`tenantId`, 'dp', 'DP', '#7C5CBF', true, s2.`order`, s2.`hrCompanies`, NOW(3), NOW(3)
FROM `sectors` s2
WHERE s2.`code` = 'dp2'
  AND NOT EXISTS (SELECT 1 FROM `sectors` s1 WHERE s1.`tenantId` = s2.`tenantId` AND s1.`code` = 'dp');

-- 2. O DP desativado onde o DP 2 está ativo: as telas do DP 2 iriam para um
-- setor fora do seletor e sumiriam do menu. Ativa o DP.
UPDATE `sectors` s1
JOIN `sectors` s2 ON s2.`tenantId` = s1.`tenantId` AND s2.`code` = 'dp2' AND s2.`active` = true
SET s1.`active` = true, s1.`updatedAt` = NOW(3)
WHERE s1.`code` = 'dp' AND s1.`active` = false;

-- 3. "Empresas que o setor vê no RH" (MEL-1142): a regra mora no setor dono
-- das telas, que agora é o DP. Copia a do DP 2 só onde o DP não tem regra
-- (nulo = "Todas") e nenhuma tela do DP 2 já chegava ao DP — por "Também
-- em…" ou transferida para ele —, para não estreitar quem do DP já via essas
-- telas. Quem é dos dois setores soma as duas regras (`empresasDoRhServidor`).
UPDATE `sectors` s1
JOIN `sectors` s2 ON s2.`tenantId` = s1.`tenantId` AND s2.`code` = 'dp2'
SET s1.`hrCompanies` = s2.`hrCompanies`, s1.`updatedAt` = NOW(3)
WHERE s1.`code` = 'dp'
  AND s1.`hrCompanies` IS NULL
  AND s2.`hrCompanies` IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_module_sectors` l
    WHERE l.`tenantId` = s1.`tenantId` AND l.`moduleCode` LIKE 'dp2\_%' AND l.`sectorCode` = 'dp'
  )
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_modules` tm
    WHERE tm.`tenantId` = s1.`tenantId` AND tm.`moduleCode` LIKE 'dp2\_%' AND tm.`sectorCode` = 'dp'
  );

-- 4. Quem é do DP 2 ganha o DP. O `dp2` fica até a etapa 5: o que ainda é
-- dele no banco (carteira, quadros, gatilhos) segue alcançável.
INSERT INTO `user_sectors` (`userId`, `sectorCode`)
SELECT us.`userId`, 'dp'
FROM `user_sectors` us
WHERE us.`sectorCode` = 'dp2'
  AND NOT EXISTS (SELECT 1 FROM `user_sectors` u2 WHERE u2.`userId` = us.`userId` AND u2.`sectorCode` = 'dp');

-- 5. Tela do DP 2 transferida, no escritório, para o próprio `dp2`: volta ao
-- setor do catálogo (nulo), que agora é o DP — o mesmo que `setorParaGravar`
-- grava quando se escolhe o setor de origem. Antes do deploy, nulo ainda é o
-- `dp2` do catálogo antigo, então nada muda até o código novo subir.
UPDATE `tenant_modules`
SET `sectorCode` = NULL, `updatedAt` = NOW(3)
WHERE `moduleCode` LIKE 'dp2\_%' AND `sectorCode` = 'dp2';

-- 6. Outra tela transferida para o `dp2` (fora das `dp2_*`): fica com o DP 2
-- de dono e ganha o DP no "Também em…", para aparecer no menu do DP — o setor
-- ativo não é mais o DP 2 (`setorIncorporado.ts`). O dono muda na etapa 5.
INSERT INTO `tenant_module_sectors` (`id`, `tenantId`, `moduleCode`, `sectorCode`, `createdAt`)
SELECT UUID(), tm.`tenantId`, tm.`moduleCode`, 'dp', NOW(3)
FROM `tenant_modules` tm
WHERE tm.`sectorCode` = 'dp2'
  AND tm.`moduleCode` NOT LIKE 'dp2\_%'
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_module_sectors` l
    WHERE l.`tenantId` = tm.`tenantId` AND l.`moduleCode` = tm.`moduleCode` AND l.`sectorCode` = 'dp'
  );

-- 7. O "Também em…" do DP 2 (telas de outros setores ligadas ao DP 2) vale
-- também para o DP. A linha do `dp2` fica.
INSERT INTO `tenant_module_sectors` (`id`, `tenantId`, `moduleCode`, `sectorCode`, `createdAt`)
SELECT UUID(), l.`tenantId`, l.`moduleCode`, 'dp', NOW(3)
FROM `tenant_module_sectors` l
WHERE l.`sectorCode` = 'dp2'
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_module_sectors` l2
    WHERE l2.`tenantId` = l.`tenantId` AND l2.`moduleCode` = l.`moduleCode` AND l2.`sectorCode` = 'dp'
  );

-- 8. O serviço DP 2 da empresa vira também serviço DP onde a empresa não tem
-- o DP: a carteira, o responsável e a situação vão juntos. Onde a empresa já
-- tem os dois, nada muda (os responsáveis podem ser pessoas diferentes; o
-- bloco "Folha do mês" e os avisos do sino leem os dois até a etapa 5).
INSERT INTO `company_services` (`id`, `companyId`, `tenantId`, `sectorCode`, `responsibleUserId`, `startDate`, `endDate`, `status`, `createdAt`, `updatedAt`)
SELECT UUID(), cs.`companyId`, cs.`tenantId`, 'dp', cs.`responsibleUserId`, cs.`startDate`, cs.`endDate`, cs.`status`, NOW(3), NOW(3)
FROM `company_services` cs
WHERE cs.`sectorCode` = 'dp2'
  AND NOT EXISTS (SELECT 1 FROM `company_services` c2 WHERE c2.`companyId` = cs.`companyId` AND c2.`sectorCode` = 'dp');
