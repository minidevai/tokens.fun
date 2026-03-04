import NavBar from "@/components/NavBar";
import CreateSection from "@/components/CreateSection";
import Footer from "@/components/Footer";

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
