/**
 * Every setting for the Kitty site lives here. Until the Kitty contract's address is set, the site shows its
 * pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Kitty",
    ticker: "KITTY",
    tagline: "Shared emergency funds on Elysium. Pay in together; members vote on who gets help; leave any time with your share.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    kitty: "0x08ff747072f467EFE4CfC39bdC07CE4670940135" as `0x${string}` | "",
    feeVault: "0x0cF691e9474f2e0b2DC6d85081cB476F0A89494e" as `0x${string}` | "",
    /** The $KITTY token, once launched on Montra. */
    token: "0xd763c3e42a4534a58e49b2e377d7d175c281db9f" as `0x${string}` | "",
  },
  /** Block Kitty was deployed at. */
  deployBlock: 20249471,

  /** ElyNames on Elysium, for typing wallets as name.ely and showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  kitty: {
    /** Must match the contract's limits. */
    maxName: 60,
    maxAbout: 600,
    maxReason: 280,
    maxMembers: 100,
    maxInvites: 50,
    maxAhead: 12,
    maxWait: 12,
    minCapPct: 5,
    maxCapPct: 50,
    minVoteDays: 1,
    maxVoteDays: 14,
    minPeriodDays: 1,
    maxPeriodDays: 90,
    /** Payment periods offered on the form, in days. */
    periods: [7, 14, 30],
    defaultPeriod: 30,
    /** Vote lengths offered, in days. */
    votes: [2, 3, 7],
    defaultVote: 3,
    /** Largest claim offered, as % of the pot. */
    caps: [10, 25, 50],
    defaultCap: 25,
    /** Periods a member waits before their first claim. */
    waits: [0, 1, 3],
    defaultWait: 1,
    /** Periods offered when paying ahead. */
    payAhead: [1, 3, 6, 12],
    /** Kitties shown on the home page, newest first. */
    latest: 12,
    /** Kitties listed per wallet page. */
    listed: 50,
    /** Claims shown per kitty page, newest first. */
    claimsShown: 50,
  },

  links: {
    /** The site's own address: share cards and links on X use it. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://kitty.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once the Kitty contract's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.kitty);
