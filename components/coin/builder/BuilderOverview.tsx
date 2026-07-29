import type { AgentActivityData } from "@/components/coin/AgentActivityPanel";
import type { AgentDashboardData } from "@/components/coin/DashboardPanel";
import type { BuilderTokenInfo } from "./BuilderActions";
import CurrentMission from "./CurrentMission";
import BuilderEconomics from "./BuilderEconomics";
import LiveFromBuilder from "./LiveFromBuilder";
import BuiltByBuilder from "./BuiltByBuilder";
import Financials from "./Financials";
import HowBuilderWorks from "./HowBuilderWorks";

/**
 * Builder Overview — the whole story in one scroll. Desktop order: mission →
 * economics → live feed → portfolio → financials → how. On mobile the portfolio
 * ("Built by Builder") comes before the full feed (spec item 7), achieved with
 * `order-*` utilities rather than a second render.
 */
export default function BuilderOverview({
  tokenInfo,
  contractAddress,
  chainId,
  agentActivity,
  dashboard,
  buybackConfigured,
}: {
  tokenInfo: BuilderTokenInfo;
  contractAddress: string;
  chainId: number;
  agentActivity?: AgentActivityData;
  dashboard?: AgentDashboardData;
  buybackConfigured: boolean;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="order-1">
        <CurrentMission tokenInfo={tokenInfo} />
      </div>
      <div className="order-2">
        <BuilderEconomics dashboard={dashboard} />
      </div>
      <div className="order-4 lg:order-3">
        <LiveFromBuilder agentActivity={agentActivity} chainId={chainId} />
      </div>
      <div className="order-3 lg:order-4">
        <BuiltByBuilder />
      </div>
      <div className="order-5">
        <Financials
          dashboard={dashboard}
          contractAddress={contractAddress}
          buybackConfigured={buybackConfigured}
        />
      </div>
      <div className="order-6">
        <HowBuilderWorks contractAddress={contractAddress} />
      </div>
    </div>
  );
}
