DROP TABLE IF EXISTS ledger_transactions, bets, users CASCADE;

CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    sol_deposit_address VARCHAR(64) UNIQUE NOT NULL,
    sol_private_key_encrypted TEXT NOT NULL,
    onchain_credited_lamports BIGINT DEFAULT 0,
    balance_lamports BIGINT DEFAULT 0 CHECK (balance_lamports >= 0),
    server_seed VARCHAR(64) NOT NULL,
    server_seed_hash VARCHAR(64) NOT NULL,
    client_seed VARCHAR(64) NOT NULL,
    nonce INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE bets (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id),
    game VARCHAR(20) NOT NULL,
    bet_amount BIGINT NOT NULL,
    payout_amount BIGINT NOT NULL,
    target NUMERIC(5,2) NOT NULL,
    roll_result NUMERIC(5,2) NOT NULL,
    server_seed VARCHAR(64) NOT NULL,
    client_seed VARCHAR(64) NOT NULL,
    nonce INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE ledger_transactions (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id),
    tx_type VARCHAR(20) NOT NULL,
    amount_lamports BIGINT NOT NULL,
    tx_signature VARCHAR(128),
    created_at TIMESTAMP DEFAULT NOW()
);
