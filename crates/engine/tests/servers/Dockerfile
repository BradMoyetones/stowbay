FROM debian:trixie-slim AS base
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends openssl procps ca-certificates >/dev/null 2>&1 \
 && useradd -m -s /bin/bash demo && echo 'demo:demo1234' | chpasswd \
 && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=server1.hosting.example" -keyout /etc/ssl/ftp.key -out /etc/ssl/ftp.pem 2>/dev/null \
 && mkdir -p /etc/ssl/private && cat /etc/ssl/ftp.key /etc/ssl/ftp.pem > /etc/ssl/private/pure-ftpd.pem && chmod 600 /etc/ssl/private/pure-ftpd.pem /etc/ssl/ftp.key \
 && mkdir -p /home/demo/many /home/demo/site && (cd /home/demo/many && seq -f 'file%05g.txt' 1 12000 | xargs touch) \
 && (cd /home/demo/site && for i in $(seq 1 200); do head -c 4096 /dev/urandom > f$i.bin; done) && ln -s site /home/demo/www && ln -s .htaccess /home/demo/config && touch /home/demo/.htaccess \
 && mkdir '/home/demo/raro [1] *' && echo hola > "/home/demo/raro [1] */$(printf 'men\372.txt')" && chown -hR demo:demo /home/demo
RUN mkdir /home/demo/locked && ln -s ../site /home/demo/locked/link
COPY vsftpd.conf proftpd.conf start.sh /lab/
RUN sed -i 's/\r$//' /lab/* && chmod +x /lab/start.sh
CMD ["/lab/start.sh"]
FROM base AS vsftpd
RUN DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends vsftpd >/dev/null 2>&1; mkdir -p /var/run/vsftpd/empty; which vsftpd
FROM base AS proftpd
RUN DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends proftpd-core proftpd-mod-crypto >/dev/null 2>&1; mkdir -p /run/proftpd; which proftpd
FROM base AS pureftpd
RUN DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends pure-ftpd >/dev/null 2>&1; which pure-ftpd
