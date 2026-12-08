import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

const N = ({ children }: { children: React.ReactNode }) => <span className="num">{children}</span>;

export default function Docs() {
  const t = SITE.brand.ticker;
  const K = SITE.kitty;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Kitty does",
      body: (
        <p>
          Kitty runs shared emergency funds on Elysium (chain {ELYSIUM.id}). A group of people who know each other pay a fixed amount into a pot every week, two weeks or
          month, in HYPE or any coin. When one of them needs help, they file a claim; the others vote, and if more than half say yes, the contract pays it. Anyone can leave
          at any time with their share of the pot. It&apos;s mutual aid between people who trust each other, not insurance: nothing is guaranteed beyond what the members vote
          for.
        </p>
      ),
    },
    {
      id: "start",
      title: "Starting a kitty",
      body: (
        <Bullets
          items={[
            <>
              <b>Name</b> (up to {K.maxName} characters) and <b>what it covers</b> (up to {K.maxAbout}). Both are public on-chain and can&apos;t be changed later.
            </>,
            <>
              <b>Payment</b>: what each member pays each period, in HYPE or any coin on Elysium. Coins that take a cut on transfer are refused. Periods can be{" "}
              {K.minPeriodDays} to {K.maxPeriodDays} days; the site offers a week, two weeks and 30 days.
            </>,
            <>
              <b>Largest claim</b>: {K.minCapPct}% to {K.maxCapPct}% of the pot at the time it&apos;s paid. No single claim can empty the pot.
            </>,
            <>
              <b>Votes</b>: how long members have to vote on a claim, {K.minVoteDays} to {K.maxVoteDays} days.
            </>,
            <>
              <b>Waiting time</b>: up to {K.maxWait} periods a new member must be in before their first claim, so nobody joins just to claim.
            </>,
            <>
              You become the <b>admin</b>: you invite members and can remove them. You join by paying, like everyone else. You can hand the admin role to another wallet,
              such as a shared wallet.
            </>,
          ]}
        />
      ),
    },
    {
      id: "pay",
      title: "Joining and paying",
      body: (
        <Bullets
          items={[
            <>An invited wallet joins by paying for the current period. Up to {K.maxMembers} members per kitty.</>,
            <>
              After that, each member pays for each period. Payments always start with the first period not yet paid, so a member who falls behind pays what they missed
              before they can claim or vote again. You can pay up to {K.maxAhead} periods ahead.
            </>,
            <>
              Each payment buys a share of the pot at what the pot holds then. So a member who joins after claims were paid owns exactly what they put in, and the earlier
              members carry the claims they voted for.
            </>,
          ]}
        />
      ),
    },
    {
      id: "claims",
      title: "Claims and votes",
      body: (
        <Bullets
          items={[
            <>
              A paid-up member whose waiting time is over files a claim: an amount up to the cap and a reason (up to {K.maxReason} characters, public forever). One claim at a
              time per member.
            </>,
            <>
              Members who joined before the claim was filed, are paid up, and aren&apos;t the claimant vote yes or no, once. If all of them vote yes, it&apos;s paid at once.
              Otherwise, when the vote ends, anyone can finish it: it&apos;s paid if more than half of those who could vote said yes. Exactly half isn&apos;t enough.
            </>,
            <>The amount paid is capped again at payout, at the kitty&apos;s cap of what the pot holds then. The claimant can withdraw a claim while it&apos;s open.</>,
          ]}
        />
      ),
    },
    {
      id: "leave",
      title: "Leaving, removing and closing",
      body: (
        <Bullets
          items={[
            <>
              Any member can leave at any time and takes their share of the pot. Because claims are only paid when the vote ends (unless everyone agrees), a member who
              disagrees with a claim can leave with their full share before it&apos;s paid.
            </>,
            <>The admin can remove a member, who is paid their share in the same way. The admin can&apos;t take money from the pot.</>,
            <>Members can vote to close the kitty; it closes once more than half have. The admin can also close it. After that there are no more payments or claims, and each member takes their share.</>,
            <>
              The contract enforces the votes, not whether a claim is true. A majority can vote through claims that the rest disagree with; the rest can always leave first.
              Only join a kitty with people you know.
            </>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          The fee is taken only from HYPE paid out on claims: 0.5% at launch, never above 2%, and fixed for each kitty when it starts. Coin kitties, payments, leaving and
          closing are free. The fee goes to the fee vault, which sends it only to the treasury. The owner of the contracts can change the fee for kitties started later, and
          nothing else. ${t} is Kitty&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Kitty", SITE.addresses.kitty],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <N>create(FundInput)</N> returns the kitty&apos;s id (<N>token</N> <N>address(0)</N> is HYPE; <N>period</N> and <N>votePeriod</N> in seconds; <N>capBps</N> in basis
          points). <N>invite(id, wallets)</N>, <N>uninvite</N>, <N>join(id)</N> and <N>pay(id, periods)</N> (send HYPE with them), <N>claim(id, amount, reason)</N>,{" "}
          <N>vote(claim, yes)</N>, <N>settle(claim)</N>, <N>withdrawClaim</N>, <N>leave</N>, <N>remove</N>, <N>voteClose</N>, <N>close</N>, <N>setAdmin</N>,{" "}
          <N>withdraw(wallet, tokens)</N>. Reads: <N>getFund(s)</N>, <N>getMember</N>, <N>getMembers</N> (with shares), <N>shareOf</N>, <N>currentPeriod</N>,{" "}
          <N>maxClaim</N>, <N>getClaim(s)</N>, <N>fundClaims(id, start, count)</N>, <N>voteOf</N>, <N>fundsOf</N>, <N>owed(Many)</N>, <N>fundCount</N>, <N>claimCount</N>.
          Events: <N>Created</N>, <N>Invited</N>, <N>Joined</N>, <N>Contributed</N>, <N>Left</N>, <N>ClaimOpened</N>, <N>Voted</N>, <N>ClaimSettled</N>,{" "}
          <N>ClaimWithdrawn</N>, <N>CloseVoted</N>, <N>Closed</N>, <N>AdminSet</N>, <N>Paid</N>, <N>Withdrawn</N>. Kitty pages are <N>/k/&lt;id&gt;</N>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Shared emergency funds: members pay in, vote on each other&apos;s claims, and can leave with their share at any time.</p>}
      sections={sections}
    />
  );
}
