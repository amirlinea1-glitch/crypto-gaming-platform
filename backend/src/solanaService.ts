import crypto from 'crypto';
import bs58 from 'bs58';
import dotenv from 'dotenv';

dotenv.config();

const RPC_URL = process.env.SOLANA_RPC || 'https://solana.com';
const ENC_KEY = Buffer.from(process.env.ENCRYPTION_KEY!, 'hex');

export function encryptSecret(plainText: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function generateUserWallet() {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubBytes = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
    const privBytes = privateKey.export({ type: 'pkcs8', format: 'der' }).subarray(-32);
    const fullSecret = bs58.encode(Buffer.concat([privBytes, pubBytes]));

    return {
        publicKey: bs58.encode(pubBytes),
        encryptedSecretKey: encryptSecret(fullSecret),
    };
}

export async function getOnChainBalanceLamports(address: string): Promise<number> {
    const res = await fetch(RPC_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getBalance',
            params: [address, { commitment: 'confirmed' }],
        }),
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error.message);
    return data.result?.value ?? 0;
}

export async function sendSolFromHouseWallet(
    destinationAddress: string,
    lamports: number
): Promise<string> {
    const houseSecret = process.env.HOUSE_WALLET_SECRET;
    if (!houseSecret) throw new Error('House wallet not configured');

    const secretBytes = Buffer.from(bs58.decode(houseSecret));
    const privSeed = secretBytes.subarray(0, 32);
    const fromPub = secretBytes.subarray(32, 64);
    const toPub = Buffer.from(bs58.decode(destinationAddress));
    if (toPub.length !== 32) throw new Error('Invalid Solana destination address');

    // Fetch recent blockhash
    const bhRes = await fetch(RPC_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getLatestBlockhash',
            params: [{ commitment: 'confirmed' }],
        }),
    });
    const bhData = await bhRes.json();
    const blockhash = Buffer.from(bs58.decode(bhData.result.value.blockhash));

    // Build legacy SystemProgram.transfer message
    const systemProgram = Buffer.alloc(32, 0);
    const header = Buffer.from([1, 0, 1]); // 1 signer, 0 readonly signed, 1 readonly unsigned
    const numKeys = Buffer.from([3]);
    const recentBh = blockhash;
    const numIx = Buffer.from([1]);
    const ixProgramIdx = Buffer.from([2]);
    const ixNumAccounts = Buffer.from([2]);
    const ixAccounts = Buffer.from([0, 1]);
    const ixData = Buffer.alloc(12);
    ixData.writeUInt32LE(2, 0); // Transfer instruction index = 2
    ixData.writeBigUInt64LE(BigInt(lamports), 4);
    const ixDataLen = Buffer.from([12]);

    const message = Buffer.concat([
        header,
        numKeys,
        fromPub,
        toPub,
        systemProgram,
        recentBh,
        numIx,
        ixProgramIdx,
        ixNumAccounts,
        ixAccounts,
        ixDataLen,
        ixData,
    ]);

    // Sign message with Ed25519 private seed
    const pkcs8Header = Buffer.from('302e020100300506032b657004220420', 'hex');
    const keyObj = crypto.createPrivateKey({
        key: Buffer.concat([pkcs8Header, privSeed]),
        format: 'der',
        type: 'pkcs8',
    });
    const signature = crypto.sign(null, message, keyObj);

    const rawTx = Buffer.concat([Buffer.from([1]), signature, message]).toString('base64');

    const sendRes = await fetch(RPC_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'sendTransaction',
            params: [rawTx, { encoding: 'base64' }],
        }),
    });
    const sendData = await sendRes.json();
    if (sendData.error) throw new Error(sendData.error.message);
    return sendData.result;
}
