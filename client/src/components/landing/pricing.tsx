import { WaveEdge } from "./sea-art";
import { plans } from "@/lib/site";

const biggest = Math.max(...plans.map((p) => p.dataGb));

// Two plans side by side. The water in each card's top band shows how much data
// it holds next to the other plan.
export default function Pricing() {
  return (
    <section id="plans" className="scroll-mt-4 bg-ink py-14 text-white sm:pb-22">
      <div className="site-container">
        <div className="mx-auto max-w-[1000px]">
          <h2 className="mb-8 text-[clamp(34px,4vw,48px)] leading-none font-bold tracking-[-0.035em]">Choose a plan</h2>
          <div className="grid gap-6 md:grid-cols-2">
            {plans.map((plan) => (
              <article key={plan.name} className="flex flex-col overflow-hidden rounded-3xl bg-white text-ink-deep">
                <div className="relative h-[140px] bg-sky">
                  <div className="absolute inset-x-0 bottom-0 bg-sea" style={{ height: `${20 + (plan.dataGb / biggest) * 100}px` }}>
                    <WaveEdge className="absolute bottom-[calc(100%-1px)] left-0 h-3 w-full" />
                  </div>
                  <h3 className="absolute top-[46px] left-7 text-[32px] leading-none font-bold tracking-[-0.03em]">{plan.name}</h3>
                </div>
                <div className="flex flex-1 flex-col px-7 pt-6 pb-7">
                  <p className="text-[clamp(36px,4vw,48px)] leading-none font-bold tracking-[-0.04em]">
                    LKR {plan.price}
                    <span className="text-[19px] font-semibold tracking-normal"> a month</span>
                  </p>
                  <dl className="mt-5 text-[19px]">
                    {[
                      ["Data", `${plan.dataGb} GB`],
                      ["Connections at once", plan.connections],
                      ["Slowed down", "Never"],
                    ].map(([term, value]) => (
                      <div key={term} className="flex justify-between gap-4 border-t-2 border-rule py-2.5">
                        <dt>{term}</dt>
                        <dd className="font-bold">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </article>
            ))}
          </div>
          <p className="mt-7 text-[18px] text-sky">
            <span className="font-bold text-white">To get a plan,</span> or a custom one with more data or devices, message the person
            who told you about NextuneLK.
          </p>
        </div>
      </div>
    </section>
  );
}
