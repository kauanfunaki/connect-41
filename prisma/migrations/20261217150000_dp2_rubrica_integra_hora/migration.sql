-- A rubrica que integra o valor da hora (17/12/2026): entra, com o salário e
-- os adicionais de insalubridade e periculosidade, na hora da hora extra e do
-- adicional noturno (Súmula 264 do TST).
ALTER TABLE `dp2_rubricas` ADD COLUMN `integraHora` BOOLEAN NOT NULL DEFAULT false;

-- Já ligada nos proventos livres de natureza salarial habitual (Tabela 3 do
-- eSocial): gratificação de função (1201), adicional por tempo de serviço
-- (1206), gratificação por acordo ou convenção (1210) e gratificações de
-- natureza permanente (1211). Prêmios, gratificação semestral e as eventuais
-- ficam de fora; o escritório muda na rubrica.
UPDATE `dp2_rubricas`
SET `integraHora` = true
WHERE `papel` IS NULL
  AND `tipo` = 'PROVENTO'
  AND `naturezaEsocial` IN ('1201', '1206', '1210', '1211');
