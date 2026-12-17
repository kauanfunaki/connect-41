-- Rescisão do DP (17/12/2026, FUN-1277): a data em que o aviso prévio foi dado
-- (campo 25 do TRCT e a carta) e a conferência da multa com a guia do FGTS
-- Digital (a base, o que entrou nela e o valor da guia).
ALTER TABLE `dp2_rescisoes`
    ADD COLUMN `dataAviso` DATE NULL,
    ADD COLUMN `conferenciaFgts` JSON NULL;
