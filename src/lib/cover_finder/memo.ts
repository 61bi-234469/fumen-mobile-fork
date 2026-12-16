// Open-addressing map from a key of three 32-bit words to 1 or 2, about 12 bytes an entry: a Map would take
// several times that and run the worker out of memory before the limit could stop it. Same scheme as the
// PC finder's private MemoMap. The value sits in the top two bits of the first word, whose key part is
// 30 bits; 0 there marks an empty slot. Keys: `a` below 2^30, `b` and `c` below 2^32
export class CoverMemo {
    private keys: Uint32Array;
    private mask: number;
    private limit: number;
    size = 0;

    constructor(bits: number = 12) {
        this.keys = new Uint32Array(3 << bits);
        this.mask = (1 << bits) - 1;
        this.limit = Math.floor((1 << bits) * 0.65);
    }

    private slot(a: number, b: number, c: number): number {
        let hash = a ^ Math.imul(b, 0x85EBCA6B) ^ Math.imul(c, 0xC2B2AE35);
        hash = Math.imul(hash ^ (hash >>> 15), 0x27D4EB2F);
        hash ^= hash >>> 13;
        const keys = this.keys;
        let index = hash & this.mask;
        for (;;) {
            const at = index * 3;
            const first = keys[at];
            if (first === 0 || ((first & 0x3FFFFFFF) === a && keys[at + 1] === b && keys[at + 2] === c)) return index;
            index = (index + 1) & this.mask;
        }
    }

    // 0: unknown, 1: false, 2: true
    get(a: number, b: number, c: number): number {
        return this.keys[this.slot(a, b, c) * 3] >>> 30;
    }

    set(a: number, b: number, c: number, value: number): void {
        if (this.size + 1 > this.limit) this.grow();
        const at = this.slot(a, b, c) * 3;
        if (this.keys[at] === 0) { this.size += 1; this.keys[at + 1] = b; this.keys[at + 2] = c; }
        this.keys[at] = (a | (value << 30)) >>> 0;
    }

    private grow(): void {
        const keys = this.keys;
        const length = (this.mask + 1) * 2;
        this.keys = new Uint32Array(length * 3);
        this.mask = length - 1;
        this.limit = Math.floor(length * 0.65);
        this.size = 0;
        for (let at = 0; at < keys.length; at += 3) {
            if (keys[at] !== 0) this.set(keys[at] & 0x3FFFFFFF, keys[at + 1], keys[at + 2], keys[at] >>> 30);
        }
    }
}
