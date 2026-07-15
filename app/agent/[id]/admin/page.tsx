import Link from "next/link";
import { cookies } from "next/headers";
import { IoArrowBack } from "react-icons/io5";
import BuilderPreviewGate from "@/components/home/BuilderPreviewGate";
import {
  isBuilderLaunched,
  BUILDER_PREVIEW_COOKIE,
  BUILDER_PREVIEW_COOKIE_VALUE,
} from "@/lib/builder-launch";
import Navbar from "@/components/layout/NavBar";
import Footer from "@/components/layout/Footer";
import { notFound } from "next/navigation";
import { Metadata } from "next";
import WithdrawSplitsButton from "@/components/admin/WithdrawSplitsButton";
import AgentApiKeyCard from "@/components/admin/AgentApiKeyCard";
import ManageAppsSection from "@/components/admin/ManageAppsSection";
import AdminAccessGate from "@/components/admin/AdminAccessGate";
import { db } from "@/db";
import { agents, deployedTokens } from "@/db/schema";
import { sql } from "drizzle-orm";

type ParamsPromise = Promise<{ id: string }>;
type Props = { params: ParamsPromise };

export async function generateMetadata(): Promise<Metadata> {
  return { title: "Agent admin | Tokens" };
}

export default async function AgentAdminPage({ params }: Props) {
  const { id } = await params;

  // Same pre-launch preview gate as the public agent page (see app/agent/[id]/page.tsx).
  if (!isBuilderLaunched()) {
    const jar = await cookies();
    const unlocked = jar.get(BUILDER_PREVIEW_COOKIE)?.value === BUILDER_PREVIEW_COOKIE_VALUE;
    if (!unlocked) return <BuilderPreviewGate />;
  }

  const [agent] = await db
    .select({
      name: agents.name,
      symbol: agents.symbol,
      splitAddress: agents.splitAddress,
    })
    .from(agents)
    .where(sql`lower(${agents.tokenAddress}) = ${id.toLowerCase()}`)
    .limit(1);
  if (!agent) notFound();

  // Owner = the linked token's creator wallet (originalAdmin ?? tokenAdmin) —
  // the same field requireTokenCreator enforces on this page's API routes.
  const [ownerRow] = await db
    .select({
      originalAdmin: deployedTokens.originalAdmin,
      tokenAdmin: deployedTokens.tokenAdmin,
    })
    .from(deployedTokens)
    .where(sql`lower(${deployedTokens.tokenAddress}) = ${id.toLowerCase()}`)
    .limit(1);
  const ownerAddress = ownerRow?.originalAdmin ?? ownerRow?.tokenAdmin ?? null;

  return (
    <div className="min-h-screen w-full font-title bg-background text-foreground pb-10">
      <Navbar authMode="context" />

      <div className="flex justify-between px-2.5 md:px-5 pt-3">
        <Link href={`/agent/${id}`}>
          <button className="font-normal text-foreground bg-background border border-border rounded-full w-[6rem] md:w-[7rem] h-[6vh] inline-flex items-center justify-center gap-1 pr-1 leading-none hover:border-border-hover cursor-pointer">
            <IoArrowBack /> Back
          </button>
        </Link>
      </div>

      <AdminAccessGate ownerAddress={ownerAddress} backHref={`/agent/${id}`}>
        <div className="w-full max-w-3xl mx-auto mt-8 px-4 space-y-4">
          <h1 className="text-2xl font-bold">
            {agent.name}{" "}
            <span className="text-sm text-muted-foreground font-medium">
              agent admin
            </span>
          </h1>

          <WithdrawSplitsButton
            tokenAddress={id}
            splitAddress={agent.splitAddress ?? null}
          />

          <AgentApiKeyCard tokenAddress={id} />
        </div>

        <ManageAppsSection tokenAddress={id} buildOnly />
      </AdminAccessGate>

      <div className="mt-10">
        <Footer />
      </div>
    </div>
  );
}
