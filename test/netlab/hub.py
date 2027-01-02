"""The internet of test/netlab/lab.mjs: a switch in user space with one cable to every router. Each cable has its own delay, jitter and loss and can be
pulled. Needs root. usage: hub.py <namespace>:<interface> ...   then on stdin lines "<namespace> <delay ms> <jitter ms> <loss 0..1>"; loss 1 is a pulled cable.
(The kernel can do this itself with sch_netem, but the kernels of cloud containers come without it.)"""
import fcntl, heapq, os, random, selectors, struct, subprocess, sys, time

TUNSETIFF, TAP, NO_PI = 0x400454ca, 2, 0x1000
cables, where = {}, {}
sel = selectors.DefaultSelector()
for n, place in enumerate(sys.argv[1:]):
    ns, dev = place.split(':')
    fd = os.open('/dev/net/tun', os.O_RDWR | os.O_NONBLOCK)
    tmp = f'hub{os.getpid() % 10000}x{n}'
    fcntl.ioctl(fd, TUNSETIFF, struct.pack('16sH', tmp.encode(), TAP | NO_PI))
    subprocess.run(['ip', 'link', 'set', tmp, 'netns', ns, 'name', dev], check=True)
    cables[ns] = dict(fd=fd, delay=0, jitter=0, loss=0, last=0)
    sel.register(fd, selectors.EVENT_READ, ns)
sel.register(0, selectors.EVENT_READ, None)
print('ready', flush=True)

queue, count, rest = [], 0, b''
def send(to, frame, came):
    """A frame suffers on both cables; those of one cable stay in order, as they do nearly always."""
    global count
    a, b = cables[came], cables[to]
    if random.random() < a['loss'] or random.random() < b['loss']:
        return
    wait = sum(c['delay'] + random.random() * c['jitter'] for c in (a, b)) / 1000
    due = max(time.monotonic() + wait, b['last'])
    b['last'] = due
    count += 1
    heapq.heappush(queue, (due, count, to, frame))

while True:
    wait = max(0, queue[0][0] - time.monotonic()) if queue else None
    for key, _ in sel.select(wait):
        if key.data is None:
            data = os.read(0, 4096)
            if not data:
                sys.exit()
            *lines, rest = (rest + data).split(b'\n')
            for line in lines:
                ns, delay, jitter, loss = line.decode().split()
                cables[ns].update(delay=float(delay), jitter=float(jitter), loss=float(loss))
            continue
        for _ in range(64):
            try:
                frame = os.read(key.fd, 2048)
            except BlockingIOError:
                break
            where[frame[6:12]] = key.data
            to = where.get(frame[:6])
            for ns in ([to] if to else cables):
                if ns != key.data:
                    send(ns, frame, key.data)
    now = time.monotonic()
    while queue and queue[0][0] <= now:
        _, _, to, frame = heapq.heappop(queue)
        try:
            os.write(cables[to]['fd'], frame)
        except OSError:
            pass
