import Fastify from 'fastify';
import cors from '@fastify/cors';
import { pool, redis } from './dbConfig';
import bcrypt from 'bcryptjs';
import { generateServerSeed, calculateDiceRoll } from './provablyFair';
import {
    generateUserWallet,
    getOnChainBalanceLamports,
    sendSolFromHouseWallet,
} from './solanaService';

const app = Fastify({ logger: true });
app.register(cors, { origin: true });

redis.connect();

// 1. Register New Account
app.post('/api/register', async (req, reply) => {
    const { username, password } = req.body as { username: string; password: string };
    if (!username || username.trim().length < 2 || !password || password.length < 4) {
        return reply.status(400).send({ error: 'Username (min 2 chars) and password (min 4 chars) required' });
    }

    const existing = await pool.query('SELECT id FROM users WHERE username = $1', [username.trim()]);
    if (existing.rows.length > 0) {
        return reply.status(400).send({ error: 'Username already taken' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const wallet = generateUserWallet();
    const { seed, hash } = generateServerSeed();

    const res = await pool.query(
        `INSERT INTO users (username, password_hash, sol_deposit_address, sol_private_key_encrypted, server_seed, server_seed_hash, client_seed)
         VALUES ($1, $2, $3, $4, $5, $6, 'nuts_default_seed')
         RETURNING id, username, sol_deposit_address, server_seed_hash, client_seed, nonce, balance_lamports`,
        [username.trim(), passwordHash, wallet.publicKey, wallet.encryptedSecretKey, seed, hash]
    );
    return res.rows[0];
});

// 2. Login Existing Account
app.post('/api/login', async (req, reply) => {
    const { username, password } = req.body as { username: string; password: string };
    const res = await pool.query('SELECT * FROM users WHERE username = $1', [username?.trim()]);
    const user = res.rows[0];

    if (!user || !(await bcrypt.compare(password || '', user.password_hash))) {
        return reply.status(401).send({ error: 'Invalid username or password' });
    }

    return {
        id: user.id,
        username: user.username,
        sol_deposit_address: user.sol_deposit_address,
        server_seed_hash: user.server_seed_hash,
        client_seed: user.client_seed,
        nonce: user.nonce,
        balance_lamports: user.balance_lamports,
    };
});

// 3. Sync Real On-Chain Solana Deposits
app.post('/api/deposit/sync', async (req, reply) => {
    const { userId } = req.body as { userId: number };
    const client = await pool.connect();

    try {
        await client.query('BEGIN');
        const userRes = await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [userId]);
        const user = userRes.rows[0];
        if (!user) throw new Error('User not found');

        const chainLamports = await getOnChainBalanceLamports(user.sol_deposit_address);
        const alreadyCredited = Number(user.onchain_credited_lamports);

        if (chainLamports > alreadyCredited) {
            const newDeposit = chainLamports - alreadyCredited;
            const updated = await client.query(
                `UPDATE users
                 SET balance_lamports = balance_lamports + $1, onchain_credited_lamports = $2
                 WHERE id = $3 RETURNING balance_lamports`,
                [newDeposit, chainLamports, userId]
            );
            await client.query(
                `INSERT INTO ledger_transactions (user_id, tx_type, amount_lamports) VALUES ($1, 'deposit', $2)`,
                [userId, newDeposit]
            );
            await client.query('COMMIT');
            return {
                credited: newDeposit,
                newBalance: Number(updated.rows[0].balance_lamports),
                message: `Credited ${newDeposit} lamports from Solana blockchain!`,
            };
        }

        await client.query('COMMIT');
        return {
            credited: 0,
            newBalance: Number(user.balance_lamports),
            message: 'No new on-chain deposits detected yet.',
        };
    } catch (err: any) {
        await client.query('ROLLBACK');
        return reply.status(400).send({ error: err.message });
    } finally {
        client.release();
    }
});

// 4. Real On-Chain SOL Withdrawal
app.post('/api/withdraw', async (req, reply) => {
    const { userId, destinationAddress, amountLamports } = req.body as {
        userId: number;
        destinationAddress: string;
        amountLamports: number;
    };

    if (!destinationAddress || amountLamports < 5000) {
        return reply.status(400).send({ error: 'Minimum withdrawal is 5,000 lamports' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const userRes = await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [userId]);
        const user = userRes.rows[0];

        if (!user || Number(user.balance_lamports) < amountLamports) {
            throw new Error('Insufficient balance');
        }

        // Deduct first inside atomic transaction
        const updated = await client.query(
            'UPDATE users SET balance_lamports = balance_lamports - $1 WHERE id = $2 RETURNING balance_lamports',
            [amountLamports, userId]
        );

        // Broadcast real Solana transaction
        const txSig = await sendSolFromHouseWallet(destinationAddress.trim(), amountLamports);

        await client.query(
            `INSERT INTO ledger_transactions (user_id, tx_type, amount_lamports, tx_signature)
             VALUES ($1, 'withdrawal', $2, $3)`,
            [userId, amountLamports, txSig]
        );

        await client.query('COMMIT');
        return {
            message: 'Withdrawal sent on-chain!',
            txSignature: txSig,
            newBalance: Number(updated.rows[0].balance_lamports),
        };
    } catch (err: any) {
        await client.query('ROLLBACK');
        return reply.status(400).send({ error: err.message });
    } finally {
        client.release();
    }
});

// 5. Faucet Endpoint
app.post('/api/faucet', async (req, reply) => {
    const { userId } = req.body as { userId: number };
    const cooldownKey = `faucet:cooldown:${userId}`;

    const ttl = await redis.ttl(cooldownKey);
    if (ttl > 0) {
        return reply.status(429).send({ error: `Faucet cooling down. Wait ${ttl}s.` });
    }

    const faucetLamports = 100_000;
    const res = await pool.query(
        'UPDATE users SET balance_lamports = balance_lamports + $1 WHERE id = $2 RETURNING balance_lamports',
        [faucetLamports, userId]
    );
    await pool.query(
        `INSERT INTO ledger_transactions (user_id, tx_type, amount_lamports) VALUES ($1, 'faucet', $2)`,
        [userId, faucetLamports]
    );
    await redis.set(cooldownKey, '1', { EX: 60 });

    return {
        message: 'Claimed 0.0001 SOL!',
        creditedLamports: faucetLamports,
        newBalance: Number(res.rows[0].balance_lamports),
    };
});

// 6. Play Dice
app.post('/api/bet/dice', async (req, reply) => {
    const { userId, betLamports, targetUnder } = req.body as {
        userId: number;
        betLamports: number;
        targetUnder: number;
    };

    if (!betLamports || betLamports <= 0 || targetUnder < 2 || targetUnder > 98) {
        return reply.status(400).send({ error: 'Invalid bet amount or target' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const userRes = await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [userId]);
        const user = userRes.rows[0];

        if (!user || Number(user.balance_lamports) < betLamports) {
            throw new Error('Insufficient balance');
        }

        const roll = calculateDiceRoll(user.server_seed, user.client_seed, user.nonce);
        const won = roll < targetUnder;
        const multiplier = 99 / targetUnder;
        const payout = won ? Math.floor(betLamports * multiplier) : 0;
        const netChange = payout - betLamports;

        await client.query(
            'UPDATE users SET balance_lamports = balance_lamports + $1, nonce = nonce + 1 WHERE id = $2',
            [netChange, userId]
        );

        const betRes = await client.query(
            `INSERT INTO bets (user_id, game, bet_amount, payout_amount, target, roll_result, server_seed, client_seed, nonce)
             VALUES ($1, 'dice', $2, $3, $4, $5, $6, $7, $8) RETURNING id, created_at`,
            [userId, betLamports, payout, targetUnder, roll, user.server_seed, user.client_seed, user.nonce]
        );

        await client.query('COMMIT');
        return {
            id: betRes.rows[0].id,
            username: user.username,
            won,
            roll,
            targetUnder,
            multiplier: Number(multiplier.toFixed(4)),
            betLamports,
            payout,
            newBalance: Number(user.balance_lamports) + netChange,
            nonce: user.nonce + 1,
        };
    } catch (err: any) {
        await client.query('ROLLBACK');
        return reply.status(400).send({ error: err.message });
    } finally {
        client.release();
    }
});

// 7. Rotate Seed
app.post('/api/seed/rotate', async (req, reply) => {
    const { userId, newClientSeed } = req.body as { userId: number; newClientSeed?: string };
    const oldRes = await pool.query('SELECT server_seed, client_seed FROM users WHERE id = $1', [userId]);
    if (oldRes.rows.length === 0) return reply.status(404).send({ error: 'User not found' });

    const { seed, hash } = generateServerSeed();
    const cSeed = newClientSeed && newClientSeed.trim() ? newClientSeed.trim() : oldRes.rows[0].client_seed;

    await pool.query(
        'UPDATE users SET server_seed = $1, server_seed_hash = $2, client_seed = $3, nonce = 0 WHERE id = $4',
        [seed, hash, cSeed, userId]
    );

    return {
        revealedServerSeed: oldRes.rows[0].server_seed,
        newServerSeedHash: hash,
        clientSeed: cSeed,
        nonce: 0,
    };
});

// 8. Live Recent Bets Feed
app.get('/api/bets/recent', async () => {
    const res = await pool.query(
        `SELECT b.id, u.username, b.game, b.bet_amount, b.payout_amount, b.target, b.roll_result, b.created_at
         FROM bets b JOIN users u ON b.user_id = u.id
         ORDER BY b.id DESC LIMIT 15`
    );
    return res.rows;
});

app.listen({ port: Number(process.env.PORT) || 3001, host: '0.0.0.0' }, (err) => {
    if (err) throw err;
    console.log('Backend running on http://localhost:3001');
});
