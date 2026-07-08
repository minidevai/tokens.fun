"use client";

/**
 * Ensure the connected wallet is on `targetChainId`. Generalizes the old
 * Base-only hook: all chain params (hex id, name, native currency, RPC,
 * explorer) come from the chain registry, so the same hook works for Base and
 * Arbitrum (and any future chain we add to the registry).
 */
import { useCallback, useEffect, useState } from "react";
import { useWallets } from "@privy-io/react-auth";
import { getChainConfig } from "@/lib/chains/registry";

export function useEnsureNetwork(targetChainId: number) {
  const { wallets } = useWallets();
  const [isCorrectNetwork, setIsCorrectNetwork] = useState(true);
  const [isSwitching, setIsSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const cfg = getChainConfig(targetChainId);

  const addChainParams = {
    chainId: cfg.chainIdHex,
    chainName: cfg.displayName,
    nativeCurrency: cfg.nativeCurrency,
    rpcUrls: cfg.rpcUrls,
    blockExplorerUrls: [cfg.blockExplorer.url],
  };

  const switchTo = useCallback(async (): Promise<boolean> => {
    if (!wallets.length) return false;
    const provider = await wallets[0].getEthereumProvider();
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: cfg.chainIdHex }],
      });
      return true;
    } catch (err: unknown) {
      // 4902 = chain not added to the wallet yet
      if ((err as { code?: number })?.code === 4902) {
        await provider.request({
          method: "wallet_addEthereumChain",
          params: [addChainParams],
        });
        return true;
      }
      throw err;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets, cfg.chainIdHex]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;

    const checkAndSwitch = async () => {
      if (!wallets.length) {
        setIsCorrectNetwork(true);
        return;
      }
      try {
        const provider = await wallets[0].getEthereumProvider();
        const raw = await provider.request({ method: "eth_chainId" });
        const current = parseInt(raw as string, 16);
        if (current === targetChainId) {
          setIsCorrectNetwork(true);
          setSwitchError(null);
          return;
        }
        setIsCorrectNetwork(false);
        setIsSwitching(true);
        setSwitchError(null);
        try {
          await switchTo();
          setIsCorrectNetwork(true);
          setSwitchError(null);
        } catch {
          setSwitchError(
            `Failed to switch to ${cfg.displayName}. Please switch manually in your wallet.`,
          );
          setIsCorrectNetwork(false);
        } finally {
          setIsSwitching(false);
        }
      } catch (err) {
        console.error("[useEnsureNetwork] check failed:", err);
        setIsCorrectNetwork(false);
      }
    };

    checkAndSwitch();

    if (wallets.length) {
      (async () => {
        const provider = await wallets[0].getEthereumProvider();
        const handleChainChanged = (raw: unknown) => {
          const hex = typeof raw === "string" ? raw : (raw as { chainId?: string })?.chainId;
          if (!hex) return;
          if (parseInt(hex, 16) === targetChainId) {
            setIsCorrectNetwork(true);
            setSwitchError(null);
          } else {
            setIsCorrectNetwork(false);
            checkAndSwitch();
          }
        };
        provider.on("chainChanged", handleChainChanged);
        cleanup = () => provider.removeListener("chainChanged", handleChainChanged);
      })();
    }

    return () => cleanup?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets, targetChainId]);

  const retrySwitchNetwork = useCallback(async () => {
    if (!wallets.length) return;
    setIsSwitching(true);
    setSwitchError(null);
    try {
      await switchTo();
      setIsCorrectNetwork(true);
      setSwitchError(null);
    } catch (err) {
      console.error("[useEnsureNetwork] retry failed:", err);
      setSwitchError(
        `Failed to switch to ${cfg.displayName}. Please switch manually in your wallet.`,
      );
      setIsCorrectNetwork(false);
    } finally {
      setIsSwitching(false);
    }
  }, [wallets, switchTo, cfg.displayName]);

  return { isCorrectNetwork, isSwitching, switchError, retrySwitchNetwork };
}
