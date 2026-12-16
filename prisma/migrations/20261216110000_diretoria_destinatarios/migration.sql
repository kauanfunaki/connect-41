-- Quem da diretoria recebe cada aviso, e quem já recebeu (16/12/2026, MEL-1370).
-- Nulo em destinatarios = todos: os avisos de antes continuam indo para todos.

-- AlterTable
ALTER TABLE `avisos_para_diretoria` ADD COLUMN `destinatarios` JSON NULL,
    ADD COLUMN `resumidoPara` JSON NULL;
