import NavBar from "@/components/NavBar";
import CreateSection from "@/components/CreateSection";
import Footer from "@/components/Footer";
import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Launch your startup",
  description:
    "Create and launch your app token on Base in minutes. No coding required—just deploy, lock, and go.",
};

export default function Home() {
  return (
    <div className="">
      <NavBar />
      <main className="mb-32">
        <CreateSection />
      </main>
      <Footer />
    </div>
  );
}
