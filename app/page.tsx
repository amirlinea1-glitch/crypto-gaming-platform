'use client';

import { useState, useEffect } from 'react';

const API = "https://solana-gaming-api.onrender.com/api";

export default function CryptoGamingSite() {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [user, setUser] = useState<any>(null);
  const [balance, setBalance] = useState<number>(0);

  // Dice game state
  const [betAmount, setBetAmount] = useState<number>(1000);
  const [targetUnder, setTargetUnder] = useState<number>(50);
  const [lastResult, setLastResult] = useState<any>(null);
  const [recentBets, setRecentBets] = useState<any[]>([]);

  // Wallet & Seed state
  const [withdrawAddress, setWithdrawAddress] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState<number>(10000);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [revealedSeed, setRevealedSeed] = useState<string>('');
  const [newClientSeed, setNewClientSeed] = useState<string>('');

  const multiplier = Number((99 / targetUnder).toFixed(4));
  const winChance = targetUnder;

  const fetchRecentBets = async () => {
    try {
      const res = await fetch(`${API}/bets/recent`);
      if (res.ok) setRecentBets(await res.json());
    } catch {}
  };

  useEffect(() => {
    fetchRecentBets();
    const interval = setInterval(fetchRecentBets, 4000);
    return () => clearInterval(interval);
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg('');
    const endpoint = authMode === 'register' ? '/register' : '/login';
    const res = await fetch(`${API}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: usernameInput, password: passwordInput }),
    });
    const data = await res.json();
    if (!res.ok) return setStatusMsg(data.error || 'Authentication failed');
    setUser(data);
    setBalance(Number(data.balance_lamports));
    setNewClientSeed(data.client_seed);
    setStatusMsg(authMode === 'register' ? 'Account & Solana deposit address created!' : 'Logged in!');
  };

  const handleSyncDeposit = async () => {
    if (!user) return;
    setStatusMsg('Scanning Solana blockchain for deposits...');
    const res = await fetch(`${API}/deposit/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id }),
    });
    const data = await res.json();
    if (!res.ok) return setStatusMsg(data.error);
    setBalance(data.newBalance);
    setStatusMsg(data.message);
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setStatusMsg('Broadcasting Solana withdrawal transaction...');
    const res = await fetch(`${API}/withdraw`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.id,
        destinationAddress: withdrawAddress,
        amountLamports: Number(withdrawAmount),
      }),
    });
    const data = await res.json();
    if (!res.ok) return setStatusMsg(data.error);
    setBalance(data.newBalance);
    setStatusMsg(`Withdrawal confirmed! Tx: ${data.txSignature}`);
  };

  const handleClaimFaucet = async () => {
    if (!user) return;
    setStatusMsg('');
    const res = await fetch(`${API}/faucet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id }),
    });
    const data = await res.json();
    if (!res.ok) return setStatusMsg(data.error);
    setBalance(data.newBalance);
    setStatusMsg(data.message);
  };

  const handleRollDice = async () => {
    if (!user) return;
    setStatusMsg('');
    const res = await fetch(`${API}/bet/dice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.id,
        betLamports: Number(betAmount),
        targetUnder: Number(targetUnder),
      }),
    });
    const data = await res.json();
    if (!res.ok) return setStatusMsg(data.error);
    setLastResult(data);
    setBalance(data.newBalance);
    setUser({ ...user, nonce: data.nonce });
    fetchRecentBets();
  };

  const handleRotateSeed = async () => {
    if (!user) return;
    const res = await fetch(`${API}/seed/rotate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: user.id, newClientSeed }),
    });
    const data = await res.json();
    if (res.ok) {
      setRevealedSeed(data.revealedServerSeed);
      setUser({
        ...user,
        server_seed_hash: data.newServerSeedHash,
        client_seed: data.clientSeed,
        nonce: 0,
      });
      setStatusMsg('Seed rotated! Previous server seed revealed below.');
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0e14] text-slate-100 font-sans">
      {/* Top Navbar */}
      <header className="border-b border-slate-800 bg-[#111622] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-2xl font-extrabold tracking-tight text-emerald-400">
            SOL<span className="text-white">GAMES</span>
          </span>
          <span className="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded">
            PROVABLY FAIR
          </span>
        </div>

        {user ? (
          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-[#0b0e14] border border-slate-700 px-4 py-2 rounded-lg text-sm">
              <span className="text-slate-400 mr-2">Balance:</span>
              <span className="font-mono font-bold text-emerald-400">
                {(balance / 1_000_000_000).toFixed(6)} SOL
              </span>
              <span className="text-xs text-slate-500 ml-1">({balance} lamports)</span>
            </div>
            <button
              onClick={handleClaimFaucet}
              className="bg-amber-500 hover:bg-amber-400 text-black font-bold px-3.5 py-2 rounded-lg text-sm transition cursor-pointer"
            >
              + Free Faucet
            </button>
            <button
              onClick={() => setUser(null)}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer"
            >
              Logout (@{user.username})
            </button>
          </div>
        ) : (
          <form onSubmit={handleAuth} className="flex flex-wrap items-center gap-2">
            <div className="flex bg-[#0b0e14] border border-slate-700 rounded-lg p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setAuthMode('register')}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                  authMode === 'register' ? 'bg-emerald-500 text-black' : 'text-slate-400'
                }`}
              >
                Register
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('login')}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                  authMode === 'login' ? 'bg-emerald-500 text-black' : 'text-slate-400'
                }`}
              >
                Login
              </button>
            </div>
            <input
              type="text"
              placeholder="Username"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              className="bg-[#0b0e14] border border-slate-700 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-emerald-500"
            />
            <input
              type="password"
              placeholder="Password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              className="bg-[#0b0e14] border border-slate-700 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              className="bg-emerald-500 hover:bg-emerald-400 text-black font-bold px-4 py-1.5 rounded-lg text-sm cursor-pointer"
            >
              {authMode === 'register' ? 'Create Account' : 'Sign In'}
            </button>
          </form>
        )}
      </header>

      {statusMsg && (
        <div className="max-w-5xl mx-auto mt-4 px-4">
          <div className="bg-slate-800/80 border border-slate-700 text-amber-300 px-4 py-2 rounded-lg text-sm break-all">
            {statusMsg}
          </div>
        </div>
      )}

      <main className="max-w-5xl mx-auto p-6 space-y-8">
        {/* Dice Game Panel */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-[#111622] border border-slate-800 rounded-2xl p-6">
          <div className="space-y-4">
            <div>
              <label className="block text-xs text-slate-400 uppercase mb-1">
                Bet Amount (Lamports)
              </label>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={betAmount}
                  onChange={(e) => setBetAmount(Number(e.target.value))}
                  className="w-full bg-[#0b0e14] border border-slate-700 rounded-lg px-3 py-2 font-mono text-sm"
                />
                <button
                  onClick={() => setBetAmount(Math.max(1, Math.floor(betAmount / 2)))}
                  className="bg-slate-800 px-3 rounded-lg text-xs font-bold hover:bg-slate-700 cursor-pointer"
                >
                  1/2
                </button>
                <button
                  onClick={() => setBetAmount(betAmount * 2)}
                  className="bg-slate-800 px-3 rounded-lg text-xs font-bold hover:bg-slate-700 cursor-pointer"
                >
                  2x
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-center bg-[#0b0e14] p-3 rounded-xl border border-slate-800">
              <div>
                <div className="text-xs text-slate-400">Multiplier</div>
                <div className="font-mono font-bold text-lg text-white">{multiplier}x</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Win Chance</div>
                <div className="font-mono font-bold text-lg text-emerald-400">{winChance}%</div>
              </div>
            </div>

            <button
              onClick={handleRollDice}
              disabled={!user}
              className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-500 text-black font-extrabold py-3.5 rounded-xl text-base transition cursor-pointer"
            >
              {user ? 'ROLL DICE' : 'Register or Login Above to Play'}
            </button>
          </div>

          <div className="md:col-span-2 flex flex-col justify-between bg-[#0b0e14] border border-slate-800 rounded-xl p-6">
            <div className="text-center my-auto py-6">
              {lastResult ? (
                <div>
                  <div className="text-xs uppercase tracking-wider text-slate-400 mb-1">
                    Roll Result (Target &lt; {lastResult.targetUnder})
                  </div>
                  <div
                    className={`text-6xl font-mono font-black ${
                      lastResult.won ? 'text-emerald-400' : 'text-rose-500'
                    }`}
                  >
                    {lastResult.roll.toFixed(2)}
                  </div>
                  <div className="mt-2 text-sm font-semibold">
                    {lastResult.won
                      ? `WON +${lastResult.payout} lamports!`
                      : 'Lost — Try Again'}
                  </div>
                </div>
              ) : (
                <div className="text-slate-500 text-lg font-mono">
                  Slide target & click Roll Dice
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-mono text-slate-400">
                <span>0.00</span>
                <span className="text-emerald-400 font-bold">Roll Under: {targetUnder}</span>
                <span>99.99</span>
              </div>
              <input
                type="range"
                min={2}
                max={98}
                value={targetUnder}
                onChange={(e) => setTargetUnder(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Cashier (Deposit & Withdraw) + Provably Fair */}
        {user && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-[#111622] border border-slate-800 rounded-2xl p-6 text-sm">
            {/* Deposit & Withdraw */}
            <div className="space-y-4">
              <h2 className="font-bold text-base text-white">Solana Cashier (Deposit & Withdraw)</h2>
              <div>
                <p className="text-xs text-slate-400 mb-1">
                  Your Personal SOL Deposit Address:
                </p>
                <div className="bg-[#0b0e14] border border-slate-800 p-2.5 rounded-lg font-mono text-xs break-all text-emerald-400">
                  {user.sol_deposit_address}
                </div>
                <button
                  onClick={handleSyncDeposit}
                  className="mt-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                >
                  Check On-Chain Deposit
                </button>
              </div>

              <form onSubmit={handleWithdraw} className="pt-3 border-t border-slate-800 space-y-2">
                <p className="text-xs text-slate-400">Withdraw SOL to External Wallet:</p>
                <input
                  type="text"
                  placeholder="Destination Solana Address"
                  value={withdrawAddress}
                  onChange={(e) => setWithdrawAddress(e.target.value)}
                  className="w-full bg-[#0b0e14] border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    placeholder="Amount in lamports"
                    value={withdrawAmount}
                    onChange={(e) => setWithdrawAmount(Number(e.target.value))}
                    className="flex-1 bg-[#0b0e14] border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    className="bg-amber-500 hover:bg-amber-400 text-black font-bold px-4 py-1.5 rounded-lg text-xs cursor-pointer"
                  >
                    Withdraw SOL
                  </button>
                </div>
              </form>
            </div>

            {/* Provably Fair */}
            <div className="space-y-3">
              <h2 className="font-bold text-base text-white">Provably Fair Seeds (Nonce: {user.nonce})</h2>
              <div className="text-xs text-slate-400">
                Active Server Seed Hash (SHA-256):
                <div className="font-mono text-slate-200 break-all mt-1 bg-[#0b0e14] p-2 rounded border border-slate-800">
                  {user.server_seed_hash}
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newClientSeed}
                  onChange={(e) => setNewClientSeed(e.target.value)}
                  placeholder="Client seed"
                  className="flex-1 bg-[#0b0e14] border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-xs"
                />
                <button
                  onClick={handleRotateSeed}
                  className="bg-slate-800 hover:bg-slate-700 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                >
                  Rotate & Reveal Seed
                </button>
              </div>
              {revealedSeed && (
                <div className="text-xs text-amber-300 font-mono break-all bg-[#0b0e14] p-2 rounded border border-amber-500/30">
                  Previous Server Seed: {revealedSeed}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Live Recent Bets Table */}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-6">
          <h2 className="font-bold text-base mb-4">Live Bets</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="pb-2">Player</th>
                  <th className="pb-2">Game</th>
                  <th className="pb-2">Bet</th>
                  <th className="pb-2">Target</th>
                  <th className="pb-2">Roll</th>
                  <th className="pb-2 text-right">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono text-xs">
                {recentBets.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 text-slate-300">{b.username}</td>
                    <td className="py-2.5 uppercase text-slate-400">{b.game}</td>
                    <td className="py-2.5">{b.bet_amount}</td>
                    <td className="py-2.5">&lt; {b.target}</td>
                    <td className="py-2.5">{b.roll_result}</td>
                    <td
                      className={`py-2.5 text-right font-bold ${
                        Number(b.payout_amount) > 0 ? 'text-emerald-400' : 'text-slate-500'
                      }`}
                    >
                      {b.payout_amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
