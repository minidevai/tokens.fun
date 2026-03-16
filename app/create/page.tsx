import NavBar from "@/components/NavBar";
import CreateSection from "@/components/CreateSection";
import Footer from "@/components/Footer";

export default async function Home({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const params = await searchParams;

  return (
    <div className="">
      <NavBar />
      <main className="mb-32">
        <CreateSection referralCode={params.ref} />
      </main>
      <Footer />
    </div>
  );
}
