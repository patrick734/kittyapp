import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { KittyView } from "@/components/kitty-view";
import { SITE } from "@/config/site";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `Kitty #${id} · ${SITE.brand.name}`, description: "A shared emergency fund on Elysium: members pay in, vote on claims, and can leave any time with their share." };
}

export default async function KittyPage({ params }: Props) {
  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) notFound();
  return (
    <div>
      <Header />
      <main className="mx-auto max-w-[1240px] px-4 py-6 pb-16 sm:px-6">
        <KittyView id={BigInt(id)} />
      </main>
      <Footer />
    </div>
  );
}
