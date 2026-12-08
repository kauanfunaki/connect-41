-- DP único, etapa 5 (2 de 2): apaga as tabelas do DP atual (07/12/2026,
-- MIG-1173, decisão 4, docs/DP-UNICO.md).
--
-- SEM BACKUP, por decisão do Kauan (07/12/2026, noite): o DP atual não teve
-- uso real — só dado fictício de teste. Apagado não volta.
--
-- É a ÚLTIMA migration do DP único: roda depois do deploy das etapas 2 a 4 (e
-- da carga do VR/VA da etapa 3, se for usar), quando nada mais lê estas
-- tabelas (conferido por grep e pelo `npx vitest run` inteiro no PR). Quem
-- roda é o Kauan, com `npx prisma migrate deploy`.
--
-- Caem (12): salary_changes, vacations, absences, terminations,
-- termination_checks, tenant_rescisao_configs, company_rescisao_configs,
-- payroll_competencies, payroll_entries, benefit_catalogs,
-- benefit_assignments, exames_admissionais; e a coluna
-- dp2_rescisoes.terminationId (a ligação com o desligamento do DP atual).
--
-- Ficam (decisão 3 e o que o DP único usa): as de Treinamentos (trainings,
-- training_classes, training_participants), Avaliações (competencies,
-- evaluation_cycles, evaluations, evaluation_scores), Escalas (work_shifts,
-- schedule_entries), as horas extras (overtime_entries — a aprovação da etapa
-- 3) e os links da admissão digital (admissao_links).
--
-- As filhas antes das mães; IF EXISTS deixa rodar de novo sem erro. Apagar a
-- tabela apaga as chaves estrangeiras dela (nenhuma outra tabela aponta para
-- estas).

DROP TABLE IF EXISTS `termination_checks`;
DROP TABLE IF EXISTS `terminations`;
DROP TABLE IF EXISTS `payroll_entries`;
DROP TABLE IF EXISTS `payroll_competencies`;
DROP TABLE IF EXISTS `benefit_assignments`;
DROP TABLE IF EXISTS `benefit_catalogs`;
DROP TABLE IF EXISTS `salary_changes`;
DROP TABLE IF EXISTS `vacations`;
DROP TABLE IF EXISTS `absences`;
DROP TABLE IF EXISTS `exames_admissionais`;
DROP TABLE IF EXISTS `tenant_rescisao_configs`;
DROP TABLE IF EXISTS `company_rescisao_configs`;

-- O MySQL não aceita DROP COLUMN IF EXISTS (só o MariaDB): a coluna sai pelo
-- information_schema, só se existir (corrigido em 08/12, depois do P3018 no deploy).
SET @c41_sql := (SELECT IF(COUNT(*) > 0, 'ALTER TABLE `dp2_rescisoes` DROP COLUMN `terminationId`', 'DO 0') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'dp2_rescisoes' AND COLUMN_NAME = 'terminationId');
PREPARE c41_stmt FROM @c41_sql;
EXECUTE c41_stmt;
DEALLOCATE PREPARE c41_stmt;
