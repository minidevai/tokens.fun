"use client";

import { useDropdown } from "@/hooks/useDropdown";
import { ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { SkillButton } from "./SkillButton";
// import { CreateModal } from "./CreateModal";

export default function CreateButton() {
  const router = useRouter();
  // const { ref, open, toggle, setOpen } = useDropdown<HTMLDivElement>();

  const goToCreate = () => {
    router.push("/create?mode=import");
  };

  // const goToBot = () => {
  //   setOpen(false);
  //   router.push("/bot");
  // };

  return (
    <>
      <div className="relative inline-block">
        {/* Trigger Button */}
        <div
          onClick={goToCreate}
          className="flex items-center justify-center px-3 md:px-4 
          py-2 md:py-2.5 
          min-h-[40px] md:min-h-[44px] border border-text bg-text text-bg rounded-full text-sm md:text-base cursor-pointer select-none transition-transform"
        >
          <span className="">Launch</span>
        </div>

        {/* Dropdown Menu */}
        {/* {open && (
          <div
            className="
            absolute -right-10 lg:right-0 mt-3 z-50 flex flex-col gap-2
            p-4 sm:p-5 md:p-6
            w-[280px] sm:w-[320px] md:w-[400px]
            rounded-[2.5rem] lg:rounded-[3rem]
            border border-border bg-bg shadow-xl
          "
          >
            <span className="pb-1 px-4 font-title font-semibold text-lg md:text-xl text-text text-left">
              Launch your onchain startup
            </span>

                    ]            <button
              onClick={goToCreate}
              className="
              w-full flex items-center justify-between
              p-3 md:p-4
              rounded-[1.5rem] md:rounded-[2rem]
              border border-border bg-bg hover:bg-gray-50 transition-colors
            "
            >
              <div className="flex items-center gap-3 md:gap-4">
                <div className="bg-white p-2 rounded-xl md:rounded-2xl shadow-sm border border-black/5 shrink-0">
                  <img
                    src="/images/token.png"
                    alt="Token"
                    className="w-5 h-5 md:w-6 md:h-6"
                  />
                </div>
                <span className="font-bold font-body text-sm md:text-lg text-left">
                  Launch with form
                </span>
              </div>
              <ChevronRight className="w-5 h-5 text-gray-400 shrink-0" />
            </button>

                    ]            <SkillButton
              customTrigger={
                <button
                  onClick={() => setOpen(false)}
                  className="w-full flex items-center justify-between p-3 md:p-4 rounded-[1.5rem] md:rounded-[2rem] border border-border bg-bg hover:bg-gray-50 transition-colors"
                >
                  <div className="flex items-center gap-3 md:gap-4">
                    <div className="bg-white p-2 rounded-xl md:rounded-2xl shadow-sm border border-black/5 shrink-0">
                      <img
                        src="/images/ai.png"
                        alt="AI"
                        className="w-5 h-5 md:w-6 md:h-6"
                      />
                    </div>
                    <span className="flex font-body items-center font-bold text-sm md:text-lg text-left">
                      Launch with Skill
                    </span>
                  </div>
                  <ChevronRight className="w-5 h-5 text-gray-400 shrink-0" />
                </button>
              }
            />

            <button
              onClick={goToBot}
              className="
              w-full flex items-center justify-between
              p-3 md:p-4
              rounded-[1.5rem] md:rounded-[2rem]
              border border-border bg-bg hover:bg-gray-50 transition-colors
            "
            >
              <div className="flex items-center gap-3 md:gap-4">
                <div className="bg-white p-2 rounded-xl md:rounded-2xl shadow-sm border border-black/5 shrink-0">
                  <svg
                    className="w-5 h-5 md:w-6 md:h-6 text-text"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                  </svg>
                </div>
                <span className="font-bold font-body text-sm md:text-lg text-left">
                  Post to launch
                </span>
              </div>
              <ChevronRight className="w-5 h-5 text-gray-400 shrink-0" />
            </button>
          </div>
        )} */}
      </div>
    </>
  );
}

// "use client";

// import { useRouter } from "next/navigation";
// import { useDropdown } from "@/hooks/useDropdown";
// import { useModal } from "@/app/providers/ModalProvider";
// import { ChevronRight } from "lucide-react";

// export default function CreateButton() {
//   const router = useRouter();
//   const { ref, open, toggle, setOpen } = useDropdown<HTMLDivElement>();
//   const { openClankerToken } = useModal();

//   const goToCreate = () => {
//     setOpen(false);
//     router.push("/create");
//   };

//   const handleCreateToken = () => {
//     setOpen(false);
//     openClankerToken();
//   };

//   return (
//     <div ref={ref} className="relative inline-block">
//       {/* Trigger Button */}
//       <div
//         onClick={toggle}
//         className="flex items-center justify-center px-5 py-2.5 border border-text bg-text text-bg rounded-full text-sm md:text-base hover:opacity-90 cursor-pointer select-none active:scale-95 transition-transform"
//       >
//         <span className="hidden md:block">+ Create</span>
//         <span className="block md:hidden">Create</span>
//       </div>

// {/* Dropdown Menu */}
// {open && (
//   <div
//     className="
//       absolute right-0 mt-3 z-50 flex flex-col gap-2
//       p-4 sm:p-5 md:p-6
//       w-[280px] sm:w-[320px] md:w-[400px]
//       rounded-[2.5rem] lg:rounded-[3rem]
//       border border-border bg-bg shadow-xl
//     "
//   >
//     <span className="pb-1 px-4 font-title font-semibold text-lg md:text-xl text-text text-left">
//       Create an appcoin
//     </span>

//     {/* Option 1: Create Clanker Token */}
//     <button
//       onClick={handleCreateToken}
//       className="
//         w-full flex items-center justify-between
//         p-3 md:p-4
//         rounded-[1.5rem] md:rounded-[2rem]
//         border border-border bg-bg hover:bg-gray-50 transition-colors
//       "
//     >
//       <div className="flex items-center gap-3 md:gap-4">
//         <div className="bg-white p-2 rounded-xl md:rounded-2xl shadow-sm border border-black/5 shrink-0">
//           <img
//             src="/images/token.png"
//             alt="Token"
//             className="w-5 h-5 md:w-6 md:h-6"
//           />
//         </div>
//         <span className="font-bold font-body text-sm md:text-lg text-left">
//           Create Clanker Token
//         </span>
//       </div>
//       <ChevronRight className="w-5 h-5 text-gray-400 shrink-0" />
//     </button>

//     {/* Option 2: Create with AI */}
//     <button
//       onClick={() => setOpen(false)}
//       className="
//         w-full flex items-center justify-between
//         p-3 md:p-4
//         rounded-[1.5rem] md:rounded-[2rem]
//         border border-border bg-bg hover:bg-gray-50 transition-colors
//       "
//     >
//       <div className="flex items-center gap-3 md:gap-4">
//         <div className="bg-white p-2 rounded-xl md:rounded-2xl shadow-sm border border-black/5 shrink-0">
//           <img
//             src="/images/ai.png"
//             alt="AI"
//             className="w-5 h-5 md:w-6 md:h-6"
//           />
//         </div>
//         <span className="flex font-body items-center font-bold text-sm md:text-lg text-left">
//           Create with AI
//         </span>
//       </div>
//       <ChevronRight className="w-5 h-5 text-gray-400 shrink-0" />
//     </button>

//     {/* Option 3: Already have an app */}
//     <button
//       onClick={goToCreate}
//       className="
//         w-full flex items-center justify-between
//         p-3 md:p-4
//         rounded-[1.5rem] md:rounded-[2rem]
//         border border-border bg-bg hover:bg-gray-50 transition-colors
//       "
//     >
//       <div className="flex items-center gap-3 md:gap-4">
//         <div className="bg-white p-2 rounded-xl md:rounded-2xl shadow-sm border border-black/5 shrink-0">
//           <img
//             src="/images/base.png"
//             alt="Base"
//             className="w-5 h-5 md:w-6 md:h-6"
//           />
//         </div>
//         <span className="font-bold font-body text-sm md:text-lg text-left">
//           I already have an app
//         </span>
//       </div>
//       <ChevronRight className="w-5 h-5 text-gray-400 shrink-0" />
//     </button>
//   </div>
// )}
//     </div>
//   );
// }
