import { CallData, ec, hash } from "starknet";
import { normalizeStarknetAddress, OZ_ACCOUNT_CLASS } from "./contracts";
import type { StoredAutomationSession } from "./walletStorage";

const STARK_ORDER =
  0x0800000000000010ffffffffffffffffb781126dcae7b2321e66a241adc64d2fn;

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

export interface DiscoveredEvmWallet {
  rdns: string;
  name: string;
  icon?: string;
  provider: Eip1193Provider;
}

interface Eip6963AnnounceDetail {
  info: { rdns: string; name: string; icon?: string };
  provider: Eip1193Provider;
}

interface InjectedEthereum extends Eip1193Provider {
  isMetaMask?: boolean;
  isRabby?: boolean;
  isCoinbaseWallet?: boolean;
  isRainbow?: boolean;
  providers?: InjectedEthereum[];
}

interface InjectedStarknet {
  enable: (options?: { starknetVersion?: string }) => Promise<string[]>;
  selectedAddress?: string;
  account?: { address?: string };
  icon?: string | { dark?: string; light?: string };
}

declare global {
  interface Window {
    ethereum?: InjectedEthereum;
    starknet_argentX?: InjectedStarknet;
    starknet_braavos?: InjectedStarknet;
  }
}

export function discoverEvmWallets(): Promise<DiscoveredEvmWallet[]> {
  return new Promise((resolve) => {
    const found = new Map<string, DiscoveredEvmWallet>();

    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<Eip6963AnnounceDetail>).detail;
      if (detail?.info?.name && detail.provider) {
        found.set(detail.info.rdns || detail.info.name, {
          rdns: detail.info.rdns || detail.info.name,
          name: detail.info.name,
          icon: detail.info.icon,
          provider: detail.provider,
        });
      }
    };

    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));

    setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
      if (found.size === 0 && window.ethereum) {
        const legacyList = window.ethereum.providers?.length
          ? window.ethereum.providers
          : [window.ethereum];
        for (const p of legacyList) {
          const name = p.isRabby
            ? "Rabby Wallet"
            : p.isCoinbaseWallet
              ? "Coinbase Wallet"
              : p.isRainbow
                ? "Rainbow"
                : p.isMetaMask
                  ? "MetaMask"
                  : "Browser EVM Wallet";
          found.set(name, { rdns: name.toLowerCase(), name, provider: p });
        }
      }
      resolve([...found.values()]);
    }, 120);
  });
}

function resolveStarknetIcon(
  raw?: string | { dark?: string; light?: string }
): string | undefined {
  if (!raw) return undefined;
  if (typeof raw === "string") return raw;
  return raw.dark || raw.light || undefined;
}

export function discoverStarknetWallets(): {
  id: "argentX" | "braavos";
  name: string;
  detected: boolean;
  icon?: string;
}[] {
  return [
    {
      id: "argentX",
      name: "Argent X",
      detected: Boolean(window.starknet_argentX),
      icon: resolveStarknetIcon(window.starknet_argentX?.icon),
    },
    {
      id: "braavos",
      name: "Braavos",
      detected: Boolean(window.starknet_braavos),
      icon: resolveStarknetIcon(window.starknet_braavos?.icon),
    },
  ];
}

function toHexString(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function reduceToStarkPrivateKey(seedBigInt: bigint): string {
  const scalar = (seedBigInt % (STARK_ORDER - 1n)) + 1n;
  return "0x" + scalar.toString(16).padStart(64, "0");
}

function deriveOzFromPrivateKey(privateKey: string): {
  privateKey: string;
  publicKey: string;
  automationAddress: string;
} {
  const publicKey = ec.starkCurve.getStarkKey(privateKey);
  const calldata = CallData.compile({ publicKey });
  const rawAddress = hash.calculateContractAddressFromHash(
    publicKey,
    OZ_ACCOUNT_CLASS,
    calldata,
    0
  );
  const automationAddress = normalizeStarknetAddress(rawAddress) ?? rawAddress;
  return { privateKey, publicKey, automationAddress };
}

function utf8ToHex(str: string): string {
  return "0x" + toHexString(new TextEncoder().encode(str));
}

export async function connectEvmAndDerive(
  provider: Eip1193Provider,
  providerName: string
): Promise<Omit<StoredAutomationSession, "destinationAddress" | "destinationStatus">> {
  const accounts = (await provider.request({
    method: "eth_requestAccounts",
  })) as string[] | undefined;
  const evmAddress = accounts?.[0];
  if (!evmAddress || !/^0x[0-9a-fA-F]{40}$/.test(evmAddress)) {
    throw new Error("No valid EVM account returned by wallet.");
  }

  const normalizedEvm = evmAddress.toLowerCase();
  const message = [
    "LS Grinder - Derive Local Starknet Automation Wallet",
    "Version: 1",
    "Network: Starknet Mainnet",
    `Signer: ${normalizedEvm}`,
    "",
    "Signing this message creates your local Starknet automation wallet in this browser.",
    "Only your wallet can derive or control it. No gas is spent.",
  ].join("\n");

  const signature = (await provider.request({
    method: "personal_sign",
    params: [utf8ToHex(message), evmAddress],
  })) as string;

  if (!signature || typeof signature !== "string") {
    throw new Error("Wallet did not return a signature.");
  }

  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`ls-grinder:starknet-oz:v1:${signature}`)
  );
  const seed = BigInt("0x" + toHexString(new Uint8Array(digest)));
  const privateKey = reduceToStarkPrivateKey(seed);
  const oz = deriveOzFromPrivateKey(privateKey);

  return {
    signerType: "evm",
    signerProvider: providerName,
    signerAddress: normalizedEvm,
    privateKey: oz.privateKey,
    publicKey: oz.publicKey,
    automationAddress: oz.automationAddress,
    createdAt: new Date().toISOString(),
  };
}

export async function connectStarknetAndCreate(
  walletId: "argentX" | "braavos"
): Promise<Omit<StoredAutomationSession, "destinationStatus">> {
  const injected =
    walletId === "argentX" ? window.starknet_argentX : window.starknet_braavos;
  const label = walletId === "argentX" ? "Argent X" : "Braavos";
  if (!injected) {
    throw new Error(`${label} extension was not found in this browser.`);
  }

  const accounts = await injected.enable({ starknetVersion: "v5" });
  const rawAddr = accounts?.[0] || injected.selectedAddress || injected.account?.address;
  const signerAddress = rawAddr ? normalizeStarknetAddress(rawAddr) : null;
  if (!signerAddress) {
    throw new Error(`${label} did not return a valid Starknet address.`);
  }

  const randomBytes = crypto.getRandomValues(new Uint8Array(32));
  const seed = BigInt("0x" + toHexString(randomBytes));
  const privateKey = reduceToStarkPrivateKey(seed);
  const oz = deriveOzFromPrivateKey(privateKey);

  return {
    signerType: "starknet",
    signerProvider: label,
    signerAddress,
    destinationAddress: signerAddress,
    privateKey: oz.privateKey,
    publicKey: oz.publicKey,
    automationAddress: oz.automationAddress,
    createdAt: new Date().toISOString(),
  };
}
