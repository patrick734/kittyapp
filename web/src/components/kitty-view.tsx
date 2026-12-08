"use client";

import Link from "next/link";
import { useState } from "react";
import type { Address } from "viem";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { kitty, useNames, ZERO } from "@/lib/coins";
import { short } from "@/lib/format";
import { explain, useMounted, useNow, useReadyWallet } from "@/lib/hooks";
import {
  CLAIM,
  HYPE,
  amountText,
  behindBy,
  capOf,
  claimStatus,
  claimsFrom,
  coinText,
  dayText,
  daysText,
  fundStatus,
  maxPay,
  paidUp,
  passes,
  pct,
  perText,
  periodStart,
  same,
  textBytes,
  toUnits,
  toneClass,
  useClaims,
  useFund,
  useMember,
  useMembers,
  useOwed,
  useTokenMeta,
  useVotes,
  useWalletInput,
  voting,
  whenText,
  type Claim,
  type Fund,
  type Member,
  type TokenMeta,
} from "@/lib/kitty";
import { Note, chip, until, useSend } from "./send";

type Send = ReturnType<typeof useSend>;
type Names = (a: Address) => string | undefined;

export function Box({ title, tone, children }: { title: string; tone?: "gold" | "amber"; children: React.ReactNode }) {
  const border = tone === "gold" ? "border-gold/40" : tone === "amber" ? "border-amber/50" : "";
  const text = tone === "gold" ? "!text-gold" : tone === "amber" ? "!text-amber" : "";
  return (
    <div className={`panel space-y-2.5 p-4 sm:p-5 ${border}`}>
      <span className={`label block ${text}`}>{title}</span>
      {children}
    </div>
  );
}

export function Fact({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="min-w-0 border border-line bg-panel-2 px-3 py-2.5" title={title}>
      <span className="label block truncate">{label}</span>
      <span className="num mt-1 block truncate text-[13.5px] text-soft">{value}</span>
    </div>
  );
}

const who = (names: Names, a: Address, me?: Address) => (names(a) ?? short(a)) + (same(a, me) ? " (you)" : "");

/** One kitty: the pot, its claims and members, and what the connected wallet can do in it. */
export function KittyView({ id }: { id: bigint }) {
  const { address } = useAccount();
  const now = useNow();
  const mounted = useMounted();
  const { f, loading } = useFund(id);
  const { list: members } = useMembers(id);
  const me = useMember(id, address);
  const claims = useClaims(f);
  const names = useNames(f ? [f.admin, ...members.map((x) => x.wallet), ...claims.map((c) => c.claimant)] : []);
  const meta = useTokenMeta(f ? [f.token] : []);
  // Kept above the boxes so their messages stay on screen after the box they came from goes away.
  const pay = useSend();
  const approve = useSend();
  const claimS = useSend();
  const voteS = useSend();
  const leaveS = useSend();
  const admin = useSend();
  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">Kitties appear here once the contract is live.</p>;
  if (loading) return <p className="panel p-5 text-[14px] text-muted">Loading kitty #{id.toString()}…</p>;
  if (!f) return <p className="panel p-5 text-[14px] text-soft">There&apos;s no kitty #{id.toString()}.</p>;

  const m = meta(f.token);
  const t = mounted ? now : 0;
  const st = fundStatus(f);
  const isAdmin = same(address, f.admin);
  const active = !!me?.active;

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="label">Kitty #{f.id.toString()}</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">{f.name}</h1>
            <p className="num mt-1 text-[12px] text-muted">
              run by{" "}
              <Link href={`/wallet/${f.admin}`} className="text-soft hover:text-sea">
                {who(names, f.admin, address)}
              </Link>
            </p>
          </div>
          <span className={`chip ${toneClass[st.tone]}`}>
            <span className="dot !h-1.5 !w-1.5" />
            {st.text}
          </span>
        </div>
        <div className="mt-4 border border-gold/40 bg-panel-2 px-3.5 py-3">
          <span className="label block">In the pot</span>
          <p className="num mt-1 break-all text-[22px] font-semibold text-gold sm:text-[28px]">{coinText(f.pot, m)}</p>
          <p className="num mt-1 text-[12px] text-muted">
            largest claim now {amountText(capOf(f), m.decimals)} ({pct(f.capBps)}) · {amountText(f.paidOut, m.decimals)} paid out on claims so far
          </p>
        </div>
        {f.about && <p className="mt-3 max-w-[820px] whitespace-pre-line break-words text-[14px] leading-relaxed text-soft">{f.about}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-4">
          <Fact label="Each pays" value={`${coinText(f.dues, m)} ${perText(f.period)}`} title={`${coinText(f.dues, m)} ${perText(f.period)}`} />
          <Fact label="Members" value={`${f.members}`} />
          <Fact label="Votes last" value={daysText(Math.round(f.votePeriod / 86_400))} />
          <Fact label="Wait to claim" value={f.waitPeriods ? daysText(Math.round((f.waitPeriods * f.period) / 86_400)) : "None"} />
        </div>
        {f.token !== HYPE && (
          <p className="num mt-2 break-all text-[11.5px] text-muted">
            paid in{" "}
            <a href={`${ELYSIUM.explorer}/address/${f.token}`} target="_blank" rel="noreferrer" className="hover:text-sea">
              {f.token}
            </a>
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="order-2 space-y-4 lg:order-1">
          <Claims f={f} m={m} list={claims} me={me} t={t} names={names} voteS={voteS} />
          <Members f={f} m={m} list={members} t={t} names={names} isAdmin={isAdmin} admin={admin} />
          <Rules f={f} m={m} />
        </div>
        <div className="order-1 space-y-4 empty:hidden lg:order-2">
          <Note msg={voteS.msg} />
          {me?.invited && !active && !f.closed && <JoinBox f={f} m={m} pay={pay} approve={approve} />}
          {active && me && <YouBox f={f} m={m} me={me} t={t} pay={pay} approve={approve} />}
          <Note msg={approve.msg} />
          <Note msg={pay.msg} />
          {active && me && !f.closed && <ClaimBox f={f} m={m} me={me} t={t} claims={claims} send={claimS} />}
          <Note msg={claimS.msg} />
          {active && me && <LeaveBox f={f} m={m} me={me} send={leaveS} />}
          <Note msg={leaveS.msg} />
          {isAdmin && !f.closed && <AdminBox f={f} send={admin} />}
          <Note msg={admin.msg} />
          <OwedBox token={f.token} m={m} />
        </div>
      </div>
    </div>
  );
}

/** Pays `amount` with a function of the contract, asking for a coin approval first when it's needed. */
function PayButton({ f, m, amount, label, run, pay, approve }: { f: Fund; m: TokenMeta; amount: bigint; label: string; run: () => void; pay: Send; approve: Send }) {
  const { address } = useAccount();
  const isHype = f.token === HYPE;
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address && isHype } }).data?.value;
  const coinQ = useReadContract({ address: f.token, abi: erc20Abi, functionName: "balanceOf", args: [address ?? ZERO], chainId: ELYSIUM.id, query: { enabled: !!address && !isHype } });
  const allowQ = useReadContract({
    address: f.token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [address ?? ZERO, SITE.addresses.kitty as Address],
    chainId: ELYSIUM.id,
    query: { enabled: !!address && !isHype },
  });
  const balance = isHype ? hype : (coinQ.data as bigint | undefined);
  const allowance = (allowQ.data as bigint | undefined) ?? 0n;
  const short_ = balance != null && balance < amount;
  if (!isHype && allowance < amount && !short_) {
    return (
      <button
        type="button"
        onClick={() =>
          void approve.run(
            (w) => w({ address: f.token, abi: erc20Abi, functionName: "approve", args: [SITE.addresses.kitty as Address, amount], chainId: ELYSIUM.id }),
            `${m.symbol} approved. Now pay.`,
          )
        }
        disabled={!!approve.busy}
        className="btn btn-gold h-11 w-full"
      >
        {approve.busy ?? `Approve ${coinText(amount, m)}`}
      </button>
    );
  }
  return (
    <>
      <button type="button" onClick={run} disabled={short_ || !!pay.busy} className="btn btn-gold h-11 w-full">
        {pay.busy ?? label}
      </button>
      {short_ && <p className="text-[12px] text-muted">Your wallet has {coinText(balance!, m)}.</p>}
    </>
  );
}

function JoinBox({ f, m, pay, approve }: { f: Fund; m: TokenMeta; pay: Send; approve: Send }) {
  const { ensure } = useReadyWallet();
  const [err, setErr] = useState<string | null>(null);
  return (
    <Box title="You're invited" tone="gold">
      <p className="text-[13px] text-soft">
        Join by paying for this period: {coinText(f.dues, m)}. From then on it&apos;s {coinText(f.dues, m)} {perText(f.period)}. You can leave any time with your share of the
        pot.
      </p>
      <PayButton
        f={f}
        m={m}
        amount={f.dues}
        label={`Join · pay ${coinText(f.dues, m)}`}
        pay={pay}
        approve={approve}
        run={() =>
          void ensure()
            .then(() => pay.run((w) => w({ ...kitty, functionName: "join", args: [f.id], value: f.token === HYPE ? f.dues : undefined }), "You're in. Welcome to the kitty."))
            .catch((e) => setErr(explain(e)))
        }
      />
      {err && <p className="text-[12px] text-amber">{err}</p>}
    </Box>
  );
}

/** A member's standing, their share, and paying for the coming periods. */
function YouBox({ f, m, me, t, pay, approve }: { f: Fund; m: TokenMeta; me: Member; t: number; pay: Send; approve: Send }) {
  const behind = t ? behindBy(f, me, t) : 0;
  const most = t ? maxPay(f, me, t) : 0;
  const options = [...new Set([behind, ...SITE.kitty.payAhead.filter((n) => n > behind)])].filter((n) => n > 0 && n <= most);
  const [pick, setPick] = useState(0);
  const n = options.includes(pick) ? pick : (options[0] ?? 0);
  const amount = f.dues * BigInt(n);
  const upTo = periodStart(f, me.paidThrough);
  return (
    <Box title="You're a member" tone={behind ? "amber" : undefined}>
      <p className="text-[13px] text-soft">
        {behind ? (
          <>
            <b className="text-amber">You&apos;re {behind === 1 ? "1 payment" : `${behind} payments`} behind.</b> Until you catch up you can&apos;t claim or vote.
          </>
        ) : (
          <>Paid up until {t ? dayText(upTo) : "…"}.</>
        )}{" "}
        Your share of the pot: <b className="text-gold">{coinText(me.share, m)}</b> (you&apos;ve paid in {coinText(me.paidIn, m)}
        {me.received > 0n ? `, received ${coinText(me.received, m)}` : ""}).
      </p>
      {!f.closed && n > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {options.map((x) => (
              <button key={x} type="button" onClick={() => setPick(x)} className={chip(n === x)}>
                {x === behind ? `Catch up · ${x}` : x === 1 ? "1 payment" : `${x} payments`}
              </button>
            ))}
          </div>
          <PayButton
            f={f}
            m={m}
            amount={amount}
            label={`Pay ${coinText(amount, m)}`}
            pay={pay}
            approve={approve}
            run={() =>
              void pay.run(
                (w) => w({ ...kitty, functionName: "pay", args: [f.id, BigInt(n)], value: f.token === HYPE ? amount : undefined }),
                `Paid. You're covered until ${dayText(periodStart(f, me.paidThrough + n))}.`,
              )
            }
          />
        </>
      )}
      {!f.closed && n === 0 && t > 0 && <p className="text-[12px] text-muted">You&apos;ve paid as far ahead as the kitty allows ({SITE.kitty.maxAhead} payments).</p>}
    </Box>
  );
}

function ClaimBox({ f, m, me, t, claims, send }: { f: Fund; m: TokenMeta; me: Member; t: number; claims: Claim[]; send: Send }) {
  const [amountIn, setAmountIn] = useState("");
  const [reason, setReason] = useState("");
  const cap = capOf(f);
  const amount = toUnits(amountIn, m.decimals);
  const last = me.lastClaim ? claims.find((c) => c.id === me.lastClaim - 1n) : undefined;
  const others = f.members - 1;
  const blocked = !t
    ? "…"
    : !paidUp(f, me, t)
      ? "Catch up on your payments first."
      : t < claimsFrom(f, me)
        ? `Your waiting time ends ${whenText(claimsFrom(f, me))}.`
        : last && last.state === CLAIM.Open
          ? "Your last claim has to be finished first (anyone can finish it once its vote is over)."
          : others < 1
            ? "There's nobody else in the kitty to vote yet."
            : null;
  const problem =
    amount === undefined
      ? "Enter an amount."
      : amount > cap
        ? `At most ${coinText(cap, m)} (${pct(f.capBps)} of the pot).`
        : !reason.trim()
          ? "Say what it's for."
          : textBytes(reason.trim()) > SITE.kitty.maxReason
            ? `Keep the reason to ${SITE.kitty.maxReason} characters.`
            : null;
  return (
    <Box title="Ask for help">
      {blocked ? (
        <p className="text-[13px] text-muted">{blocked}</p>
      ) : (
        <>
          <p className="text-[13px] text-soft">
            Up to {coinText(cap, m)} right now. The other members vote for {daysText(Math.round(f.votePeriod / 86_400))}; if more than half of them say yes it&apos;s paid to you
            {f.token === HYPE ? `, less the ${pct(f.feeBps)} fee` : ""}. If all of them say yes, it&apos;s paid at once.
          </p>
          <div className="flex items-center gap-2">
            <input
              value={amountIn}
              onChange={(e) => setAmountIn(e.target.value)}
              placeholder="Amount"
              inputMode="decimal"
              aria-label="claim amount"
              className="num h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
            />
            <span className="num w-20 flex-none truncate text-[13px] text-soft">{m.symbol}</span>
          </div>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder="What it's for. Everyone can read this, on-chain, forever."
            aria-label="reason"
            className="w-full resize-y border border-line bg-panel-2 px-3 py-2 text-[13.5px] leading-relaxed outline-none focus:border-gold/60"
          />
          <button
            type="button"
            onClick={() =>
              void send
                .run((w) => w({ ...kitty, functionName: "claim", args: [f.id, amount!, reason.trim()] }), "Claim filed. The other members can vote on it now.")
                .then((r) => {
                  if (r) {
                    setAmountIn("");
                    setReason("");
                  }
                })
            }
            disabled={!!problem || !!send.busy}
            className="btn btn-gold h-11 w-full"
          >
            {send.busy ?? "File the claim"}
          </button>
          {problem && !send.busy && <p className="text-[12px] text-muted">{problem}</p>}
        </>
      )}
    </Box>
  );
}

function LeaveBox({ f, m, me, send }: { f: Fund; m: TokenMeta; me: Member; send: Send }) {
  const [sure, setSure] = useState(false);
  return (
    <Box title={f.closed ? "Take your share" : "Leave or close"}>
      <p className="text-[13px] text-soft">
        {f.closed ? "The kitty is closed. " : "You can leave at any time. "}You&apos;d take {coinText(me.share, m)}, your share of what&apos;s in the pot now.
        {me.lastClaim > 0n && !f.closed ? " A claim of yours still being voted on would end." : ""}
      </p>
      {!sure ? (
        <button type="button" onClick={() => setSure(true)} disabled={!!send.busy} className="btn h-10 w-full">
          {f.closed ? `Take ${coinText(me.share, m)}` : `Leave with ${coinText(me.share, m)}`}
        </button>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void send.run((w) => w({ ...kitty, functionName: "leave", args: [f.id] }), "Done. Your share is in your wallet.").then(() => setSure(false))}
            disabled={!!send.busy}
            className="btn h-10 flex-1 border-amber/60 text-amber"
          >
            {send.busy ?? (f.closed ? "Yes, take it" : "Yes, leave")}
          </button>
          <button type="button" onClick={() => setSure(false)} className="btn h-10">
            Back
          </button>
        </div>
      )}
      {!f.closed && (
        <>
          <p className="pt-1 text-[12.5px] text-muted">
            Closing needs more than half of the members: {f.closeVotes} of {f.members} so far. Once closed, there are no more payments or claims, and everyone takes their
            share.
          </p>
          {me.votedClose ? (
            <p className="text-[12.5px] text-soft">You&apos;ve voted to close it.</p>
          ) : (
            <button type="button" onClick={() => void send.run((w) => w({ ...kitty, functionName: "voteClose", args: [f.id] }), "Your vote to close is in.")} disabled={!!send.busy} className="btn h-10 w-full">
              Vote to close the kitty
            </button>
          )}
        </>
      )}
    </Box>
  );
}

/** The admin's tools: invites, and closing. Removing a member is on their row in the list. */
function AdminBox({ f, send }: { f: Fund; send: Send }) {
  const [text, setText] = useState("");
  const [sure, setSure] = useState(false);
  const w = useWalletInput(text);
  return (
    <Box title="You run this kitty">
      <p className="text-[13px] text-soft">
        Invite people by wallet. They join by paying for the current period. Up to {SITE.kitty.maxMembers} members; {f.members} so far.
      </p>
      <input
        value={text}
        onChange={(e) => setText(e.target.value.trim())}
        placeholder="0x… or name.ely"
        aria-label="invite wallet"
        spellCheck={false}
        className="num h-10 w-full border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60"
      />
      <button
        type="button"
        onClick={() => void send.run((x) => x({ ...kitty, functionName: "invite", args: [f.id, [w.address!]] }), "Invited. Send them this page's link.").then((r) => r && setText(""))}
        disabled={!w.address || !!send.busy}
        className="btn btn-gold h-10 w-full"
      >
        {send.busy ?? "Invite"}
      </button>
      {w.looking && <p className="text-[12px] text-muted">Looking up the name…</p>}
      {w.unknown && text && <p className="text-[12px] text-muted">Enter a 0x… wallet or a name.ely.</p>}
      {w.address && (
        <button type="button" onClick={() => void send.run((x) => x({ ...kitty, functionName: "uninvite", args: [f.id, w.address!] }), "Invite taken back.")} disabled={!!send.busy} className="text-[12px] text-muted hover:text-amber">
          Take back an invite to this wallet instead
        </button>
      )}
      <div className="border-t border-line pt-2.5">
        {!sure ? (
          <button type="button" onClick={() => setSure(true)} className="btn h-10 w-full">
            Close the kitty
          </button>
        ) : (
          <div className="flex gap-2">
            <button type="button" onClick={() => void send.run((x) => x({ ...kitty, functionName: "close", args: [f.id] }), "Closed. Members can now take their share.").then(() => setSure(false))} disabled={!!send.busy} className="btn h-10 flex-1 border-amber/60 text-amber">
              {send.busy ?? "Yes, close it"}
            </button>
            <button type="button" onClick={() => setSure(false)} className="btn h-10">
              Back
            </button>
          </div>
        )}
      </div>
    </Box>
  );
}

function Claims({ f, m, list, me, t, names, voteS }: { f: Fund; m: TokenMeta; list: Claim[]; me?: Member; t: number; names: Names; voteS: Send }) {
  const { address } = useAccount();
  const voteOf = useVotes(
    list.map((c) => c.id),
    address,
  );
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Claims · {f.claims}</span>
      {list.length === 0 && <p className="text-[13px] text-muted">No claims yet. A member who needs help files one; the others vote.</p>}
      {list.map((c) => {
        const st = claimStatus(c, t);
        const mine = same(c.claimant, address);
        const v = voteOf(c.id);
        const canVote = !!me && voting(c, t) && !!t && !f.closed && !mine && v === 0 && paidUp(f, me, t) && me.joinedAt < c.openedAt;
        const ended = c.state === CLAIM.Open && !!t && t >= c.endsAt;
        const capped = c.amount > capOf(f) ? capOf(f) : c.amount;
        return (
          <div key={c.id.toString()} className="space-y-2 border border-line bg-panel-2 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="num text-[16px] font-semibold text-text">{coinText(c.state === CLAIM.Paid ? c.paid : c.amount, m)}</p>
                <p className="num text-[11.5px] text-muted">
                  #{c.id.toString()} · for{" "}
                  <Link href={`/wallet/${c.claimant}`} className="text-soft hover:text-sea">
                    {who(names, c.claimant, address)}
                  </Link>{" "}
                  · {t ? dayText(c.openedAt) : "…"}
                </p>
              </div>
              <span className={`chip ${toneClass[st.tone]}`}>{st.text}</span>
            </div>
            <p className="whitespace-pre-line break-words text-[13.5px] leading-relaxed text-soft">{c.reason}</p>
            <p className="num text-[12px] text-muted">
              {c.yes} yes · {c.no} no · {c.voters} could vote
              {voting(c, t) && t ? ` · ends ${until(c.endsAt, t)}` : ""}
              {v ? ` · you said ${v === 1 ? "yes" : "no"}` : ""}
            </p>
            {canVote && (
              <div className="flex gap-2">
                <button type="button" onClick={() => void voteS.run((w) => w({ ...kitty, functionName: "vote", args: [c.id, true] }), "Your yes is in.")} disabled={!!voteS.busy} className="btn btn-gold h-10 flex-1">
                  {voteS.busy ?? "Yes, pay it"}
                </button>
                <button type="button" onClick={() => void voteS.run((w) => w({ ...kitty, functionName: "vote", args: [c.id, false] }), "Your no is in.")} disabled={!!voteS.busy} className="btn h-10 flex-1">
                  No
                </button>
              </div>
            )}
            {ended && (
              <button
                type="button"
                onClick={() => void voteS.run((w) => w({ ...kitty, functionName: "settle", args: [c.id] }), passes(c) && !f.closed ? "Paid out." : "Finished: not paid.")}
                disabled={!!voteS.busy}
                className="btn btn-gold h-10 w-full"
              >
                {voteS.busy ?? (passes(c) && !f.closed ? `Pay out ${coinText(capped, m)}` : "Finish it (not paid)")}
              </button>
            )}
            {mine && c.state === CLAIM.Open && (
              <button type="button" onClick={() => void voteS.run((w) => w({ ...kitty, functionName: "withdrawClaim", args: [c.id] }), "Claim withdrawn.")} disabled={!!voteS.busy} className="text-[12px] text-muted hover:text-amber">
                Withdraw this claim
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Members({ f, m, list, t, names, isAdmin, admin }: { f: Fund; m: TokenMeta; list: Member[]; t: number; names: Names; isAdmin: boolean; admin: Send }) {
  const { address } = useAccount();
  const [removing, setRemoving] = useState<Address | null>(null);
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Members · {f.members}</span>
      {list.length === 0 && <p className="text-[13px] text-muted">{f.closed ? "Everyone has left." : "Nobody has joined yet."}</p>}
      <div className="divide-y divide-line border border-line empty:hidden">
        {list.map((x) => {
          const behind = t ? behindBy(f, x, t) : 0;
          return (
            <div key={x.wallet} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5">
              <div className="min-w-0">
                <Link href={`/wallet/${x.wallet}`} className="num block truncate text-[13px] text-soft hover:text-sea">
                  {who(names, x.wallet, address)}
                  {same(x.wallet, f.admin) ? " · admin" : ""}
                </Link>
                <span className="num text-[11.5px] text-muted">
                  share {amountText(x.share, m.decimals)} · paid in {amountText(x.paidIn, m.decimals)}
                  {x.received ? ` · got ${amountText(x.received, m.decimals)}` : ""}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className={`chip ${behind ? toneClass.amber : toneClass.sea}`}>{!t ? "…" : behind ? `${behind} behind` : "Paid up"}</span>
                {isAdmin && !same(x.wallet, address) && (
                  <button type="button" onClick={() => setRemoving(removing === x.wallet ? null : x.wallet)} className="text-[12px] text-muted hover:text-amber">
                    Remove
                  </button>
                )}
              </div>
              {removing === x.wallet && (
                <div className="flex w-full gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void admin.run((w) => w({ ...kitty, functionName: "remove", args: [f.id, x.wallet] }), "Removed. Their share was paid to them.").then(() => setRemoving(null))}
                    disabled={!!admin.busy}
                    className="btn h-9 flex-1 border-amber/60 text-amber"
                  >
                    {admin.busy ?? `Remove, paying them ${coinText(x.share, m)}`}
                  </button>
                  <button type="button" onClick={() => setRemoving(null)} className="btn h-9">
                    Back
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Rules({ f, m }: { f: Fund; m: TokenMeta }) {
  const lines = [
    `The pot is held by the Kitty contract, not by the admin. It only moves by these rules.`,
    `Each member pays ${coinText(f.dues, m)} ${perText(f.period)}. Members who are behind pay what they missed before they can claim or vote.`,
    `A claim can be up to ${pct(f.capBps)} of the pot. Members who joined before it was filed vote; it's paid if more than half of them say yes when the vote ends, or at once if all of them do.`,
    "Every member owns a share of the pot in proportion to what they paid in. Anyone can leave at any time with their share, including while a claim they disagree with is being voted on.",
    "The admin invites members and can remove one, who is then paid their share. The admin can't take money out of the pot.",
    "The contract enforces the votes, not whether a claim is true. Only join a kitty with people you know.",
  ];
  return (
    <div className="panel space-y-2 p-4 sm:p-5">
      <span className="label block">How the pot is kept</span>
      <ul className="space-y-1.5 text-[13px] leading-relaxed text-soft">
        {lines.map((l) => (
          <li key={l} className="flex gap-2.5">
            <span className="num text-gold">›</span>
            {l}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Payments the connected wallet didn't accept wait in the contract until it withdraws them. */
export function OwedBox({ token, m }: { token: Address; m: TokenMeta }) {
  const { address } = useAccount();
  const [owed] = useOwed(address, [token]);
  const w = useSend();
  if (!address || !owed?.amount) return w.msg ? <Note msg={w.msg} /> : null;
  return (
    <Box title="Waiting for you" tone="amber">
      <p className="text-[12.5px] text-muted">{coinText(owed.amount, m)} couldn&apos;t be pushed to your wallet, so it&apos;s kept for you here.</p>
      <button type="button" onClick={() => void w.run((x) => x({ ...kitty, functionName: "withdraw", args: [address, [token]] }), "Withdrawn.")} disabled={!!w.busy} className="btn h-10 w-full">
        {w.busy ?? "Withdraw"}
      </button>
      <Note msg={w.msg} />
    </Box>
  );
}
