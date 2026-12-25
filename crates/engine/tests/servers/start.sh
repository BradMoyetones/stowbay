#!/bin/bash
mkdir -p /var/run/pure-ftpd /var/run/vsftpd/empty /run/proftpd; touch /var/log/vsftpd.log
while true; do
case "$1" in
 vsftpd) vsftpd /lab/vsftpd.conf ;;
 proftpd) proftpd -n -c /lab/proftpd.conf ;;
 pureftpd) pure-ftpd -l unix -E -A -j -Y 2 -S 2123 -p 30200:30299 -P 127.0.0.1 -L ${LIMIT:-10000:8} -C ${PERIP:-8} -c 50 -I 15 ;;
esac
echo "$1 exited with $?"; sleep 1
done
