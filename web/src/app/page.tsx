import { Contracts } from "@/components/contracts";
import { KittyForm } from "@/components/kitty-form";
import { Latest, Mine } from "@/components/kitty-list";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";
import { Section } from "@/components/ui";

const STEPS = [
  ["Start it and invite people", "Pick what each member pays (HYPE or any coin) and how often, how big a claim can be and how long votes last. Then invite the people you trust."],
  ["Everyone pays in", "Each payment adds to the pot, held by the contract. Members own a share of it in proportion to what they've paid, and can leave with it any time."],
  ["Help whoever needs it", "A paid-up member asks for help and says why. The others vote; if more than half say yes, it's paid straight to them."],
] as const;

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Shared emergency funds on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            A pot for your people, <span className="text-gold">for when someone needs it.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            For a group of friends, a flat, a club or a team. Everyone pays a little in. When someone gets hit with a bill they can&apos;t cover, they ask, and the others vote.
            Nobody holds the money but the contract, and anyone can leave with their share.
          </p>
        </div>
        <Section id="start" index="01" title="Start a kitty">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <KittyForm />
            <ol className="space-y-4 self-start border border-line bg-panel-2 p-4">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="num text-[12px] text-sea">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="block text-[14px] font-semibold text-text">{t}</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-soft">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </Section>
        <Latest index="02" />
        <Mine index="03" />
        <Lookup index="04" />
        <Contracts index="05" />
      </main>
      <Footer />
    </div>
  );
}
