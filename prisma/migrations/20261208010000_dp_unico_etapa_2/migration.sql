-- DP único, etapa 2: o ciclo num sentido só (07/12/2026, MIG-1173, docs/DP-UNICO.md).
--
-- O Quadro de pessoal (`recrutamento_colaboradores_clientes`) saiu do catálogo:
-- juntou-se aos Colaboradores do DP (`dp2_colaboradores`), a lista única da
-- decisão 1, e o módulo da equipe (`MODULO_DA_EQUIPE`, quem vê a equipe do
-- escritório) passou a ser o dos Colaboradores do DP. Esta migration leva para
-- a tela nova quem chegava à tela antiga por outro setor — o Recrutamento pelo
-- "Também em…" (ponto 6 do MIG-1173), ou o setor para onde o Quadro foi
-- transferido —, para ninguém perder a lista nem a equipe. Só dado.
--
-- Aditiva e idempotente: nada é apagado (as linhas do Quadro ficam, sem
-- efeito: o módulo não está mais no catálogo), e rodar de novo não acha nada
-- a fazer. A prévia é
--   npx tsx --env-file=.env scripts/dp-unico-etapa-2.ts --previa
-- antes e depois desta migration (depois, os "a fazer" ficam em zero).
--
-- As telas do DP 2 passaram a nascer ligadas no catálogo (`defaultEnabled`):
-- escritório sem linha em `tenant_modules` para elas passa a vê-las no menu do
-- DP. Nada disso precisa de linha aqui; quem desligou uma tela à mão continua
-- com ela desligada.

-- 1. O "Também em…" do Quadro vale para os Colaboradores do DP. O DP é o dono
-- da tela nova e não entra.
INSERT INTO `tenant_module_sectors` (`id`, `tenantId`, `moduleCode`, `sectorCode`, `createdAt`)
SELECT UUID(), l.`tenantId`, 'dp2_colaboradores', l.`sectorCode`, NOW(3)
FROM `tenant_module_sectors` l
WHERE l.`moduleCode` = 'recrutamento_colaboradores_clientes'
  AND l.`sectorCode` <> 'dp'
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_module_sectors` l2
    WHERE l2.`tenantId` = l.`tenantId` AND l2.`moduleCode` = 'dp2_colaboradores' AND l2.`sectorCode` = l.`sectorCode`
  );

-- 2. Quadro transferido para outro setor (fora do DP e do DP 2) no escritório:
-- o setor entra no "Também em…" dos Colaboradores do DP. O dono fica o DP.
INSERT INTO `tenant_module_sectors` (`id`, `tenantId`, `moduleCode`, `sectorCode`, `createdAt`)
SELECT UUID(), tm.`tenantId`, 'dp2_colaboradores', tm.`sectorCode`, NOW(3)
FROM `tenant_modules` tm
WHERE tm.`moduleCode` = 'recrutamento_colaboradores_clientes'
  AND tm.`sectorCode` IS NOT NULL
  AND tm.`sectorCode` NOT IN ('dp', 'dp2')
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_module_sectors` l2
    WHERE l2.`tenantId` = tm.`tenantId` AND l2.`moduleCode` = 'dp2_colaboradores' AND l2.`sectorCode` = tm.`sectorCode`
  );

-- 3. A rescisão gravada antes desta etapa não gravou o desligamento na ficha
-- (decisão 2: a rescisão grava). Onde a ficha está sem data de desligamento,
-- grava a da rescisão e a situação "Desligado". Ficha com data (lançada à mão
-- ou pelo DP atual) fica como está — a prévia mostra as que divergem.
UPDATE `people` p
JOIN `dp2_rescisoes` r ON r.`personId` = p.`id` AND r.`tenantId` = p.`tenantId`
SET p.`dismissalDate` = r.`desligamento`, p.`employmentStatus` = 'DESLIGADO', p.`updatedAt` = NOW(3)
WHERE p.`dismissalDate` IS NULL;
