# Reduce una foto HDR (Radiance .hdr, RLE) a la mitad de lado, promediando en luz lineal.
# Uso: python3 scripts/hdr-reducir.py public/env/studio_small_09-1k.hdr public/env/studio_small_09-512.hdr
# (la de 1k se baja de https://polyhaven.com/a/studio_small_09, CC0)
import numpy as np, re, sys
def read_hdr(path):
    data = open(path,'rb').read()
    i = 0
    header = []
    while True:
        j = data.index(b'\n', i); line = data[i:j]; i = j+1
        if line == b'': break
        header.append(line)
    j = data.index(b'\n', i); res = data[i:j].decode(); i = j+1
    m = re.match(r'-Y (\d+) \+X (\d+)', res); h, w = int(m.group(1)), int(m.group(2))
    out = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        assert data[i] == 2 and data[i+1] == 2, "no RLE"
        i += 4
        for c in range(4):
            x = 0
            while x < w:
                n = data[i]; i += 1
                if n > 128:
                    n -= 128; out[y, x:x+n, c] = data[i]; i += 1
                else:
                    out[y, x:x+n, c] = np.frombuffer(data[i:i+n], np.uint8); i += n
                x += n
    e = out[..., 3].astype(np.float64)
    f = np.where(e > 0, np.ldexp(1.0, (e - 136).astype(int)), 0.0)
    rgb = out[..., :3].astype(np.float64) * f[..., None]
    # como lo lee three: byte * 2^(e - 136)
    return rgb, header
def write_hdr(path, rgb, header):
    h, w, _ = rgb.shape
    mx = rgb.max(axis=2)
    mant, ex = np.frexp(mx)
    scale = np.where(mx > 1e-32, mant * 256.0 / np.maximum(mx, 1e-38), 0)
    rgbe = np.zeros((h, w, 4), np.uint8)
    rgbe[..., :3] = np.clip(rgb * scale[..., None] + 0.5, 0, 255).astype(np.uint8)
    rgbe[..., 3] = np.where(mx > 1e-32, ex + 128, 0).astype(np.uint8)
    buf = bytearray()
    for line in header: buf += line + b'\n'
    buf += b'\n' + f'-Y {h} +X {w}\n'.encode()
    for y in range(h):
        buf += bytes([2, 2, w >> 8, w & 255])
        for c in range(4):
            row = rgbe[y, :, c]; x = 0
            while x < w:
                # una corrida de bytes iguales
                r = 1
                while x + r < w and r < 127 and row[x + r] == row[x]: r += 1
                if r >= 3:
                    buf += bytes([128 + r, row[x]]); x += r; continue
                # literal hasta la próxima corrida de 3
                s = x; n = 0
                while x < w and n < 128:
                    if x + 2 < w and row[x] == row[x+1] == row[x+2]: break
                    x += 1; n += 1
                buf += bytes([n]) + bytes(row[s:s+n])
    open(path, 'wb').write(buf)

if __name__ == '__main__':
    rgb, header = read_hdr(sys.argv[1])
    h, w, _ = rgb.shape
    small = rgb.reshape(h // 2, 2, w // 2, 2, 3).mean(axis=(1, 3))
    write_hdr(sys.argv[2], small, header)
    print(small.shape, 'media antes', rgb.mean(axis=(0, 1)), 'después', read_hdr(sys.argv[2])[0].mean(axis=(0, 1)))
