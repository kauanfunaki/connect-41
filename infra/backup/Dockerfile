# Serviço de backup do Connect 41 — roda à parte, no mesmo projeto do EasyPanel.
#
# O que faz (ver docs/BACKUP.md):
#   - todo dia: dump lógico do MySQL (mysqldump --single-transaction) e cópia
#     dos volumes de arquivos, para um repositório restic no Cloudflare R2
#     (cifrado, com deduplicação e retenção diária/semanal/mensal);
#   - todo mês: restaura o último dump num MySQL temporário dentro deste
#     container e confere as contagens (teste de restauração);
#   - avisa por um "ping" (Healthchecks/Uptime Kuma) quando dá certo, quando
#     falha e, pelo silêncio, quando o serviço parou.
#
# Base: a imagem oficial do MySQL, na MESMA versão da produção — traz o
# mysqldump do mesmo servidor (sem surpresa de autenticação ou de sintaxe) e o
# mysqld usado no teste de restauração. Confira com SELECT VERSION() e ajuste.
ARG MYSQL_VERSION=9.7
ARG RESTIC_VERSION=0.18.0

FROM restic/restic:${RESTIC_VERSION} AS restic

FROM mysql:${MYSQL_VERSION}
# restic é um binário estático em Go: basta copiar.
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
# curl é para o ping de aviso; a imagem slim às vezes já traz o curl-minimal.
RUN command -v curl >/dev/null || (microdnf install -y curl-minimal && microdnf clean all)
COPY backup.sh restaurar-teste.sh agendar.sh comum.sh /opt/backup/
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
