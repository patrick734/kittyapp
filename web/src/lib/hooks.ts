"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError, type TransactionReceipt } from "viem";
import { useAccount, useConnect, useSwitchChain } from "wagmi";
import { ELYSIUM } from "@/config/site";

/** A clock that ticks every second, for countdowns. */
export function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** False on the server and in the first render, true after: for anything that depends on the browser's clock or time zone. */
export const useMounted = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

/** Connected, and on Elysium: connects or switches (adding the network to the wallet if needed) first. */
export function useReadyWallet() {
  const { address, isConnected, chainId } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { switchChainAsync } = useSwitchChain();
  const onElysium = chainId === ELYSIUM.id;
  const ensure = async () => {
    if (!isConnected) {
      const c = connectors[0];
      if (!c) throw new Error("No browser wallet found. Install MetaMask, Rabby or OKX Wallet.");
      await connectAsync({ connector: c, chainId: ELYSIUM.id });
    }
    if (chainId !== ELYSIUM.id) await switchChainAsync({ chainId: ELYSIUM.id });
  };
  return { address, isConnected, onElysium, ensure };
}

const FRIENDLY: Record<string, string> = {
  BadFund: "There's no kitty with that number.",
  BadClaim: "There's no claim with that number.",
  BadTerms: "Check the settings: a real coin, an amount above 0, a period of 1 to 90 days, a vote of 1 to 14 days, a cap of 5% to 50% and a wait of up to 12 periods.",
  BadText: "Check the text: a name of 1 to 60 characters, a description up to 600, and a reason of 1 to 280.",
  BadAmount: "Check the amount: the exact payment, up to 12 periods ahead, a claim no bigger than the cap, and a coin that doesn't take a cut on transfer.",
  NotAllowed: "Your wallet can't do that here. It may not be invited or a member, not be paid up, not be the admin, or have already voted.",
  NotNow: "That can't be done right now. The kitty may be closed, your waiting time not over, your last claim not finished, or the vote still open. Refresh to see where it stands.",
  Full: "This kitty already has the most members it can (100).",
  NothingOwed: "There's nothing waiting for that wallet.",
  TransferFailed: "A payment couldn't be delivered. Nothing was changed.",
  InvalidConfig: "That setting isn't allowed.",
};

/** Turns wallet and contract errors into a sentence anyone can act on. */
export function explain(e: unknown): string {
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError)) return "You cancelled it in your wallet.";
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const name = revert?.data?.errorName;
    if (name && FRIENDLY[name]) return FRIENDLY[name];
    if (/insufficient funds/i.test(e.message)) return "Not enough HYPE in your wallet for gas.";
    return e.shortMessage || e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong.";
}

/**
 * Waits for a transaction and throws if it reverted. (Waiting alone resolves for a reverted transaction too, which
 * would let the site report success for something that didn't happen.)
 */
export async function confirmed(
  pc: {
    waitForTransactionReceipt: (a: { hash: `0x${string}` }) => Promise<TransactionReceipt>;
  },
  hash: `0x${string}`,
) {
  const r = await pc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("The transaction failed on-chain, so nothing changed. Refresh and check the details, then try again.");
  return r;
}
