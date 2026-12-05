-- Retirada do Chatwoot, etapa final (MIG-991, 04/12/2026): as tabelas saem do banco.
-- O código que lia e gravava nelas saiu em 02/12/2026 (MIG-967); desde então
-- nada as consulta. O backup dos dados foi feito em outra plataforma antes
-- desta migration (confirmado pelo Kauan em 04/12/2026). Irreversível.
--
-- A conversation_evaluations sai junto: era a nota das conversas do Chatwoot
-- (chave para chatwoot_conversations) e a avaliação de hoje mora em outra
-- tabela. Ficam o enum EvaluationSegment e a agent_evaluation_summaries, que
-- a avaliação nova usa.
--
-- Só DROP TABLE, das filhas para as mães: cada tabela leva as próprias chaves
-- estrangeiras, sem depender do nome delas (a produção tem drift). Nenhuma
-- tabela que fica aponta para estas.

-- DropTable
DROP TABLE IF EXISTS `conversation_evaluations`;

-- DropTable
DROP TABLE IF EXISTS `chatwoot_messages`;

-- DropTable
DROP TABLE IF EXISTS `chatwoot_conversations`;

-- DropTable
DROP TABLE IF EXISTS `chatwoot_contact_links`;

-- DropTable
DROP TABLE IF EXISTS `chatwoot_webhook_events`;

-- DropTable
DROP TABLE IF EXISTS `chatwoot_sync_runs`;

-- DropTable
DROP TABLE IF EXISTS `chatwoot_connections`;

-- DropTable
DROP TABLE IF EXISTS `chatwoot_agent_links`;

-- DropTable
DROP TABLE IF EXISTS `chatwoot_sender_roles`;
