#!/bin/bash
mkdir -p /var/run/pure-ftpd /var/run/vsftpd/empty /run/proftpd; touch /var/log/vsftpd.log
while true; do
case "$1" in
 vsftpd) vsftpd /lab/vsftpd.conf ;;
 proftpd) proftpd -n -c /lab/proftpd.conf ;;
 # A server that only accepts TLS 1.3.
 tls13) sed 's/2122/2124/; s/30100 30199/30300 30399/; s/TLSv1.2 //' /lab/proftpd.conf > /tmp/tls13.conf; proftpd -n -c /tmp/tls13.conf ;;
 # The only one that also accepts plain connections.
 pureftpd) pure-ftpd -l unix -E -A -j -Y 1 -S 2123 -p 30200:30299 -P 127.0.0.1 -L ${LIMIT:-10000:8} -C ${PERIP:-8} -c 50 -I 15 ;;
esac
echo "$1 exited with $?"; sleep 1
done
