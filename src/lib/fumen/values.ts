import { FumenError } from '../errors';

const ENCODE_TABLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export const ENCODE_TABLE_LENGTH = ENCODE_TABLE.length;

export class Values {
    private readonly values: number[];
    // Reading moves this instead of shifting the array, which copies the rest of a long fumen each time.
    private head = 0;

    constructor(data: string = '') {
        this.values = data.split('').map(decodeToValue);
    }

    poll(max: number): number {
        let value = 0;
        for (let count = 0; count < max; count += 1) {
            const v = this.values[this.head];
            if (v === undefined) {
                throw new FumenError('Unexpected');
            }
            this.head += 1;
            value += v * Math.pow(ENCODE_TABLE_LENGTH, count);
        }
        return value;
    }

    push(value: number, splitCount: number = 1): void {
        let current = value;
        for (let count = 0; count < splitCount; count += 1) {
            this.values.push(current % ENCODE_TABLE_LENGTH);
            current = Math.floor(current / ENCODE_TABLE_LENGTH);
        }
    }

    merge(post: Values): void {
        for (let index = post.head; index < post.values.length; index += 1) {
            this.values.push(post.values[index]);
        }
    }

    isEmpty(): boolean {
        return this.length === 0;
    }

    get length(): number {
        return this.values.length - this.head;
    }

    get(index: number): number {
        return this.values[this.head + index];
    }

    set(index: number, value: number): void {
        this.values[this.head + index] = value;
    }

    toString(): string {
        return this.values.slice(this.head).map(encodeFromValue).join('');
    }
}

function decodeToValue(v: string): number {
    return ENCODE_TABLE.indexOf(v);
}

function encodeFromValue(index: number): string {
    return ENCODE_TABLE[index];
}
