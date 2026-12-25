import crypto from 'crypto';

export function generateServerSeed(): { seed: string; hash: string } {
    const seed = crypto.randomBytes(32).toString('hex');
    const hash = crypto.createHash('sha256').update(seed).digest('hex');
    return { seed, hash };
}

export function calculateDiceRoll(serverSeed: string, clientSeed: string, nonce: number): number {
    const hmac = crypto
        .createHmac('sha256', serverSeed)
        .update(`${clientSeed}:${nonce}`)
        .digest('hex');

    const decimalValue = parseInt(hmac.substring(0, 8), 16);
    const roll = (decimalValue % 10000) / 100;
    return Number(roll.toFixed(2));
}
