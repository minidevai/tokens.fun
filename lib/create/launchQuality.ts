export type LaunchQualityInput = {
  appName: string;
  appIdea: string;
  appIconUrl: string;
  hasSocialAccount: boolean;
  buybackEnabled: boolean;
  buybackPercent: number;
  vaultEnabled: boolean;
  vaultPercentage: number;
};

export type LaunchQualityItem = {
  id: "name" | "description" | "image" | "social" | "economics";
  label: string;
  done: boolean;
  hint: string;
};

function wordCount(value: string): number {
  const trimmed = value.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function buildLaunchQualityChecklist(
  input: LaunchQualityInput,
): LaunchQualityItem[] {
  const hasName = input.appName.trim().length >= 3;
  const hasDescription = wordCount(input.appIdea) >= 12;
  const hasImage = input.appIconUrl.trim().length > 0;
  const hasEconomics =
    (input.buybackEnabled && input.buybackPercent > 0) ||
    (input.vaultEnabled && input.vaultPercentage > 0);

  return [
    {
      id: "name",
      label: "Clear agent name",
      done: hasName,
      hint: "Use a name people can remember and search.",
    },
    {
      id: "description",
      label: "Specific product promise",
      done: hasDescription,
      hint: "Say what the agent does, for whom, and why it matters.",
    },
    {
      id: "image",
      label: "Launch image ready",
      done: hasImage,
      hint: "Add a recognizable icon so the token page feels finished.",
    },
    {
      id: "social",
      label: "Founder social connected",
      done: input.hasSocialAccount,
      hint: "Connect X or Farcaster so buyers can verify the builder.",
    },
    {
      id: "economics",
      label: "Holder-aligned economics",
      done: hasEconomics,
      hint: "Enable buybacks or vesting to show longer-term commitment.",
    },
  ];
}

export function countLaunchQualityWins(items: LaunchQualityItem[]): number {
  return items.filter((item) => item.done).length;
}
