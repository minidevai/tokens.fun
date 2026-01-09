"use client";

import { useEffect, useState } from "react";
import { useWallets } from "@privy-io/react-auth";

const BASE_CHAIN_ID = 8453;
const BASE_CHAIN_ID_HEX = "0x2105";

export function useEnsureBaseNetwork() {
  const { wallets } = useWallets();
  const [isCorrectNetwork, setIsCorrectNetwork] = useState(true);
  const [isSwitching, setIsSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);

  useEffect(() => {
    const checkAndSwitchNetwork = async () => {
      if (!wallets.length) {
        setIsCorrectNetwork(true);
        return;
      }

      try {
        const wallet = wallets[0];
        const provider = await wallet.getEthereumProvider();

        // Get current chain ID
        const chainId = await provider.request({ method: "eth_chainId" });
        const currentChainId = parseInt(chainId as string, 16);

        if (currentChainId !== BASE_CHAIN_ID) {
          setIsCorrectNetwork(false);
          setIsSwitching(true);
          setSwitchError(null);

          try {
            // Try to switch to Base network
            await provider.request({
              method: "wallet_switchEthereumChain",
              params: [{ chainId: BASE_CHAIN_ID_HEX }],
            });

            setIsCorrectNetwork(true);
            setSwitchError(null);
          } catch (switchError: any) {
            // This error code indicates that the chain has not been added to the wallet
            if (switchError.code === 4902) {
              try {
                // Add Base network to wallet
                await provider.request({
                  method: "wallet_addEthereumChain",
                  params: [
                    {
                      chainId: BASE_CHAIN_ID_HEX,
                      chainName: "Base",
                      nativeCurrency: {
                        name: "Ether",
                        symbol: "ETH",
                        decimals: 18,
                      },
                      rpcUrls: ["https://mainnet.base.org"],
                      blockExplorerUrls: ["https://basescan.org"],
                    },
                  ],
                });

                setIsCorrectNetwork(true);
                setSwitchError(null);
              } catch (addError: any) {
                console.error("Failed to add Base network:", addError);
                setSwitchError(
                  "Failed to add Base network. Please add it manually in your wallet."
                );
                setIsCorrectNetwork(false);
              }
            } else {
              console.error("Failed to switch network:", switchError);
              setSwitchError(
                "Failed to switch to Base network. Please switch manually in your wallet."
              );
              setIsCorrectNetwork(false);
            }
          } finally {
            setIsSwitching(false);
          }
        } else {
          setIsCorrectNetwork(true);
          setSwitchError(null);
        }
      } catch (error) {
        console.error("Error checking network:", error);
        setIsCorrectNetwork(false);
      }
    };

    checkAndSwitchNetwork();

    // Listen for network changes
    if (wallets.length) {
      const setupListener = async () => {
        const provider = await wallets[0].getEthereumProvider();
        
        const handleChainChanged = (chainId: any) => {
          const chainIdStr = typeof chainId === 'string' ? chainId : chainId?.chainId;
          if (chainIdStr) {
            const newChainId = parseInt(chainIdStr, 16);
            if (newChainId !== BASE_CHAIN_ID) {
              setIsCorrectNetwork(false);
              checkAndSwitchNetwork();
            } else {
              setIsCorrectNetwork(true);
              setSwitchError(null);
            }
          }
        };

        provider.on("chainChanged", handleChainChanged);

        return () => {
          provider.removeListener("chainChanged", handleChainChanged);
        };
      };

      setupListener();
    }
  }, [wallets]);

  const retrySwitchNetwork = async () => {
    if (!wallets.length) return;

    setIsSwitching(true);
    setSwitchError(null);

    try {
      const provider = await wallets[0].getEthereumProvider();

      try {
        await provider.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: BASE_CHAIN_ID_HEX }],
        });

        setIsCorrectNetwork(true);
        setSwitchError(null);
      } catch (switchError: any) {
        if (switchError.code === 4902) {
          await provider.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: BASE_CHAIN_ID_HEX,
                chainName: "Base",
                nativeCurrency: {
                  name: "Ether",
                  symbol: "ETH",
                  decimals: 18,
                },
                rpcUrls: ["https://mainnet.base.org"],
                blockExplorerUrls: ["https://basescan.org"],
              },
            ],
          });

          setIsCorrectNetwork(true);
          setSwitchError(null);
        } else {
          throw switchError;
        }
      }
    } catch (error: any) {
      console.error("Failed to switch network:", error);
      setSwitchError(
        "Failed to switch to Base network. Please switch manually in your wallet."
      );
      setIsCorrectNetwork(false);
    } finally {
      setIsSwitching(false);
    }
  };

  return {
    isCorrectNetwork,
    isSwitching,
    switchError,
    retrySwitchNetwork,
  };
}
