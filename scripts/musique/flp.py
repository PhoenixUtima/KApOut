import struct, sys
def lire(path):
    b = open(path,'rb').read()
    assert b[:4]==b'FLhd'
    hl = struct.unpack('<I', b[4:8])[0]
    fmt, nch, ppq = struct.unpack('<hHH', b[8:14])
    i = 8+hl; assert b[i:i+4]==b'FLdt'; i += 8
    ev = []
    while i < len(b):
        id = b[i]; i += 1
        if id < 64: d = b[i:i+1]; i += 1
        elif id < 128: d = b[i:i+2]; i += 2
        elif id < 192: d = b[i:i+4]; i += 4
        else:
            n = 0; s = 0
            while True:
                x = b[i]; i += 1; n |= (x & 0x7f) << s; s += 7
                if not x & 0x80: break
            d = b[i:i+n]; i += n
        ev.append([id, d])
    return {'fmt':fmt,'nch':nch,'ppq':ppq,'hd':b[8:8+hl],'ev':ev}
def varint(n):
    o = bytearray()
    while True:
        x = n & 0x7f; n >>= 7
        if n: o.append(x|0x80)
        else: o.append(x); return bytes(o)
def ecrire(p, path):
    corps = bytearray()
    for id, d in p['ev']:
        corps.append(id)
        if id >= 192: corps += varint(len(d))
        corps += d
    hd = p['hd']
    open(path,'wb').write(b'FLhd'+struct.pack('<I',len(hd))+hd+b'FLdt'+struct.pack('<I',len(corps))+bytes(corps))
def txt(d):
    try: return d.decode('utf-16-le').rstrip('\0')
    except: return d[:40]
if __name__ == '__main__':
    p = lire(sys.argv[1]); from collections import Counter
    print('ppq', p['ppq'], 'nch', p['nch'])
    c = Counter(e[0] for e in p['ev']); print(sorted(c.items()))
    for id, d in p['ev']:
        if id == 64: print('--chan', struct.unpack('<H', d)[0])
        elif id == 65: print('--pat', struct.unpack('<H', d)[0])
        elif id in (192, 193, 196, 201, 203, 199): print('  ', id, txt(d))
        elif id == 156: print('  tempo', struct.unpack('<I', d)[0]/1000)
        elif id == 224: print('  notes', len(d), len(d)/24)
        elif id == 233: print('  playlist', len(d))
        elif id == 21: print('  chantype', d[0])

TPL = "C:/Program Files/Image-Line/FL Studio 2025/Data/Templates/Advanced/"
def note(pos, ch, length, key, vel=100, pan=64):
    return struct.pack('<IHHIHHBBBBBBBB', int(pos), 16384, ch, max(1,int(length)), key, 0, 120, 0, 64, 0, pan, max(1,min(127,int(vel))), 128, 128)
def item(pos, pat, length, track, uid):
    tpl = bytes.fromhex('000000000050075000060000db0100007800400040648080ffffffffffffffff0c0c0000000000000000000000000000000000000000803f0000000000000000000000000000f03f0000000000000000')
    b = bytearray(tpl)
    struct.pack_into('<IHHIH', b, 0, int(pos), 20480, 20480+pat, int(length), 499-track)
    struct.pack_into('<I', b, 32, uid)
    return bytes(b)
def construire(modele, sortie, patterns, items, tempo=None):
    """patterns: {id: [notes bytes]} ; items: [(pos, pat, len, track)]"""
    p = lire(TPL + modele)
    ev = p['ev']
    k = next(j for j,e in enumerate(ev) if e[0]==64)
    ins = []
    for pid, notes in patterns.items():
        ins += [[65, struct.pack('<H', pid)], [224, b''.join(sorted(notes, key=lambda n: struct.unpack('<I', n[:4])[0]))]]
    ev[k:k] = ins
    for e in ev:
        if e[0]==233: e[1] = b''.join(item(a,b,c,d,3000+i) for i,(a,b,c,d) in enumerate(items)); break
        if e[0]==156 and tempo: e[1] = struct.pack('<I', int(tempo*1000))
    if tempo:
        for e in ev:
            if e[0]==156: e[1] = struct.pack('<I', int(tempo*1000))
    ecrire(p, sortie)
    return p['ppq']
