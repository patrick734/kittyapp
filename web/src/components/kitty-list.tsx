"use client";

import Link from "next/link";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { lastIds, useNames } from "@/lib/coins";
import { short } from "@/lib/format";
import { useMounted, useNow } from "@/lib/hooks";
import { amountText, behindBy, fundStatus, perText, same, toneClass, useFundCount, useFunds, useFundsOf, useMemberships, useTokenMeta, type Fund } from "@/lib/kitty";
import { Section } from "./ui";

/** Kitties as rows: name, what members pay, the pot, status. `tag` adds a per-row note (e.g. the wallet's standing). */
export function KittyRows({ list, empty, tag }: { list: Fund[]; empty: string; tag?: (f: Fund) => { text: string; tone: keyof typeof toneClass } | null }) {
  const names = useNames(list.map((f) => f.admin));
  const meta = useTokenMeta(list.map((f) => f.token));
  if (!list.length) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line border border-line">
      {list.map((f) => {
        const st = tag?.(f) ?? fundStatus(f);
        const m = meta(f.token);
        return (
          <Link key={f.id.toString()} href={`/k/${f.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-3 hover:bg-panel-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] text-text">
                <span className="num text-[12px] text-dim">#{f.id.toString()} </span>
                {f.name}
              </span>
              <span className="num block truncate text-[11.5px] text-muted">
                {amountText(f.dues, m.decimals)} {m.symbol} {perText(f.period)} · {f.members} {f.members === 1 ? "member" : "members"} · run by {names(f.admin) ?? short(f.admin)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span className="num text-[13px] text-text">
                {amountText(f.pot, m.decimals)} {m.symbol}
              </span>
              <span className={`chip ${toneClass[st.tone]}`}>{st.text}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** The newest kitties on the contract. */
export function Latest({ index }: { index: string }) {
  const { count, loading } = useFundCount();
  const ids = lastIds(count, SITE.kitty.latest);
  const { list, loading: listLoading } = useFunds(ids);
  return (
    <Section id="kitties" index={index} title="Latest kitties" right={count ? <span className="num text-[11.5px] text-muted">{count.toString()} in all</span> : undefined}>
      {!IS_LIVE ? (
        <p className="text-[13px] text-muted">Kitties appear here once the contract is live.</p>
      ) : loading || listLoading ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : (
        <KittyRows list={list} empty="No kitties yet. Start the first one above." />
      )}
      <p className="mt-2 text-[12px] text-muted">Kitties are invite-only: you can see them all, but only people the admin invites can join.</p>
    </Section>
  );
}

/** The connected wallet's kitties. */
export function Mine({ index }: { index: string }) {
  const { address } = useAccount();
  const off = !IS_LIVE ? "This fills in once the contract is live." : !address ? "Connect your wallet to see your kitties and invites." : null;
  return (
    <Section id="mine" index={index} title="Your kitties">
      {off ? <p className="text-[13px] text-muted">{off}</p> : <WalletKitties wallet={address!} you />}
    </Section>
  );
}

/** Kitties a wallet is in, is invited to, or runs. */
export function WalletKitties({ wallet, you = false }: { wallet: Address; you?: boolean }) {
  const { ids, loading } = useFundsOf(wallet);
  const { list, loading: fl } = useFunds(ids);
  const member = useMemberships(ids, wallet);
  const now = useNow();
  const mounted = useMounted();
  if (!IS_LIVE) return <p className="text-[13px] text-muted">Kitties appear here once the contract is live.</p>;
  if (loading || fl) return <p className="text-[13px] text-muted">Loading…</p>;
  const t = mounted ? now : 0;
  const tag = (f: Fund) => {
    const m = member(f.id);
    if (m?.active) {
      const b = t ? behindBy(f, m, t) : 0;
      return f.closed ? { text: "Closed · take your share", tone: "amber" as const } : b ? { text: `Member · ${b} behind`, tone: "amber" as const } : { text: "Member · paid up", tone: "sea" as const };
    }
    if (m?.invited && !f.closed) return { text: "Invited", tone: "gold" as const };
    if (same(f.admin, wallet)) return { text: "Runs it", tone: "dim" as const };
    return { text: f.closed ? "Left · closed" : "Left", tone: "dim" as const };
  };
  return (
    <div>
      <span className="label mb-2 block">
        {you ? "Kitties you're in, invited to or run" : "Kitties"}
        {list.length ? ` · ${list.length}` : ""}
      </span>
      <KittyRows list={list} tag={tag} empty={you ? "None yet. Start one above, or ask a friend to invite this wallet." : "None."} />
    </div>
  );
}
