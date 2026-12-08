-- DP único, etapa 5 (1 de 2): o fim do setor DP 2 (07/12/2026, MIG-1173,
-- decisão 5, docs/DP-UNICO.md). Só dado.
--
-- O que ainda aponta para o setor `dp2` passa ao `dp`, e o setor `dp2` é
-- desativado (não apagado: o `setorIncorporado.ts` continua levando o token,
-- o cookie e o endereço antigos ao DP).
--
-- Regra das colisões: onde o DP já tem a sua linha (configuração por setor:
-- ordem do menu, Geral, quadro do setor, cartões da Home, serviço da empresa),
-- vale a do DP, e a do DP 2 é apagada. Onde a linha é conteúdo (espaço,
-- quadro, etiqueta, campo customizado, abertura automática) e o DP já tem uma
-- com a mesma chave, a do DP 2 fica com o código `dp2`, sem setor ativo, para
-- ninguém perder o que está nela — a prévia lista (scripts/dp-unico-etapa-5.ts
-- --previa) para juntar à mão.
--
-- Idempotente: rodar de novo não acha nada a fazer. Roda ANTES do deploy da
-- etapa 5, como toda migration; a de apagar as tabelas do DP atual
-- (20261208013000) vem depois.

-- 1. Configuração por setor: vale a do DP; a do DP 2 passa só onde o DP não tem.
UPDATE IGNORE `sector_menu_orders` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `sector_menu_orders` WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `sector_menu_views` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `sector_menu_views` WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `sector_task_views` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `sector_task_views` WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `sector_agenda_views` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `sector_agenda_views` WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `sector_home_cards` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `sector_home_cards` WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `user_home_cards` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `user_home_cards` WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `quadros_bloqueados_por_setor` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `quadros_bloqueados_por_setor` WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `helpdesk_requester_sectors` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `helpdesk_requester_sectors` WHERE `sectorCode` = 'dp2';

-- 2. Módulos: a tela transferida para o `dp2` passa ao DP; o "Também em…" do
-- DP 2 (copiado para o DP na etapa 1) sai.
UPDATE `tenant_modules` SET `sectorCode` = 'dp', `updatedAt` = NOW(3) WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `tenant_module_sectors` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `tenant_module_sectors` WHERE `sectorCode` = 'dp2';

-- 3. Serviço da empresa: o do DP 2 vira o do DP onde a empresa não tem o DP
-- (a etapa 1 já copiou; aqui só sobra o de quem tinha os dois). Fica o do DP.
UPDATE IGNORE `company_services` SET `sectorCode` = 'dp', `updatedAt` = NOW(3) WHERE `sectorCode` = 'dp2';
DELETE FROM `company_services` WHERE `sectorCode` = 'dp2';

-- 4. Pessoas: quem era do DP 2 já é do DP (etapa 1); a linha do DP 2 sai.
UPDATE IGNORE `user_sectors` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
DELETE FROM `user_sectors` WHERE `sectorCode` = 'dp2';
UPDATE `users` SET `originSectorCode` = 'dp' WHERE `originSectorCode` = 'dp2';

-- 5. Conteúdo do setor: passa ao DP; com a mesma chave no DP, fica no `dp2`.
UPDATE IGNORE `spaces` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `pipelines` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `tags` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `custom_fields` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE IGNORE `aberturas_automaticas` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `modelos_de_tarefa` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `gatilhos_do_quadro` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `recurring_obligations` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `modelos_de_obrigacao` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `meetings` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `agenda_registros` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `manual_documents` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `bpo_credentials` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `drive_folders` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `drive_template_folders` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `flow_folders` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `vagas` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `assessment_links` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `assessment_templates` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `client_requests` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `client_announcements` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `service_request_subjects` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `service_requests` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `handoffs` SET `fromSector` = 'dp' WHERE `fromSector` = 'dp2';
UPDATE IGNORE `handoff_sectors` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `helpdesk_tickets` SET `requesterSectorCode` = 'dp' WHERE `requesterSectorCode` = 'dp2';
UPDATE `helpdesk_tickets` SET `handlingSectorCode` = 'dp' WHERE `handlingSectorCode` = 'dp2';
UPDATE IGNORE `helpdesk_ticket_sectors` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `helpdesk_historic_cases` SET `requesterSector` = 'dp' WHERE `requesterSector` = 'dp2';
UPDATE `agent_proposals` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `atendimento_ciclos` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `atendimento_ciclos` SET `ceciSectorCode` = 'dp' WHERE `ceciSectorCode` = 'dp2';
UPDATE `atendimento_ciclos` SET `triagemSectorCode` = 'dp' WHERE `triagemSectorCode` = 'dp2';
UPDATE `atendimento_mensagens_padrao` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';
UPDATE `atendimento_movimentos` SET `deSector` = 'dp' WHERE `deSector` = 'dp2';
UPDATE `atendimento_movimentos` SET `paraSector` = 'dp' WHERE `paraSector` = 'dp2';
UPDATE `atendimento_pedidos` SET `deSector` = 'dp' WHERE `deSector` = 'dp2';
UPDATE `atendimento_pedidos` SET `paraSector` = 'dp' WHERE `paraSector` = 'dp2';
UPDATE `atendimento_pedidos` SET `setorAprovado` = 'dp' WHERE `setorAprovado` = 'dp2';
UPDATE `academia_resultados` SET `sectorCode` = 'dp' WHERE `sectorCode` = 'dp2';

-- 6. O setor DP 2 sai do seletor (não é apagado: o código e o histórico ficam).
UPDATE `sectors` SET `active` = false, `updatedAt` = NOW(3) WHERE `code` = 'dp2' AND `active` = true;
