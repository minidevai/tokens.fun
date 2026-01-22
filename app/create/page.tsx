// "use client";

// import React, { useState, useEffect } from "react";
// import { useRouter } from "next/navigation";
// import Navbar from "@/components/NavBar";
// import { useModal } from "@/app/providers/ModalProvider";
// import {
//   InfoTooltip,
//   FieldLabel,
//   SectionHeader,
//   OptionCard,
// } from "@/components/create/FieldBits";

// /**
//  * ⚠️ PARTIAL FUNCTIONALITY
//  *
//  * This page displays the new form UI from Tokens repo.
//  * Currently, clicking "Create token" opens the existing ClankerTokenModal
//  * which has the working deployment logic.
//  *
//  * TODO LIST (form fields not yet connected to deployment):
//  * - [ ] Reward Recipients configuration
//  * - [ ] Fee Configuration (static/dynamic, tier, sniper tax)
//  * - [ ] Pool Configuration (pool type, starting mcap)
//  * - [ ] Creator Buy extension
//  * - [ ] Creator Vault extension (vesting)
//  * - [ ] Network selection (Monad support)
//  */

// type SectionKey =
//   | "metadata"
//   | "rewardRecipients"
//   | "feeConfig"
//   | "poolConfig"
//   | "creatorBuy"
//   | "creatorVault";

// export default function CreatePage() {
//   const router = useRouter();
//   const { openClankerToken } = useModal();
//   const [mounted, setMounted] = useState(false);

//   const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>(
//     {
//       metadata: true,
//       rewardRecipients: false,
//       feeConfig: false,
//       poolConfig: false,
//       creatorBuy: false,
//       creatorVault: false,
//     }
//   );

//   const [form, setForm] = useState({
//     network: "Base",
//   });

//   useEffect(() => {
//     setMounted(true);
//   }, []);

//   const toggleSection = (section: SectionKey) => {
//     setOpenSections((prev) => ({ ...prev, [section]: !prev[section] }));
//   };

//   const updateForm = (key: string, value: string) => {
//     setForm((prev) => ({ ...prev, [key]: value }));
//   };

//   const handleCreate = () => {
//     // Open the existing ClankerTokenModal which has working deployment
//     openClankerToken();
//   };

//   if (!mounted) return null;

//   return (
//     <div className="min-h-screen bg-white text-gray-900">
//       <Navbar />

//       {/* Info Banner */}
//       <div className="bg-blue-50 border-b border-blue-200 px-4 py-3">
//         <div className="max-w-xl mx-auto">
//           <p className="text-blue-800 text-sm">
//             <strong>Note:</strong> This form shows the new UI. Click &quot;Create token&quot; to open the deployment modal with full functionality.
//           </p>
//           <details className="mt-1">
//             <summary className="text-blue-700 text-xs cursor-pointer hover:underline">
//               View TODO list for extended features
//             </summary>
//             <ul className="mt-2 text-xs text-blue-700 list-disc list-inside space-y-1">
//               <li>Reward Recipients configuration</li>
//               <li>Fee Configuration (static/dynamic, tier, sniper tax)</li>
//               <li>Pool Configuration (pool type, starting mcap)</li>
//               <li>Creator Buy extension</li>
//               <li>Creator Vault extension (vesting)</li>
//               <li>Network selection (Monad support)</li>
//             </ul>
//           </details>
//         </div>
//       </div>

//       <main className="max-w-xl mx-auto px-6 py-12">
//         <header className="text-center mb-10">
//           <h1 className="text-3xl font-title font-bold mb-4">Launch Token</h1>
//           <p className="text-gray-500 text-sm">
//             Deploy instantly to Base or Monad.
//           </p>
//         </header>

//         {/* Network Selection */}
//         <div className="space-y-3 mb-6">
//           <div className="flex items-center gap-2 mb-1">
//             <span className="text-sm font-medium text-text-muted">Network</span>
//             <InfoTooltip text="Select the blockchain network where your token will be deployed." />
//           </div>

//           <div className="grid grid-cols-2 gap-3">
//             {["Base", "Monad"].map((net) => (
//               <OptionCard
//                 key={net}
//                 selected={form.network === net}
//                 onClick={() => updateForm("network", net)}
//                 label={
//                   <>
//                     <img
//                       src={`/images/${net.toLowerCase()}.png`}
//                       className="h-5"
//                       alt={net}
//                     />
//                     {net}
//                   </>
//                 }
//               />
//             ))}
//           </div>
//         </div>

//         {/* Token Metadata (optional) */}
//         <div className="pt-6">
//           <SectionHeader
//             title="Token Metadata (optional)"
//             tooltip="Add additional information about your token"
//             isOpen={openSections.metadata}
//             onToggle={() => toggleSection("metadata")}
//           />

//           {openSections.metadata && (
//             <div className="mt-4 space-y-4">
//               <p className="text-sm text-gray-500">
//                 Configure name, symbol, description, and image in the deployment modal.
//               </p>
//             </div>
//           )}
//         </div>

//         {/* Reward Recipients (optional) */}
//         <div className="pt-6">
//           <SectionHeader
//             title="Reward Recipients (optional)"
//             tooltip="Configure reward admins and recipients."
//             isOpen={openSections.rewardRecipients}
//             onToggle={() => toggleSection("rewardRecipients")}
//           />

//           {openSections.rewardRecipients && (
//             <div className="pt-4 space-y-4">
//               <p className="text-sm text-gray-500 italic">
//                 Coming soon - configure in deployment modal for now.
//               </p>
//             </div>
//           )}
//         </div>

//         {/* Fee Configuration (optional) */}
//         <div className="pt-6">
//           <SectionHeader
//             title="Fee Configuration (optional)"
//             tooltip="Configure fee mode, tier and sniper tax."
//             isOpen={openSections.feeConfig}
//             onToggle={() => toggleSection("feeConfig")}
//           />

//           {openSections.feeConfig && (
//             <div className="pt-4 space-y-4">
//               <p className="text-sm text-gray-500 italic">
//                 Coming soon - uses default Clanker fee settings.
//               </p>
//             </div>
//           )}
//         </div>

//         {/* Pool Configuration (optional) */}
//         <div className="pt-6">
//           <SectionHeader
//             title="Pool Configuration (optional)"
//             tooltip="Choose pool template and starting market cap."
//             isOpen={openSections.poolConfig}
//             onToggle={() => toggleSection("poolConfig")}
//           />

//           {openSections.poolConfig && (
//             <div className="pt-4 space-y-4">
//               <p className="text-sm text-gray-500 italic">
//                 Coming soon - uses default pool configuration.
//               </p>
//             </div>
//           )}
//         </div>

//         {/* Extension: Creator Buy (optional) */}
//         <div className="pt-6">
//           <SectionHeader
//             title="Extension: Creator Buy (optional)"
//             tooltip="Configure an upfront creator buy."
//             isOpen={openSections.creatorBuy}
//             onToggle={() => toggleSection("creatorBuy")}
//           />

//           {openSections.creatorBuy && (
//             <div className="pt-4 space-y-3">
//               <p className="text-sm text-gray-500 italic">
//                 Configure Dev Buy in the deployment modal.
//               </p>
//             </div>
//           )}
//         </div>

//         {/* Extension: Creator Vault (optional) */}
//         <div className="pt-6">
//           <SectionHeader
//             title="Extension: Creator Vault (optional)"
//             tooltip="Lock a portion of supply into a vesting vault."
//             isOpen={openSections.creatorVault}
//             onToggle={() => toggleSection("creatorVault")}
//           />

//           {openSections.creatorVault && (
//             <div className="pt-4 space-y-4">
//               <p className="text-sm text-gray-500 italic">
//                 Coming soon - vesting vault configuration.
//               </p>
//             </div>
//           )}
//         </div>

//         {/* Create Button */}
//         <div className="pt-10">
//           <button
//             onClick={handleCreate}
//             className="w-full py-3 rounded-full font-bold transition bg-primary text-white hover:bg-green-600"
//           >
//             Create token on {form.network}
//           </button>

//           <button
//             onClick={() => router.back()}
//             className="w-full mt-3 py-3 rounded-full font-medium text-gray-500 hover:text-gray-700 transition"
//           >
//             Go back
//           </button>
//         </div>
//       </main>
//     </div>
//   );
// }

export default function CreatePage() {
  return null;
}