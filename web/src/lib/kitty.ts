"use client";

import { formatUnits, parseUnits, type Address } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { elyResolverAbi, erc20Abi } from "./abis";
import { kitty, ZERO } from "./coins";

export const HYPE = ZERO;
export const BPS = 10_000;
export const DAY = 86_400;

/** A claim's states in the contract. Open claims are being voted on until `endsAt`. */
export const CLAIM = { Open: 0, Paid: 1, Rejected: 2, Withdrawn: 3 } as const;

export type Fund = {
  id: bigint;
  admin: Address;
  token: Address; // ZERO = HYPE
  dues: bigint;
  pot: bigint;
  units: bigint;
  paidIn: bigint;
  paidOut: bigint;
  startedAt: number;
  period: number; // seconds
  votePeriod: number; // seconds
  capBps: number;
  feeBps: number;
  members: number;
  closeVotes: number;
  waitPeriods: number;
  closed: boolean;
  claims: number;
  name: string;
  about: string;
};

export type Member = {
  wallet: Address;
  invited: boolean;
  active: boolean;
  votedClose: boolean;
  joinedPeriod: number;
  paidThrough: number;
  joinedAt: number;
  paidIn: bigint;
  received: bigint;
  lastClaim: bigint; // claim id + 1, 0 = none
  units: bigint;
  share: bigint;
};

export type Claim = {
  id: bigint;
  fund: bigint;
  claimant: Address;
  amount: bigint;
  paid: bigint;
  openedAt: number;
  endsAt: number;
  voters: number;
  yes: number;
  no: number;
  state: number;
  reason: string;
};

type RawFund = Omit<Fund, "id">;
type RawMember = Omit<Member, "wallet" | "share"> & { listed: boolean };
type RawClaim = Omit<Claim, "id">;

export const toFund = (id: bigint, r: RawFund): Fund => ({
  id,
  admin: r.admin,
  token: r.token,
  dues: r.dues,
  pot: r.pot,
  units: r.units,
  paidIn: r.paidIn,
  paidOut: r.paidOut,
  startedAt: Number(r.startedAt),
  period: Number(r.period),
  votePeriod: Number(r.votePeriod),
  capBps: Number(r.capBps),
  feeBps: Number(r.feeBps),
  members: Number(r.members),
  closeVotes: Number(r.closeVotes),
  waitPeriods: Number(r.waitPeriods),
  closed: r.closed,
  claims: Number(r.claims),
  name: r.name,
  about: r.about,
});

export const toMember = (wallet: Address, r: RawMember, share = 0n): Member => ({
  wallet,
  invited: r.invited,
  active: r.active,
  votedClose: r.votedClose,
  joinedPeriod: Number(r.joinedPeriod),
  paidThrough: Number(r.paidThrough),
  joinedAt: Number(r.joinedAt),
  paidIn: r.paidIn,
  received: r.received,
  lastClaim: BigInt(r.lastClaim),
  units: r.units,
  share,
});

export const toClaim = (id: bigint, r: RawClaim): Claim => ({
  id,
  fund: BigInt(r.fund),
  claimant: r.claimant,
  amount: r.amount,
  paid: r.paid,
  openedAt: Number(r.openedAt),
  endsAt: Number(r.endsAt),
  voters: Number(r.voters),
  yes: Number(r.yes),
  no: Number(r.no),
  state: Number(r.state),
  reason: r.reason,
});

// --------------------------------------------------------------- the rules

/** The period a kitty is in at `now` (0 before the page has a clock). */
export const periodAt = (f: Fund, now: number) => (now ? Math.max(0, Math.floor((now - f.startedAt) / f.period)) : 0);
export const periodStart = (f: Fund, p: number) => f.startedAt + p * f.period;
/** Paid up for the current period. */
export const paidUp = (f: Fund, m: Member | undefined, now: number) => !!m?.active && m.paidThrough > periodAt(f, now);
/** Periods a member must pay to be paid up again (0 if they are). */
export const behindBy = (f: Fund, m: Member, now: number) => Math.max(0, periodAt(f, now) + 1 - m.paidThrough);
/** Most periods a member can pay for now. */
export const maxPay = (f: Fund, m: Member, now: number) => Math.max(0, periodAt(f, now) + 1 + SITE.kitty.maxAhead - m.paidThrough);
/** When a member's waiting time ends. */
export const claimsFrom = (f: Fund, m: Member) => periodStart(f, m.joinedPeriod + f.waitPeriods);
export const capOf = (f: Fund) => (f.pot * BigInt(f.capBps)) / BigInt(BPS);
export const pct = (bps: number) => `${bps / 100}%`;

/** Live: still being voted on. */
export const voting = (c: Claim, now: number) => c.state === CLAIM.Open && (!now || now < c.endsAt);
export const passes = (c: Claim) => c.yes * 2 > c.voters;

export type Tone = "gold" | "sea" | "amber" | "dim";
export const toneClass = { gold: "border-gold/60 text-gold", sea: "border-sea/50 text-sea", amber: "border-amber/60 text-amber", dim: "text-muted" } as const;

export function fundStatus(f: Fund): { text: string; tone: Tone } {
  if (f.closed) return { text: "Closed · members take their share", tone: "dim" };
  return { text: f.members === 1 ? "Open · 1 member" : `Open · ${f.members} members`, tone: "sea" };
}

export function claimStatus(c: Claim, now: number): { text: string; tone: Tone } {
  if (c.state === CLAIM.Paid) return { text: "Paid", tone: "gold" };
  if (c.state === CLAIM.Rejected) return { text: "Not paid", tone: "dim" };
  if (c.state === CLAIM.Withdrawn) return { text: "Withdrawn", tone: "dim" };
  if (voting(c, now)) return { text: "Voting", tone: "sea" };
  return passes(c) ? { text: "Passed · ready to pay", tone: "gold" } : { text: "Didn't pass · to finish", tone: "amber" };
}

// -------------------------------------------------------------------- reads

const q = { refetchInterval: 8_000 } as const;

export function useFund(id: bigint) {
  const r = useReadContract({ ...kitty, functionName: "getFund", args: [id], query: { enabled: IS_LIVE, retry: 1, ...q } });
  return { f: r.data ? toFund(id, r.data as RawFund) : undefined, loading: r.isLoading && IS_LIVE };
}

export function useFunds(ids: readonly bigint[]) {
  const r = useReadContract({ ...kitty, functionName: "getFunds", args: [ids], query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 15_000 } });
  const list = ((r.data as readonly RawFund[] | undefined) ?? []).map((x, i) => toFund(ids[i], x));
  return { list, loading: r.isLoading && ids.length > 0 };
}

export function useFundCount() {
  const r = useReadContract({ ...kitty, functionName: "fundCount", query: { enabled: IS_LIVE, refetchInterval: 15_000 } });
  return { count: r.data as bigint | undefined, loading: r.isLoading && IS_LIVE };
}

/** A kitty's current members, with their shares of the pot. */
export function useMembers(id: bigint) {
  const r = useReadContract({ ...kitty, functionName: "getMembers", args: [id], query: { enabled: IS_LIVE, ...q } });
  const d = r.data as readonly [readonly Address[], readonly RawMember[], readonly bigint[]] | undefined;
  const list = d ? d[0].map((w, i) => toMember(w, d[1][i], d[2][i])) : [];
  return { list, loading: r.isLoading && IS_LIVE };
}

/** One wallet's record in a kitty (invited, a member, or neither). */
export function useMember(id: bigint, wallet?: Address) {
  const r = useReadContracts({
    contracts: [
      { ...kitty, functionName: "getMember", args: [id, wallet ?? ZERO] },
      { ...kitty, functionName: "shareOf", args: [id, wallet ?? ZERO] },
    ],
    query: { enabled: IS_LIVE && !!wallet, ...q },
  });
  const raw = r.data?.[0]?.result as RawMember | undefined;
  return raw && wallet ? toMember(wallet, raw, (r.data?.[1]?.result as bigint | undefined) ?? 0n) : undefined;
}

/** A kitty's newest claims (up to `claimsShown`), newest first. */
export function useClaims(f: Fund | undefined) {
  const n = f?.claims ?? 0;
  const start = Math.max(0, n - SITE.kitty.claimsShown);
  const ids = useReadContract({
    ...kitty,
    functionName: "fundClaims",
    args: [f?.id ?? 0n, BigInt(start), BigInt(SITE.kitty.claimsShown)],
    query: { enabled: IS_LIVE && n > 0, ...q },
  });
  const list = (ids.data as readonly bigint[] | undefined) ?? [];
  const r = useReadContract({ ...kitty, functionName: "getClaims", args: [list], query: { enabled: IS_LIVE && list.length > 0, ...q } });
  return ((r.data as readonly RawClaim[] | undefined) ?? []).map((x, i) => toClaim(list[i], x)).reverse();
}

/** How a wallet voted on each claim: 0 not yet, 1 yes, 2 no. */
export function useVotes(claims: readonly bigint[], wallet?: Address) {
  const r = useReadContracts({
    contracts: claims.map((c) => ({ ...kitty, functionName: "voteOf" as const, args: [c, wallet ?? ZERO] as const })),
    query: { enabled: IS_LIVE && !!wallet && claims.length > 0, ...q },
  });
  return (c: bigint) => Number((r.data?.[claims.indexOf(c)]?.result as number | undefined) ?? 0);
}

/** Kitties a wallet was invited to or runs, newest first. */
export function useFundsOf(wallet?: Address) {
  const r = useReadContract({ ...kitty, functionName: "fundsOf", args: [wallet ?? ZERO], query: { enabled: IS_LIVE && !!wallet, refetchInterval: 15_000 } });
  const ids = [...((r.data as readonly bigint[] | undefined) ?? [])].reverse().slice(0, SITE.kitty.listed);
  return { ids, loading: r.isLoading && !!wallet };
}

/** A wallet's record in each of several kitties. */
export function useMemberships(ids: readonly bigint[], wallet?: Address) {
  const r = useReadContracts({
    contracts: ids.map((id) => ({ ...kitty, functionName: "getMember" as const, args: [id, wallet ?? ZERO] as const })),
    query: { enabled: IS_LIVE && !!wallet && ids.length > 0, refetchInterval: 15_000 },
  });
  return (id: bigint) => {
    const raw = r.data?.[ids.indexOf(id)]?.result as RawMember | undefined;
    return raw && wallet ? toMember(wallet, raw) : undefined;
  };
}

/** What's waiting for a wallet (payments its wallet didn't accept), per coin. */
export function useOwed(wallet: Address | undefined, tokens: readonly Address[]) {
  const r = useReadContract({
    ...kitty,
    functionName: "owedMany",
    args: [wallet ?? ZERO, tokens],
    query: { enabled: IS_LIVE && !!wallet && tokens.length > 0, refetchInterval: 15_000 },
  });
  const v = (r.data as readonly bigint[] | undefined) ?? [];
  return tokens.map((token, i) => ({ token, amount: v[i] ?? 0n }));
}

// ---------------------------------------------------------------- formatting

/** "1 week", "2 weeks", "30 days", "1 day". */
export const periodText = (seconds: number) => {
  const d = Math.round(seconds / DAY);
  if (d % 7 === 0) return d === 7 ? "week" : `${d / 7} weeks`;
  return d === 1 ? "day" : `${d} days`;
};
export const daysText = (d: number) => (d === 1 ? "1 day" : `${d} days`);
/** "a week" / "a month", for "1 HYPE a month". */
export const perText = (seconds: number) => {
  const d = Math.round(seconds / DAY);
  return d === 7 ? "a week" : d === 30 ? "a month" : d === 1 ? "a day" : `every ${periodText(seconds)}`;
};

/** An amount in a coin's own decimals, kept short. */
export function amountText(v: bigint, decimals = 18) {
  const x = Number(formatUnits(v, decimals));
  return x.toLocaleString("en-US", { maximumFractionDigits: x >= 1000 ? 2 : x >= 1 ? 4 : 6 });
}

/** An amount with its coin's ticker. */
export const coinText = (v: bigint, m: { symbol: string; decimals: number }) => `${amountText(v, m.decimals)} ${m.symbol}`;

/** Parses a typed amount in a coin's decimals; undefined if it isn't a number that fits (0 allowed with `zero`). */
export function toUnits(text: string, decimals: number, zero = false) {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  try {
    const v = parseUnits(t, decimals);
    return (zero ? v >= 0n : v > 0n) && v < 2n ** 128n ? v : undefined;
  } catch {
    return undefined;
  }
}

export type TokenMeta = { symbol: string; decimals: number; ok: boolean };

/** Ticker and decimals for each coin (HYPE for the zero address). `ok` is false until the coin answers as a token. */
export function useTokenMeta(tokens: readonly Address[]) {
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => t !== HYPE) as Address[];
  const r = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((address) => [
      { address, abi: erc20Abi, functionName: "symbol" as const, chainId: ELYSIUM.id },
      { address, abi: erc20Abi, functionName: "decimals" as const, chainId: ELYSIUM.id },
    ]),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  return (t: Address): TokenMeta => {
    if (t === HYPE) return { symbol: "HYPE", decimals: 18, ok: true };
    const i = list.indexOf(t.toLowerCase() as Address);
    const sym = r.data?.[2 * i]?.result as string | undefined;
    const dec = r.data?.[2 * i + 1]?.result as number | undefined;
    return { symbol: sym ? `$${sym}` : `${t.slice(0, 6)}…`, decimals: dec ?? 18, ok: sym != null && dec != null };
  };
}

const ELY = /^[a-z0-9-]+\.ely$/i;
const HEX = /^0x[0-9a-fA-F]{40}$/;

/** A wallet typed as 0x… or name.ely. Undefined until it resolves. */
export function useWalletInput(text: string) {
  const t = text.trim();
  const label = ELY.test(t) ? t.slice(0, -4).toLowerCase() : null;
  const r = useReadContract({
    address: SITE.elyNames.resolver,
    abi: elyResolverAbi,
    functionName: "resolve",
    args: [label ?? ""],
    chainId: ELYSIUM.id,
    query: { enabled: !!label, staleTime: 60_000 },
  });
  const res = r.data as Address | undefined;
  const address = HEX.test(t) ? (t as Address) : label && res && res !== ZERO ? res : undefined;
  const looking = !!label && r.isLoading;
  return { address, looking, unknown: !!t && !looking && !address };
}

export const textBytes = (s: string) => new TextEncoder().encode(s).length;
export const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const hoursText = (h: number) => (h % 24 === 0 ? (h === 24 ? "1 day" : `${h / 24} days`) : h === 1 ? "1 hour" : `${h} hours`);

/** A date and time in the viewer's time zone. */
export const whenText = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const dayText = (t: number) => new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
