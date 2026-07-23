"use client";

/**
 * useEnsureNetwork — ensure the connected wallet is on `targetChainId`, prompting a
 * switch (or add-network) when it isn't. Chain name / RPC / explorer come from the
 * registry, so it works for any supported chain (Base, Robinhood, …).
 *
 * Generalized from the old Base-only useEnsureBaseNetwork; that hook is now a thin
 * `useEnsureNetwork(8453)` wrapper.
 */
import { useCallback, useEffect, useState } from "react";
import { useWallets } from "@privy-io/react-auth";
import { getChain } from "@/lib/chains/registry";

/* eslint-disable @typescript-eslint/no-explicit-any */

export function useEnsureNetwork(targetChainId: number) {
  const { wallets } = useWallets();
  const [isCorrectNetwork, setIsCorrectNetwork] = useState(true);
  const [isSwitching, setIsSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  const targetHex = `0x${targetChainId.toString(16)}`;

  const addChainParams = useCallback(() => {
    const c = getChain(targetChainId);
    return {
      chainId: targetHex,
      chainName: c.label,
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: [c.rpcUrl],
      blockExplorerUrls: [c.explorerTokenUrl("").replace(/\/token\/$/, "")],
    };
  }, [targetChainId, targetHex]);

  const switchOrAdd = useCallback(
    async (provider: any) => {
      try {
        await provider.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: targetHex }],
        });
      } catch (err: any) {
        // 4902 = chain not added to the wallet yet.
        if (err?.code === 4902) {
          await provider.request({
            method: "wallet_addEthereumChain",
            params: [addChainParams()],
          });
        } else {
          throw err;
        }
      }
    },
    [targetHex, addChainParams],
  );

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
          await switchOrAdd(provider);
          setIsCorrectNetwork(true);
          setSwitchError(null);
        } catch (err) {
          console.error("Failed to switch network:", err);
          setSwitchError(
            `Failed to switch to ${getChain(targetChainId).label}. Please switch manually in your wallet.`,
          );
          setIsCorrectNetwork(false);
        } finally {
          setIsSwitching(false);
        }
      } catch (err) {
        console.error("Error checking network:", err);
        setIsCorrectNetwork(false);
      }
    };

    checkAndSwitch();

    if (wallets.length) {
      (async () => {
        const provider = await wallets[0].getEthereumProvider();
        const handleChainChanged = (chainId: any) => {
          const s = typeof chainId === "string" ? chainId : chainId?.chainId;
          if (!s) return;
          if (parseInt(s, 16) === targetChainId) {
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
  }, [wallets, targetChainId, switchOrAdd]);

  const retrySwitchNetwork = useCallback(async () => {
    if (!wallets.length) return;
    setIsSwitching(true);
    setSwitchError(null);
    try {
      const provider = await wallets[0].getEthereumProvider();
      await switchOrAdd(provider);
      setIsCorrectNetwork(true);
      setSwitchError(null);
    } catch (err) {
      console.error("Failed to switch network:", err);
      setSwitchError(
        `Failed to switch to ${getChain(targetChainId).label}. Please switch manually in your wallet.`,
      );
      setIsCorrectNetwork(false);
    } finally {
      setIsSwitching(false);
    }
  }, [wallets, targetChainId, switchOrAdd]);

  return { isCorrectNetwork, isSwitching, switchError, retrySwitchNetwork };
}
