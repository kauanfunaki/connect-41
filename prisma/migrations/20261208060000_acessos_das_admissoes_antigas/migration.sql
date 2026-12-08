-- DP único: o acesso às Admissões que ficou para trás (08/12/2026, BUG-1273,
-- item 2 da varredura de .local/varredura-dp-0812.md). Só dado.
--
-- A etapa 2 (20261208010000) levou para DP › Colaboradores (`dp2_colaboradores`)
-- só o "Também em…" e a transferência do Quadro de pessoal
-- (`recrutamento_colaboradores_clientes`). O que estava nas Admissões do DP
-- antigo (`dp_colaboradores`, a tela /admissoes, que hoje leva a DP ›
-- Colaboradores) não foi copiado: o setor que gerava o link da admissão
-- digital pelo "Também em…" (o caso típico é o Recrutamento) ou para onde a
-- tela foi transferida perdeu o acesso — 404 em /admissoes e "Sem permissão
-- para gerar link de admissão." na ficha.
--
-- Aqui, o mesmo das passos 1 e 2 da etapa 2, para as Admissões:
-- - o setor entra no "Também em…" de DP › Colaboradores, com o "Ver salário"
--   desligado (o padrão da coluna `verSalario`): o salário fica "Restrito"
--   para ele (src/lib/dp2/salarioRestrito.ts);
-- - só setor que existe no escritório, que não é o DP (dono) nem o DP 2
--   (aposentado), que não é o dono de DP › Colaboradores no escritório, e só
--   onde as Admissões não estavam desligadas (a escolha do escritório vale).
--
-- Fica de fora, para o Kauan decidir (a consulta está em
-- .local/dp-unico-0812/conferir-producao.sql):
-- - os Afastamentos do DP antigo (`dp_afastamentos`) → DP › eSocial: o
--   eSocial mostra todos os eventos, inclusive a remuneração (S-1200), e não
--   tem o "Ver salário" — copiar daria ao setor mais do que ele tinha;
-- - o item 1 (as telas `dp2_*` desligadas por escritório): ligar pode
--   contrariar uma escolha do escritório.
--
-- Aditiva e idempotente: nada é apagado (as linhas de `dp_colaboradores` ficam,
-- sem efeito: o módulo não está mais no catálogo), e rodar de novo não acha
-- nada a fazer (o NOT EXISTS e o índice único de tenant_module_sectors).

-- 1. O "Também em…" das Admissões vale para DP › Colaboradores.
INSERT INTO `tenant_module_sectors` (`id`, `tenantId`, `moduleCode`, `sectorCode`, `verSalario`, `createdAt`)
SELECT UUID(), l.`tenantId`, 'dp2_colaboradores', l.`sectorCode`, false, NOW(3)
FROM `tenant_module_sectors` l
WHERE l.`moduleCode` = 'dp_colaboradores'
  AND l.`sectorCode` NOT IN ('dp', 'dp2')
  AND EXISTS (SELECT 1 FROM `sectors` s WHERE s.`tenantId` = l.`tenantId` AND s.`code` = l.`sectorCode`)
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_modules` d
    WHERE d.`tenantId` = l.`tenantId` AND d.`moduleCode` = 'dp_colaboradores' AND d.`enabled` = false
  )
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_modules` dono
    WHERE dono.`tenantId` = l.`tenantId` AND dono.`moduleCode` = 'dp2_colaboradores' AND dono.`sectorCode` = l.`sectorCode`
  )
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_module_sectors` l2
    WHERE l2.`tenantId` = l.`tenantId` AND l2.`moduleCode` = 'dp2_colaboradores' AND l2.`sectorCode` = l.`sectorCode`
  );

-- 2. As Admissões transferidas para outro setor: o setor entra no "Também em…"
-- de DP › Colaboradores. O dono fica o DP.
INSERT INTO `tenant_module_sectors` (`id`, `tenantId`, `moduleCode`, `sectorCode`, `verSalario`, `createdAt`)
SELECT UUID(), tm.`tenantId`, 'dp2_colaboradores', tm.`sectorCode`, false, NOW(3)
FROM `tenant_modules` tm
WHERE tm.`moduleCode` = 'dp_colaboradores'
  AND tm.`enabled` = true
  AND tm.`sectorCode` IS NOT NULL
  AND tm.`sectorCode` NOT IN ('dp', 'dp2')
  AND EXISTS (SELECT 1 FROM `sectors` s WHERE s.`tenantId` = tm.`tenantId` AND s.`code` = tm.`sectorCode`)
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_modules` dono
    WHERE dono.`tenantId` = tm.`tenantId` AND dono.`moduleCode` = 'dp2_colaboradores' AND dono.`sectorCode` = tm.`sectorCode`
  )
  AND NOT EXISTS (
    SELECT 1 FROM `tenant_module_sectors` l2
    WHERE l2.`tenantId` = tm.`tenantId` AND l2.`moduleCode` = 'dp2_colaboradores' AND l2.`sectorCode` = tm.`sectorCode`
  );
