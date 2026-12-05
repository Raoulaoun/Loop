import type { ReactNode } from "react";

export function Hero({
  eyebrow,
  title,
  sub,
  children,
  dark,
}: {
  eyebrow?: string;
  title: ReactNode;
  sub: ReactNode;
  children?: ReactNode;
  dark?: boolean;
}) {
  return (
    <section className={dark ? "bg-ink text-white" : "bg-emerald text-white"}>
      <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-5 py-16 md:py-24">
        {eyebrow && (
          <span className="text-mint rounded-full bg-white/10 px-3 py-1 text-sm">{eyebrow}</span>
        )}
        <h1 className="max-w-3xl text-4xl leading-[1.1] font-medium md:text-5xl">{title}</h1>
        <p className="text-mint max-w-2xl text-lg">{sub}</p>
        {children}
      </div>
    </section>
  );
}

export function Section({
  id,
  title,
  sub,
  children,
  tint,
}: {
  id?: string;
  title: ReactNode;
  sub?: ReactNode;
  children: ReactNode;
  tint?: boolean;
}) {
  return (
    <section id={id} className={tint ? "bg-panel scroll-mt-20" : "scroll-mt-20"}>
      <div className="mx-auto max-w-6xl px-5 py-16">
        <h2 className="text-3xl font-medium">{title}</h2>
        {sub && <p className="text-muted mt-2 max-w-2xl">{sub}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </section>
  );
}

export function Faq({ items }: { items: { q: string; a: ReactNode }[] }) {
  return (
    <div className="divide-mint-line border-mint-line flex flex-col divide-y rounded-2xl border bg-white">
      {items.map((i) => (
        <details key={i.q} className="group p-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
            {i.q}
            <span className="text-emerald transition-transform group-open:rotate-45">+</span>
          </summary>
          <div className="text-muted mt-2 text-[15px]">{i.a}</div>
        </details>
      ))}
    </div>
  );
}
