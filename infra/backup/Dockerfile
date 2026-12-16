# Serviço de backup do Connect 41 — roda à parte, no mesmo projeto do EasyPanel.
#
# O que faz (ver docs/BACKUP.md):
#   - todo dia: dump lógico do MySQL (mysqldump --single-transaction) e cópia
#     dos volumes de arquivos, para um repositório restic no Cloudflare R2
#     (cifrado, com deduplicação e retenção diária/semanal/mensal);
#   - todo mês: restaura o último dump num MySQL temporário dentro deste
#     container e confere as contagens (teste de restauração);
#   - todo dia, se ligada: cópia do bucket dos Arquivos (R2) para o bucket de
#     cópia, com o rclone, guardando o que sai em apagados/<data>;
#   - todo dia, se ligada: a mesma cópia para o bucket dos XMLs do SPED, depois
#     do backup e em segundo plano;
#   - todo dia, se ligado: backup do banco do SPED num repositório só dele;
#   - avisa por um "ping" (Healthchecks/Uptime Kuma) quando dá certo, quando
#     falha e, pelo silêncio, quando o serviço parou.
#
# Base: a imagem oficial do MySQL, na MESMA versão da produção — traz o
# mysqldump do mesmo servidor (sem surpresa de autenticação ou de sintaxe) e o
# mysqld usado no teste de restauração. Confira com SELECT VERSION() e ajuste.
ARG MYSQL_VERSION=9.7
ARG RESTIC_VERSION=0.18.0
ARG RCLONE_VERSION=1.71

FROM restic/restic:${RESTIC_VERSION} AS restic
FROM rclone/rclone:${RCLONE_VERSION} AS rclone

FROM mysql:${MYSQL_VERSION}
# restic é um binário estático em Go: basta copiar.
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
# rclone também é binário estático em Go (cópia do bucket dos Arquivos).
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
# zstd abre o XML de amostra no teste do banco do SPED.
RUN command -v zstd >/dev/null || (microdnf install -y zstd && microdnf clean all)
# curl é para o ping de aviso; a imagem slim às vezes já traz o curl-minimal.
RUN command -v curl >/dev/null || (microdnf install -y curl-minimal && microdnf clean all)
COPY backup.sh restaurar-teste.sh agendar.sh comum.sh copiar-arquivos.sh copiar-sped.sh \
  comum-sped-banco.sh backup-sped-banco.sh restaurar-sped-banco.sh /opt/backup/
RUN chmod 0755 /opt/backup/*.sh

# Nada de segredo na imagem: tudo vem do ambiente do serviço no EasyPanel.
ENV HORA_DO_BACKUP=03:15 \
    DIA_DO_TESTE_DE_RESTAURACAO=1 \
    MYSQL_PORT=3306 \
    MYSQL_DATABASE=connect41 \
    AWS_DEFAULT_REGION=auto \
    RESTIC_CACHE_DIR=/var/cache/restic

# Sem root (Trivy DS-0002): roda com o usuário mysql da própria imagem, dono do
# cache do restic. Os volumes montados só para leitura precisam ser legíveis
# por ele (os arquivos do Connect nascem 644, e as pastas, 755).
RUN mkdir -p /var/cache/restic && chown mysql:mysql /var/cache/restic
USER mysql

# O ENTRYPOINT da imagem do MySQL subiria um servidor; aqui o processo é o agendador.
ENTRYPOINT ["/opt/backup/agendar.sh"]
