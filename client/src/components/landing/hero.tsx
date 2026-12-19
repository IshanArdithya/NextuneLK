import { SeaScene } from "./sea-art";
import { PillLink } from "./site-shell";

// First screen: what it is, what it costs, and the two things people come for.
export default function Hero() {
  return (
    <section className="relative isolate min-h-[max(632px,calc(56.25vw-88px))] overflow-hidden pb-[330px]">
      <SeaScene className="absolute inset-0 -z-10 h-full w-full" />
      <div className="site-container pt-2 text-center sm:pt-4">
        <h1 className="mx-auto max-w-[740px] text-[clamp(36px,5vw,64px)] leading-none font-bold tracking-[-0.04em] text-balance text-ink-deep">
          A VPN for Sri Lanka, from LKR 250 a month
        </h1>
        <p className="mt-3.5 text-[20px] font-semibold">Singapore servers, no throttling.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          <PillLink href="#plans">See plans</PillLink>
          <PillLink href="/usage" variant="white">
            Check my usage
          </PillLink>
        </div>
      </div>
    </section>
  );
}
