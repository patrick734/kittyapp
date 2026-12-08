# Kitty ($KITTY)

Shared emergency funds on **Elysium mainnet** (chain 99901). A group of people who know each other pay a fixed amount
into a pot every week, two weeks or month, in HYPE or any coin. When one of them needs help, they file a claim and the
others vote; if more than half say yes, the contract pays it. Anyone can leave at any time with their share of the pot.
It's mutual aid between people who trust each other, not insurance.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Kitty`, `KittyFeeVault`, tests (incl. a fuzz test and a fork test), deploy and verify scripts |
| `web/` | Next.js site: start a kitty (HYPE or a coin, payment, period, claim cap, vote length, waiting time), each kitty's page (the pot, join with approval, pay or catch up, file a claim, vote, pay out or finish a claim, withdraw a claim, leave, vote to close, the admin's invites, removals and close, members with standing and shares, claims with votes, withdraw), latest kitties, yours, find, wallet pages, docs, terms, privacy |
| `brand/` | Token image, X profile picture and banner, and the script that renders them |

## How it works

- **Starting.** `create(FundInput)`: a payment (`dues`) in HYPE or a coin (coins that take a cut on transfer are
  refused), a period of 1–90 days, a vote of 1–14 days, a claim cap of 5–50% of the pot, a waiting time of 0–12
  periods before a member's first claim, a name up to 60 bytes and a description up to 600. The creator is the admin
  and is invited; they join like everyone else. `setAdmin` hands the role over.
- **Members.** The admin calls `invite(id, wallets)` (and `uninvite`). An invited wallet calls `join(id)`, paying for the
  current period. Up to 100 members.
- **Paying.** `pay(id, periods)` pays from the first unpaid period, so a member who fell behind pays what they missed
  first; up to 12 periods ahead. A member is paid up while `paidThrough` is past the current period.
- **Shares.** Each payment buys units at the pot's current value (`units × pot / totalUnits`), so a member who joins
  after claims were paid owns exactly what they put in. `shareOf` / `getMembers` show each member's share.
- **Claims.** A paid-up member past their waiting time, whose last claim is finished, calls `claim(id, amount, reason)`
  for up to the cap. Members who joined before it was filed, are paid up and aren't the claimant `vote` once. If all of
  them vote yes it's paid at once; otherwise, when the vote ends, anyone calls `settle`: paid if more than half of those
  who could vote said yes. The amount is capped again at payout. `withdrawClaim` cancels it.
- **Leaving.** `leave(id)` pays the member their share. The admin can `remove` a member, who is paid the same way. A
  claim of theirs still open ends. Because claims (other than unanimous ones) are paid only after the vote, a member
  who disagrees can leave with their full share first.
- **Closing.** `voteClose`: the kitty closes once more than half of its members have voted (leaving can tip it), or the
  admin calls `close`. No more payments or claims; members `leave` with their share.
- **Wallets that refuse payments.** HYPE is pushed with a gas limit; if a wallet refuses it or burns the gas, the amount
  is kept for that wallet (`owed`) and it calls `withdraw(wallet, tokens)` later. No wallet can block a payout or a
  departure.
- **Fees.** `feeBps` (0.5% at launch, capped at 2%) is fixed per kitty when it starts and taken only from HYPE paid out
  on claims. Payments, leaving, closing and coin kitties are free. It goes to `KittyFeeVault`, which sends only to the
  treasury.
- **Owner:** can change only the fee for kitties started later. It can't change a kitty or move anyone's money.

The contract enforces the votes, not whether a claim is true, and a majority can vote through claims the rest disagree
with. The site and docs say both, and that people should only join a kitty with people they know.

## Tests

```bash
cd contracts && npm install && forge test        # 18 tests incl. a fuzz test: the contract always holds exactly the pot, shares never add up to more than it, and everyone leaving empties it
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract KittyFork -vv
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, a live Jointly 2-of-3 shared wallet started a HYPE kitty, invited two members and joined it (through its
own proposals), filed a claim that both approved, and was paid 0.4975 HYPE at once with 0.0025 to the vault. A $ROOM
kitty paid a 75,000 claim and its three members left with their shares, leaving the contract empty.

The site was also tested end to end on a fork with browser wallets:
- the form asked for a name, refused one over 60 characters, and summed up "1 HYPE a month";
- the admin joined by paying, invited three wallets who joined (4 HYPE); a wallet that wasn't invited wasn't offered to join;
- a 2 HYPE claim was refused (cap 1); a 1 HYPE claim got 2 yes and 1 no, and after the vote a stranger paid it out:
  0.995 HYPE to the claimant, 0.005 to the vault;
- a 0.5 HYPE claim that everyone voted for was paid at once;
- a month later a member was shown as 1 payment behind and couldn't claim until they caught up;
- a member left with 0.625 HYPE; the admin removed another, who was paid 0.625; the last two voted to close and took
  1.625 and 0.625, leaving the contract empty;
- a $ROOM kitty: approvals and joins;
- the lists, Find with a pasted kitty link, and wallet pages; no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <kitty>`.
3. **Fill in `web/src/config/site.ts`** (`kitty`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $KITTY**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $KITTY launches**: set `addresses.token`.
