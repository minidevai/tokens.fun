"use client";
import { useRouter } from "next/navigation";

export default function Header() {
  const router = useRouter();

  return (
    <header className="w-full flex justify-center">
      <div className="w-full">
        <div
          className="
            relative overflow-hidden backdrop-blur-lg
            h-[45vh] flex justify-center items-center
          "
        >
          {/* Background image with fading gradient for Desktop */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `
              linear-gradient(to bottom, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 1) 90%),
              radial-gradient(circle, #d1d5db 1px, transparent 1px)
              `,
              backgroundSize: "100% 100%, 15px 15px",
            }}
          />

          {/* Overlay - currently commented out in your original code */}
          {/* <div className="absolute inset-0 bg-black/40" /> */}

          {/* Content */}
          <div className="relative z-10 mt-10 w-full text-center">
            <h1
              className="
                  font-title font-bold
                  text-3xl sm:text-4xl md:text-5xl
                "
            >
              Launch viral onchain apps{" "}
              <span className=" text-primary italic">in minutes</span>.
            </h1>
            <p className="my-8 text-lg text-text-muted">
              Describe your idea.{" "}
              <a
                href="https://app.minidev.fun/"
                className="underline underline-offset-4 font-semibold"
              >
                Minidev
              </a>{" "}
              generates your app with built in monetisation. Go live instantly
              with a token.
            </p>
            <button
              onClick={() => router.push("/create")}
              className="
                bg-primary text-bg font-semibold text-lg rounded-full 
                py-4 px-10
                transition-all duration-300 ease-out
                hover:scale-105 hover:shadow-[0_0_20px_rgba(0,0,0,0.25)]
                active:scale-95
              "
            >
              + Create
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}

// export default function Header() {
//   return (
//     <header className="w-full flex justify-center py-6 lg:pb-2 bg-bg">
//       <div className="w-full max-w-7xl px-4 lg:px-6">
//         <div
//           className="
//             relative overflow-hidden shadow-xl
//             rounded-[2.5rem] lg:rounded-[3rem]
//             p-6 lg:p-8
//             h-[25vh] md:h-[30vh] lg:h-[40vh]
//           "
//         >
//           {/* Background image for Desktop */}
//           <div
//             className="hidden lg:block absolute inset-0 bg-right bg-cover"
//             style={{
//               backgroundImage: "url('/images/header-cover.png')",
//             }}
//           />

//           {/* Background image for Mobile */}
//           <div
//             className="block lg:hidden absolute inset-0 bg-right bg-cover"
//             style={{
//               backgroundImage: "url('/images/header-cover_mobile.png')",
//             }}
//           />

//           {/* Overlay */}
//           <div className="absolute inset-0 bg-black/40 rounded-2xl" />

//           {/* Content */}
//           <div className="relative z-10 w-full h-full flex items-center md:pl-4">
//             <div className="text-left px-4 sm:px-8 md:px-12">
//               <h1
//                 className="
//                   text-bg font-title font-bold leading-tight
//                   text-3xl sm:text-4xl md:text-6xl
//                 "
//               >
//                 Believe in
//                 <br />
//                 <span className="inline-block">Builders</span>
//               </h1>
//             </div>
//           </div>
//         </div>
//       </div>
//     </header>
//   );
// }
