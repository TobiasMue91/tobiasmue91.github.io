/* A QR code for saves/: qrCode('text', '0123') returns rows of 0 and 1, without the white border: the text in byte mode and after it, if given, digits, which take
   3.3 bits each instead of 8. Error correction L (a clean screen needs no more), versions 1 to 40, null if it does not fit. The encoder of tools/everything_converter.html, cut down to that. Test: npm run test:saves reads its codes back. */
window.qrCode = (() => {
    const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
    for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
    const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0;
    // per version: all codewords, check codewords in a block, blocks (ISO/IEC 18004, tables 1 and 9, level L)
    const TOTAL = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346, 404, 466, 532, 581, 655, 733, 815, 901, 991, 1085, 1156, 1258, 1364, 1474, 1588, 1706, 1828, 1921, 2051, 2185, 2323, 2465, 2611, 2761, 2876, 3034, 3196, 3362, 3532, 3706];
    const CHECK = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
    const BLOCKS = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];
    const ALIGN = [[], [18], [22], [26], [30], [34], [22, 38], [24, 42], [26, 46], [28, 50], [30, 54], [32, 58], [34, 62], [26, 46, 66], [26, 48, 70], [26, 50, 74], [30, 54, 78], [30, 56, 82], [30, 58, 86], [34, 62, 90],
        [28, 50, 72, 94], [26, 50, 74, 98], [30, 54, 78, 102], [28, 54, 80, 106], [32, 58, 84, 110], [30, 58, 86, 114], [34, 62, 90, 118], [26, 50, 74, 98, 122], [30, 54, 78, 102, 126], [26, 52, 78, 104, 130], [30, 56, 82, 108, 134],
        [34, 60, 86, 112, 138], [30, 58, 86, 114, 142], [34, 62, 90, 118, 146], [30, 54, 78, 102, 126, 150], [24, 50, 76, 102, 128, 154], [28, 54, 80, 106, 132, 158], [32, 58, 84, 110, 136, 162], [26, 54, 82, 110, 138, 166], [30, 58, 86, 114, 142, 170]];
    const room = v => TOTAL[v - 1] - CHECK[v - 1] * BLOCKS[v - 1];
    const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];

    function checks(data, n) {
        let gen = [1];
        for (let i = 0; i < n; i++) { const next = Array(gen.length + 1).fill(0); gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); }); gen = next; }
        const res = new Uint8Array(n);
        for (const b of data) { const f = b ^ res[0]; res.copyWithin(0, 1); res[n - 1] = 0; for (let j = 0; j < n; j++) res[j] ^= mul(gen[j + 1], f); }
        return res;
    }

    function codewords(bits, v) {
        const data = [], out = [], full = room(v) * 8;
        bits = [...bits, ...Array(Math.min(4, full - bits.length)).fill(0)];
        for (let i = 0; i < bits.length; i += 8) { let x = 0; for (let k = 0; k < 8; k++) x = x << 1 | (bits[i + k] || 0); data.push(x); }
        for (let i = 0; data.length < room(v); i++) data.push(i % 2 ? 0x11 : 0xec);
        const n = BLOCKS[v - 1], ec = CHECK[v - 1], long = TOTAL[v - 1] % n, len = Math.floor(TOTAL[v - 1] / n) - ec, blocks = [];
        for (let i = 0, at = 0; i < n; i++) { const l = len + (i >= n - long ? 1 : 0); blocks.push(data.slice(at, at += l)); }
        for (let i = 0; i <= len; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
        const tails = blocks.map(b => checks(b, ec));
        for (let i = 0; i < ec; i++) for (const t of tails) out.push(t[i]);
        return out;
    }

    function frame(v) {      // -1 free, 2 kept for format and version
        const n = v * 4 + 17, m = Array.from({length: n}, () => new Int8Array(n).fill(-1));
        for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
            if (m[r0 + r] === undefined || m[r0 + r][c0 + c] === undefined) continue;
            const d = Math.max(Math.abs(r - 3), Math.abs(c - 3));
            m[r0 + r][c0 + c] = d === 3 || d < 2 ? 1 : 0;
        }
        for (let i = 8; i < n - 8; i++) m[6][i] = m[i][6] = 1 - i % 2;
        const pos = v > 1 ? [6, ...ALIGN[v - 1]] : [];
        for (const r of pos) for (const c of pos) {
            if (r < 9 && c < 9 || r < 9 && c >= n - 9 || r >= n - 9 && c < 9) continue;
            for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) m[r + y][c + x] = Math.max(Math.abs(y), Math.abs(x)) === 1 ? 0 : 1;
        }
        m[n - 8][8] = 1;
        const hold = (r, c) => { if (m[r][c] === -1) m[r][c] = 2; };
        for (let i = 0; i < 9; i++) { hold(8, i); hold(i, 8); if (i < 8) { hold(8, n - 1 - i); hold(n - 1 - i, 8); } }
        if (v > 6) for (let i = 0; i < 18; i++) { const r = Math.floor(i / 3), c = i % 3 + n - 11; m[r][c] = m[c][r] = 2; }
        return m;
    }

    function labels(m, mask, v) {
        const n = m.length;
        let f = (8 | mask) << 10;
        for (let i = 14; i > 9; i--) if (f >> i & 1) f ^= 0x537 << i - 10;
        f = ((8 | mask) << 10 | f) ^ 0x5412;
        for (let i = 0; i < 15; i++) {
            const b = f >> i & 1;
            m[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = b;
            m[8][i < 8 ? n - 1 - i : i < 9 ? 7 : 14 - i] = b;
        }
        m[n - 8][8] = 1;
        if (v < 7) return;
        let w = v << 12;
        for (let i = 17; i > 11; i--) if (w >> i & 1) w ^= 0x1f25 << i - 12;
        w |= v << 12;
        for (let i = 0; i < 18; i++) { const r = Math.floor(i / 3), c = i % 3 + n - 11; m[r][c] = m[c][r] = w >> i & 1; }
    }

    function ugly(m) {
        const n = m.length;
        let score = 0, dark = 0;
        for (const at of [(a, b) => m[a][b], (a, b) => m[b][a]]) for (let a = 0; a < n; a++) {
            let run = 0, last = -1, bits = 0;
            for (let b = 0; b < n; b++) {
                const x = at(a, b);
                run = x === last ? run + 1 : 1; last = x;
                if (run === 5) score += 3; else if (run > 5) score++;
                bits = (bits << 1 | x) & 0x7ff;
                if (b > 9 && (bits === 0x5d0 || bits === 0x05d)) score += 40;
            }
        }
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const x = m[r][c]; dark += x; if (r && c && x === m[r - 1][c] && x === m[r][c - 1] && x === m[r - 1][c - 1]) score += 3; }
        return score + Math.floor(Math.abs(dark * 100 / n / n - 50) / 5) * 10;
    }

    return (text, digits = '') => {
        const bytes = new TextEncoder().encode(text), most = 4 + 16 + 8 * bytes.length + (digits ? 4 + 14 + Math.ceil(digits.length * 10 / 3) : 0);
        const lengths = v => [v > 9 ? 16 : 8, v > 26 ? 14 : v > 9 ? 12 : 10];
        const size = v => most - (v > 9 ? 0 : 8) - (digits ? 14 - lengths(v)[1] : 0);
        let v = 1;
        while (v <= 40 && room(v) * 8 < size(v)) v++;
        if (v > 40) return null;
        const bits = [], push = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); }, [a, b] = lengths(v);
        push(4, 4); push(bytes.length, a);
        for (const x of bytes) push(x, 8);
        if (digits) { push(1, 4); push(digits.length, b); for (let i = 0; i < digits.length; i += 3) { const d = digits.slice(i, i + 3); push(+d, [0, 4, 7, 10][d.length]); } }
        const free = frame(v), n = free.length, plain = free.map(r => Int8Array.from(r)), words = codewords(bits, v);
        for (let right = n - 1, i = 0, up = true; right > 0; right -= 2, up = !up) {
            if (right === 6) right--;
            for (let k = 0; k < n; k++) for (const c of [right, right - 1]) { const r = up ? n - 1 - k : k; if (free[r][c] === -1) { plain[r][c] = i < words.length * 8 ? words[i >> 3] >> 7 - i % 8 & 1 : 0; i++; } }
        }
        let best = null, least = Infinity;
        MASKS.forEach((off, k) => {
            const m = plain.map((row, r) => row.map((x, c) => free[r][c] === -1 && !off(r, c) ? 1 - x : x));
            labels(m, k, v);
            const u = ugly(m);
            if (u < least) { least = u; best = m; }
        });
        return best;
    };
})();
