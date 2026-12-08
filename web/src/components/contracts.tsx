"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts({ index }: { index: string }) {
  const a = SITE.addresses;
  const K = SITE.kitty;
  const rows: [string, string][] = [
    ["Kitty", a.kitty],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Each kitty's pot sits in the Kitty contract, not with its admin. Nobody can take money out except by the rules below, including the Kitty team.",
    "Members pay a fixed amount each period. Anyone behind pays what they missed before they can claim or vote.",
    `A paid-up member can ask for up to the kitty's cap (${K.minCapPct}% to ${K.maxCapPct}% of the pot, set when it starts). Members who joined before the claim vote; it's paid if more than half of them say yes when the vote ends, or at once if all of them do.`,
    "Each member owns a share of the pot in proportion to what they paid in, so someone joining later owns exactly what they paid. Claims come out of everyone's share.",
    "Any member can leave at any time with their share, also while a claim is being voted on. The admin can remove a member, who is then paid their share.",
    "Members can vote to close a kitty (more than half), or the admin can. Then everyone takes their share.",
    "The fee is set when a kitty starts (0.5% now, never above 2%) and is taken only from HYPE paid out on claims. Payments, leaving and closing carry no fee.",
    "The team can change only the fee for kitties started later. Nobody can change a kitty once it's started.",
  ];
  return (
    <Section id="contracts" index={index} title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="space-y-3 self-start">
          <div className="divide-y divide-line border border-line">
            {rows.map(([label, addr]) => (
              <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
                <span className="text-[13px] text-soft">{label}</span>
                {addr ? (
                  <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                    {addr} ↗
                  </a>
                ) : (
                  <span className="num text-[11.5px] text-dim">at launch</span>
                )}
              </div>
            ))}
          </div>
          <p className="text-[12px] leading-relaxed text-muted">
            The contract makes sure money only moves by the rules above. It can&apos;t tell whether a claim is true, and a majority can vote through claims the rest
            disagree with; the rest can always leave with their share first. Only join a kitty with people you know.
          </p>
        </div>
      </div>
    </Section>
  );
}
