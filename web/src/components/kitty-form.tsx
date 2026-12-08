"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAddress, parseEventLogs, type Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { kittyAbi } from "@/lib/abis";
import { kitty } from "@/lib/coins";
import { explain, useReadyWallet } from "@/lib/hooks";
import { DAY, HYPE, coinText, daysText, perText, periodText, textBytes, toUnits, useTokenMeta } from "@/lib/kitty";
import { Note, chip, useSend } from "./send";

const input = "h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60";

function Chips<T extends number>({ label, options, value, set, text }: { label: string; options: readonly T[]; value: T; set: (v: T) => void; text: (v: T) => string }) {
  return (
    <div className="space-y-1.5">
      <span className="label block">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o} type="button" onClick={() => set(o)} className={chip(value === o)}>
            {text(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Start a kitty: its name, what each member pays and how often, and the rules for claims. */
export function KittyForm() {
  const router = useRouter();
  const { address } = useAccount();
  const C = SITE.kitty;
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [coinMode, setCoinMode] = useState<"hype" | "coin">("hype");
  const [coinIn, setCoinIn] = useState("");
  const [duesIn, setDuesIn] = useState("");
  const [period, setPeriod] = useState<number>(C.defaultPeriod);
  const [vote, setVote] = useState<number>(C.defaultVote);
  const [cap, setCap] = useState<number>(C.defaultCap);
  const [wait, setWait] = useState<number>(C.defaultWait);
  const feeBps = Number((useReadContract({ ...kitty, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0);
  const send = useSend();
  const { ensure } = useReadyWallet();
  const [connectErr, setConnectErr] = useState<string | null>(null);

  const token: Address | undefined = coinMode === "hype" ? HYPE : isAddress(coinIn.trim()) ? (coinIn.trim() as Address) : undefined;
  const meta = useTokenMeta(token && token !== HYPE ? [token] : []);
  const m = token ? meta(token) : undefined;
  const dues = m?.ok ? toUnits(duesIn, m.decimals) : undefined;
  const sym = m?.ok ? m.symbol : "";

  const problem = !IS_LIVE
    ? "Kitty isn't live yet."
    : !name.trim()
      ? "Give the kitty a name."
      : textBytes(name.trim()) > C.maxName
        ? `Keep the name to ${C.maxName} characters.`
        : textBytes(about.trim()) > C.maxAbout
          ? `Keep the description to ${C.maxAbout} characters.`
          : coinMode === "coin" && !token
            ? "Paste the coin's address."
            : !m?.ok
              ? "That address isn't a coin on Elysium."
              : dues === undefined
                ? "Enter what each member pays."
                : null;

  const create = () =>
    send
      .run(
        (w) =>
          w({
            ...kitty,
            functionName: "create",
            args: [{ token: token!, dues: dues!, period: period * DAY, votePeriod: vote * DAY, capBps: cap * 100, waitPeriods: wait, name: name.trim(), about: about.trim() }],
          }),
        "Your kitty is set up. Opening it…",
      )
      .then((r) => {
        if (!r) return;
        const ev = parseEventLogs({ abi: kittyAbi, logs: r.logs, eventName: "Created" })[0];
        if (ev) router.push(`/k/${ev.args.id}`);
      });
  const connect = async () => {
    try {
      await ensure();
    } catch (e) {
      setConnectErr(explain(e));
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <span className="label block">Kitty</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Flat 4 emergency fund" aria-label="name" className={`mt-1.5 ${input}`} />
      </div>
      <div>
        <span className="label block">Who it&apos;s for and what it covers (optional)</span>
        <textarea
          value={about}
          onChange={(e) => setAbout(e.target.value)}
          rows={2}
          placeholder="e.g. The six of us. Medical bills, a lost job, urgent repairs. Not holidays."
          aria-label="about"
          className="mt-1.5 w-full resize-y border border-line bg-panel-2 px-3 py-2 text-[13.5px] leading-relaxed outline-none focus:border-gold/60"
        />
      </div>

      <div className="space-y-1.5">
        <span className="label block">Each member pays</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setCoinMode("hype")} className={chip(coinMode === "hype")}>
            HYPE
          </button>
          <button type="button" onClick={() => setCoinMode("coin")} className={chip(coinMode === "coin")}>
            Another coin
          </button>
        </div>
        {coinMode === "coin" && <input value={coinIn} onChange={(e) => setCoinIn(e.target.value.trim())} placeholder="0x… coin address" aria-label="coin" spellCheck={false} className={`num ${input}`} />}
        <div className="flex items-center gap-2">
          <input value={duesIn} onChange={(e) => setDuesIn(e.target.value)} placeholder="e.g. 1" inputMode="decimal" aria-label="dues" className={`num ${input}`} />
          <span className="num w-24 flex-none truncate text-[13px] text-soft">{sym || "—"}</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Chips label="Every" options={C.periods} value={period} set={setPeriod} text={(d) => periodText(d * DAY)} />
        <Chips label="Wait before a first claim" options={C.waits} value={wait} set={setWait} text={(n) => (n === 0 ? "No wait" : daysText(n * period))} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Chips label="Largest claim" options={C.caps} value={cap} set={setCap} text={(p) => `${p}% of the pot`} />
        <Chips label="Votes last" options={C.votes} value={vote} set={setVote} text={daysText} />
      </div>

      {!problem && m && dues !== undefined && (
        <div className="border border-line bg-panel-2 px-3.5 py-3 text-[13px] leading-relaxed text-soft">
          Each member pays <b className="text-gold">{coinText(dues, m)}</b> {perText(period * DAY)}, starting when they join; anyone behind pays what they missed
          before they can claim or vote. {wait === 0 ? "From the day they join" : `After ${daysText(wait * period)} in`}, a paid-up member can ask
          for up to {cap}% of the pot. Members vote for {daysText(vote)}; more than half saying yes pays it (everyone saying yes pays it at once). Anyone can leave
          with their share of the pot at any time. {token === HYPE ? `${feeBps / 100}% of each claim paid goes to the fee vault.` : "No fee."} You&apos;re the admin: you
          invite members, and you join like everyone else.
        </div>
      )}

      {!address ? (
        <button type="button" onClick={() => void connect()} className="btn btn-gold h-11 w-full">
          Connect wallet
        </button>
      ) : (
        <button type="button" onClick={() => void create()} disabled={!!problem || !!send.busy} className="btn btn-gold h-11 w-full">
          {send.busy ?? "Start the kitty"}
        </button>
      )}
      {problem && !send.busy && <p className="text-[12px] text-muted">{problem}</p>}
      {connectErr && <p className="text-[12px] text-amber">{connectErr}</p>}
      <Note msg={send.msg} />
    </div>
  );
}
