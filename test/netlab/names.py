"""The name service of test/netlab/lab.mjs. usage: names.py <address> <name>...   All names lead to that address, every other name has none."""
import socket, sys

address, known = sys.argv[1], {n.lower() for n in sys.argv[2:]}
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
s.bind((address, 53))
print('ready', flush=True)
while True:
    q, who = s.recvfrom(2048)
    at, labels = 12, []
    while q[at]:
        labels.append(q[at + 1:at + 1 + q[at]].decode('latin1').lower())
        at += 1 + q[at]
    end, name, kind = at + 5, '.'.join(labels), q[at + 1:at + 3]
    hit = name in known
    yes = hit and kind == b'\0\1'
    answer = b'\xc0\x0c\0\1\0\1\0\0\0\x3c\0\4' + socket.inet_aton(address) if yes else b''
    s.sendto(q[:2] + (b'\x81\x80' if hit else b'\x81\x83') + b'\0\1' + (b'\0\1' if yes else b'\0\0') + b'\0\0\0\0' + q[12:end] + answer, who)
