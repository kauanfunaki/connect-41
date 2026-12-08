-- API do Connect, fase 4 (08/12/2026, FUN-1219): os limites da API em cada plano (chamadas por minuto e por dia, chaves ativas e webhooks), em JSON. Nulo vale o padrão.
-- Rodar antes do deploy: as telas de Planos e Assinaturas leem todas as colunas de subscription_plans.

-- AlterTable
ALTER TABLE `subscription_plans` ADD COLUMN `apiLimits` JSON NULL;
