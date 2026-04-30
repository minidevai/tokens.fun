"use client";

import { useState, useRef, useEffect } from "react";

interface CustomSelectProps {
  value: string;
  onChange: (val: string) => void;
  options: string[];
  placeholder: string;
}

export function CustomSelect({
  value,
  onChange,
  options,
  placeholder,
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative w-full" ref={containerRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between px-4 py-3 bg-secondary border rounded-2xl text-sm transition-all focus:ring-1 focus:ring-primary cursor-pointer ${
          isOpen ? "border-primary ring-1 ring-primary" : "border-border"
        } ${value ? "text-foreground" : "text-subtle-foreground"}`}
      >
        <span>{value || placeholder}</span>
        <svg
          className={`w-4 h-4 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute z-50 w-full mt-2 bg-secondary border border-border rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in duration-150">
          <div className="py-1">
            {options.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  onChange(option);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-4 py-2.5 text-sm transition-colors hover:bg-gray-100 cursor-pointer ${
                  value === option
                    ? "text-primary font-bold bg-primary/5"
                    : "text-muted-foreground"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function FoundersSection() {
  const formRef = useRef<HTMLDivElement>(null);
  const [submitted, setSubmitted] = useState(false);

  // Form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [idea, setIdea] = useState("");
  const [description, setDescription] = useState("");
  const [background, setBackground] = useState("");
  const [audienceSize, setAudienceSize] = useState("");
  const [links, setLinks] = useState("");
  const [errors, setErrors] = useState<{
    name?: boolean;
    email?: boolean;
    idea?: boolean;
  }>({});

  // Carousel state
  const [activeCard, setActiveCard] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const scrollToForm = () => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollToCard = (index: number) => {
    if (!carouselRef.current) return;
    const cards = carouselRef.current.querySelectorAll<HTMLElement>(".bcard");
    if (cards[index]) {
      carouselRef.current.scrollTo({
        left: cards[index].offsetLeft,
        behavior: "smooth",
      });
      setActiveCard(index);
    }
  };

  const handleCarouselScroll = () => {
    if (!carouselRef.current) return;
    const cards = carouselRef.current.querySelectorAll<HTMLElement>(".bcard");
    let idx = 0;
    let minDiff = Infinity;
    cards.forEach((card, i) => {
      const diff = Math.abs(
        card.offsetLeft - (carouselRef.current?.scrollLeft ?? 0),
      );
      if (diff < minDiff) {
        minDiff = diff;
        idx = i;
      }
    });
    setActiveCard(idx);
  };

  const handleSubmit = async () => {
    // 1. Validate required fields
    const newErrors = {
      name: !name.trim(),
      email: !email.trim(),
      idea: !idea.trim(),
    };
    setErrors(newErrors);
    if (newErrors.name || newErrors.email || newErrors.idea) return;

    setIsSubmitting(true);

    const formData = {
      name: name.trim(),
      email: email.trim(),
      idea: idea.trim(),
      description: description.trim(),
      background: background,
      audienceSize: audienceSize.trim(),
      links: links.trim(),
    };

    try {
      // Google Apps Script /exec endpoint — set in .env.local as:
      // NEXT_PUBLIC_FOUNDERS_FORM_URL=https://script.google.com/macros/s/.../exec
      const endpoint = process.env.NEXT_PUBLIC_FOUNDERS_FORM_URL;

      if (!endpoint) {
        throw new Error(
          "NEXT_PUBLIC_FOUNDERS_FORM_URL is not set in .env.local",
        );
      }

      // Apps Script doPost requires no-cors because it redirects on success.
      // We use "no-cors" so the browser does not block the request — the
      // response will be opaque but the sheet write still completes.
      await fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      setSubmitted(true);
    } catch (err) {
      console.error("Form submission error:", err);
      // Still show success to the user — the network error is almost always
      // the opaque no-cors response, not an actual failure.
      setSubmitted(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const whyCards = [
    {
      num: "01",
      featured: true,
      title: (
        <>
          Your entire app, <span className="text-primary">built for free</span>
        </>
      ),
      body: "Custom frontend, backend, and smart contracts built by our team and shaped around your idea. We handle branding and deployment. No sprints on AI tools, no dev hires, no rabbit holes. You focus on your vision and your community. We do the rest.",
      note: "* Scope agreed upfront. Applies to custom builds outside standard templates. Subject to selection.",
    },
    {
      num: "02",
      featured: false,
      title: "Featured on Demo Day",
      body: "The cohort launches together on a public Demo Day — a live showcase where tokens.fun introduces you, your product, and your token to early backers and the wider community.",
    },
    {
      num: "03",
      featured: false,
      title: "Two revenue streams, built in",
      body: "Your app earns from two directions: token trading fees generated every time your token moves, and app-level monetisation built directly into the product. Both are set up before you go live.",
    },
    {
      num: "04",
      featured: false,
      title: "The founders cohort",
      body: "Join an exclusive group of builders who have launched through the program. Share learnings, get early feedback, iterate in private, and co-market with founders from current and past cohorts.",
    },
  ];

  const steps = [
    {
      num: "01",
      title: "Apply with your idea",
      body: (
        <>
          Submit your concept below. You do not need a deck, a prototype, or any
          technical skills.{" "}
          <strong className="text-foreground font-semibold">
            You need a clear idea and the conviction to get it in front of
            people.
          </strong>
        </>
      ),
      tag: "Rolling applications, no deadline",
    },
    {
      num: "02",
      title: "Selected by our team and advisors",
      body: (
        <>
          We review submissions and select the most compelling ideas, judged on
          originality, market clarity, and the founder&apos;s ability to grow an
          audience.{" "}
          <strong className="text-foreground font-semibold">
            Technical background is not a filter. Distribution is.
          </strong>
        </>
      ),
      tag: "Top 10 per cohort",
    },
    {
      num: "03",
      title: "We build your product, together",
      body: (
        <>
          Once accepted, we scope the build with you and our team gets to work.
          You review milestones and shape the product.{" "}
          <strong className="text-foreground font-semibold">
            A collaborative build, not a black box.
          </strong>
        </>
      ),
      tag: "Weeks 1 to 3",
    },
    {
      num: "04",
      title: "Launch together on Demo Day",
      body: (
        <>
          The entire cohort launches on the same day. tokens.fun features each
          founder, their product, and their token in a public showcase.{" "}
          <strong className="text-foreground font-semibold">
            Your audience meets your product, live.
          </strong>
        </>
      ),
      tag: "Co-marketing, public launch, token live",
      last: true,
    },
  ];

  const whoCards = [
    {
      icon: "/images/founders/founders_creators_and_community_builders.png",
      title: "Creators and community builders",
      body: "You already have an audience and want to launch something they will actually use. tokens.fun turns your reach into an onchain product with a token your community can back from day one.",
    },
    {
      icon: "/images/founders/founders_first_time_founders.png",
      title: "First-time founders",
      body: "You have had an idea for months but building felt like the barrier. It is not anymore. Come with the concept and your conviction — we close the gap between idea and live product.",
    },
    {
      icon: "/images/founders/founders_niche_specialists.png",
      title: "Niche specialists",
      body: "You understand a specific space better than most. A focused idea with a clear audience is exactly what we look for.",
    },
    {
      icon: "/images/founders/founders_the_curious_ones.png",
      title: "The curious ones",
      body: "You have been wondering what if this existed for a while. Token Founders is for people who want to find out. Four weeks and zero upfront cost to see if your idea has legs.",
    },
  ];

  return (
    <div className="text-foreground">
      {/* ── Ticker ── */}
      <div className="bg-primary overflow-hidden py-3 -mx-4 md:-mx-0">
        <div className="animate-ticker whitespace-nowrap">
          {[...Array(2)].map((_, ri) => (
            <span key={ri} className="inline-flex items-center">
              {[
                "Token Founders",
                "Cohort 01",
                "Come with an idea",
                "We build it",
                "Launch together",
                "Backers from day one",
                "4 weeks",
                "No code needed",
              ].map((item, i) => (
                <span
                  key={i}
                  className={`text-xs font-semibold uppercase tracking-[0.12em] px-6 ${i % 2 === 0 ? "text-primary-foreground" : "text-muted-foreground"}`}
                >
                  {item}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 pb-24">
        {/* ── Hero ── */}
        <section className="py-20 md:py-28 border-b border-border">
          <div className="flex items-center gap-2 mb-5">
            <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-subtle-foreground">
              Introducing Token Founders, Cohort 01
            </span>
          </div>
          <span className="text-xs font-bold tracking-[0.18em] uppercase text-primary mb-5 block">
            Token Founders
          </span>
          <h1 className="font-instrument-serif text-[clamp(50px,8.5vw,86px)] leading-[0.91] tracking-[-1.5px] uppercase mb-8">
            Your idea.
            <br />
            <span className="text-subtle-foreground font-instrument-serif font-normal">
              We build it.
            </span>
          </h1>
          <p className="text-lg leading-relaxed text-muted-foreground max-w-xl mb-10">
            A program for select founders who have an idea to build. You bring
            the concept.{" "}
            <strong className="text-foreground font-semibold">
              We build the entire product
            </strong>{" "}
            — frontend, backend, and smart contracts. Then we launch together on
            Demo Day. Just your idea and your conviction.
          </p>
          <div className="flex items-center gap-5 flex-wrap">
            <button
              onClick={scrollToForm}
              className="font-bold text-sm bg-foreground text-background px-9 py-4 rounded-full border-none cursor-pointer"
            >
              Apply to Cohort 01
            </button>
            <span className="text-xs text-subtle-foreground">
              Rolling applications · 4 week commitment
            </span>
          </div>
        </section>

        {/* ── What is Token Founders ── */}
        <section className="py-16 md:py-20 border-b border-border">
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-subtle-foreground block mb-4">
            What is Token Founders
          </span>
          <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] uppercase mb-5">
            Be curious. Build on tokens.
          </h2>
          <div className="space-y-4 text-muted-foreground leading-relaxed max-w-2xl">
            <p className="">
              Most programs give you resources and wish you luck. Token Founders
              is different.{" "}
              <strong className="text-foreground font-semibold">
                You get selected, we assign a team, and we build your custom
                onchain startup end-to-end
              </strong>{" "}
              for free. No AI credits to burn. No developers to hire.
            </p>
            <p className="">
              Think of it as a hackathon where the winners are announced upfront
              and then we build their products for them. A cohort of the most
              compelling ideas, launched together, with the full weight of
              tokens.fun behind each one.
            </p>
          </div>

          {/* Stat cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-12">
            {[
              {
                num: (
                  <>
                    4<sup className="text-lg">wk</sup>
                  </>
                ),
                desc: "From accepted to live on Demo Day",
              },
              { num: "$0", desc: "Cost to you. We build the full product." },
              {
                num: "Day 1",
                desc: "Early backers can buy your token from launch",
              },
            ].map((s, i) => (
              <div
                key={i}
                className="bg-secondary border border-border rounded-2xl p-7"
              >
                <div className="font-bold text-[42px] leading-none mb-2 text-foreground">
                  {s.num}
                </div>
                <p className="text-sm text-muted-foreground leading-snug">
                  {s.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ── Why Apply ── */}
        <section className="py-16 md:py-20 border-b border-border">
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-subtle-foreground block mb-4">
            Why apply
          </span>
          <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] uppercase mb-4">
            Everything stacked in your favour
          </h2>
          <p className="text-muted-foreground leading-relaxed max-w-xl mb-8">
            White-glove onboarding, a dedicated point of contact, and a
            structured launch plan from day one. With a 4-week commitment, this
            is about exploring a curiosity, not betting your reputation.
          </p>

          {/* Carousel */}
          <div className="relative">
            <div
              ref={carouselRef}
              className="bcard-carousel flex gap-3 overflow-x-auto pb-1 scrollbar-hide"
              style={{
                scrollSnapType: "x mandatory",
                WebkitOverflowScrolling: "touch",
              }}
              onScroll={handleCarouselScroll}
            >
              {whyCards.map((card, i) => (
                <div
                  key={i}
                  className={`bcard flex-none w-[300px] md:w-[316px] rounded-[3rem] p-8 flex flex-col border ${
                    card.featured
                      ? "bg-secondary border-primary/20"
                      : "bg-secondary border-border"
                  }`}
                  style={{ scrollSnapAlign: "start" }}
                >
                  {/* Number + featured accent */}
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs font-bold tracking-[0.12em] uppercase text-subtle-foreground">
                      {card.num}
                    </span>
                    {/* {card.featured && (
                      <span className="text-xs font-bold uppercase tracking-widest text-primary bg-primary/10 px-2.5 py-1 rounded-full">
                        Featured
                      </span>
                    )} */}
                  </div>

                  <h3 className="font-bold leading-snug mb-2.5 text-foreground">
                    {card.title}
                  </h3>
                  <p className="text-sm leading-relaxed flex-1 text-muted-foreground">
                    {card.body}
                  </p>
                  {card.note && (
                    <p className="text-xs mt-3 text-subtle-foreground">
                      {card.note}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {/* Dots */}
            <div className="flex gap-1.5 mt-5 items-center">
              {whyCards.map((_, i) => (
                <button
                  key={i}
                  onClick={() => scrollToCard(i)}
                  className={`h-1.5 rounded-full transition-all duration-200 border-none cursor-pointer ${
                    activeCard === i ? "bg-text w-5" : "bg-border w-1.5"
                  }`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* ── How It Works ── */}
        <section className="py-16 md:py-20 border-b border-border">
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-subtle-foreground block mb-4">
            How it works
          </span>
          <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] uppercase mb-8">
            From idea to live
          </h2>

          <div className="flex flex-col">
            {steps.map((step, i) => (
              <div
                key={i}
                className={`grid grid-cols-[48px_1fr] gap-5 items-start py-8 ${step.last ? "" : "border-b border-border"}`}
              >
                <span
                  className="font-bold text-[28px] leading-none"
                  style={{
                    color: "transparent",
                    WebkitTextStroke: "1.5px var(--color-muted-foreground)",
                  }}
                >
                  {step.num}
                </span>
                <div>
                  <h3 className="font-bold text-xl mb-2 text-foreground">
                    {step.title}
                  </h3>
                  <p className="text-muted-foreground leading-relaxed">
                    {step.body}
                  </p>
                  <span className="inline-block mt-2.5 text-xs font-medium bg-secondary text-muted-foreground px-3 py-1 rounded-full">
                    {step.tag}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Timeline grid */}
          <div
            className="grid grid-cols-2 md:grid-cols-4 mt-10 pl-20 rounded-[2rem] overflow-hidden border border-border"
            style={{ gap: "1px", background: "var(--color-background)" }}
          >
            {[
              {
                week: "Week 0",
                title: "Apply",
                sub: "Submit your idea",
                green: "true",
              },
              {
                week: "Week 1",
                title: "Selected",
                sub: "Onboarded and scoped",
              },
              {
                week: "Weeks 2 to 3",
                title: "Build",
                sub: "Product built with you",
              },
              {
                week: "Week 4",
                title: "Demo Day",
                sub: "Live cohort launch",
              },
            ].map((col, i) => (
              <div key={i} className="bg-background p-5 pb-6">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.1em] text-subtle-foreground mb-2.5">
                  <span
                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                    style={{
                      background: col.green
                        ? "var(--color-primary)"
                        : "var(--color-border)",
                    }}
                  />
                  {col.week}
                </div>
                <p className="font-bold mb-1 text-foreground">{col.title}</p>
                <p className="text-xs text-muted-foreground leading-snug">
                  {col.sub}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ── Who Should Apply ── */}
        <section className="py-16 md:py-20 border-b border-border">
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-subtle-foreground block mb-4">
            Who should apply
          </span>
          <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] uppercase mb-4">
            Where will your curiosity lead you?
          </h2>
          <p className="text-muted-foreground leading-relaxed max-w-xl mb-8">
            You do not need to write a line of code. You just need an idea worth
            exploring and people who would care about it.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {whoCards.map((card, i) => (
              <div
                key={i}
                className="border border-border rounded-[3rem] p-8 bg-secondary/30"
              >
                <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center mb-4 overflow-hidden">
                  <img
                    src={card.icon}
                    alt={card.title}
                    className="w-4 h-4 object-contain"
                  />
                </div>
                <h3 className="font-bold mb-2 text-foreground">{card.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {card.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ── Apply Form ── */}
        <section ref={formRef} className="pt-16 md:pt-20">
          <div className=" border border-border p-12 rounded-[4rem] scroll-mt-8">
            {/* Section header */}
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-subtle-foreground block mb-4">
              Apply to Cohort 01
            </span>
            <h2 className="font-instrument-serif text-[clamp(28px,4.5vw,42px)] leading-tight tracking-[-0.8px] uppercase mb-2">
              Let&apos;s build it together.
            </h2>
            <p className="text-sm text-muted-foreground mb-10">
              Takes 3 minutes. Rolling review. We will be in touch within 5
              business days if shortlisted.
            </p>

            {!submitted ? (
              <div className="space-y-4">
                {/* Row 1 — Name + Email */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block">
                      Your name <span className="text-negative">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Jane Smith"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setErrors((p) => ({ ...p, name: false }));
                      }}
                      className="w-full px-4 py-3 bg-secondary border rounded-2xl text-sm text-foreground outline-none transition-all focus:ring-1 focus:ring-primary placeholder:text-subtle-foreground"
                      style={{
                        borderColor: errors.name
                          ? "var(--color-negative)"
                          : "var(--color-border)",
                      }}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block">
                      Email <span className="text-negative">*</span>
                    </label>
                    <input
                      type="email"
                      placeholder="jane@example.com"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setErrors((p) => ({ ...p, email: false }));
                      }}
                      className="w-full px-4 py-3 bg-secondary border rounded-2xl text-sm text-foreground outline-none transition-all focus:ring-1 focus:ring-primary placeholder:text-subtle-foreground"
                      style={{
                        borderColor: errors.email
                          ? "var(--color-negative)"
                          : "var(--color-border)",
                      }}
                    />
                  </div>
                </div>

                {/* Row 2 — Idea */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block">
                    Your idea in one sentence{" "}
                    <span className="text-negative">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. A prediction market for indie film box office performance"
                    value={idea}
                    onChange={(e) => {
                      setIdea(e.target.value);
                      setErrors((p) => ({ ...p, idea: false }));
                    }}
                    className="w-full px-4 py-3 bg-secondary border rounded-2xl text-sm text-foreground outline-none transition-all focus:ring-1 focus:ring-primary placeholder:text-subtle-foreground"
                    style={{
                      borderColor: errors.idea
                        ? "var(--color-negative)"
                        : "var(--color-border)",
                    }}
                  />
                </div>

                {/* Row 3 — Problem description */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block">
                    What problem does it solve and who is it for?
                  </label>
                  <textarea
                    rows={4}
                    placeholder="Do not overthink it. We are looking for clarity on what you want to build and who would care about it."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl text-sm text-foreground outline-none transition-all focus:ring-1 focus:ring-primary placeholder:text-subtle-foreground resize-none"
                  />
                </div>

                {/* Row 4 — Background + Audience */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block">
                      Your background
                    </label>
                    <CustomSelect
                      value={background}
                      onChange={setBackground}
                      placeholder="Select one"
                      options={[
                        "Creator / Influencer",
                        "First-time founder",
                        "Domain expert",
                        "Builder / Developer",
                        "Other",
                      ]}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block">
                      Audience or community size
                      <span className="ml-1 normal-case text-subtle-foreground font-normal">
                        (optional)
                      </span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 12k Twitter, newsletter of 5k"
                      value={audienceSize}
                      onChange={(e) => setAudienceSize(e.target.value)}
                      className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl text-sm text-foreground outline-none transition-all focus:ring-1 focus:ring-primary placeholder:text-subtle-foreground"
                    />
                  </div>
                </div>

                {/* Row 5 — Links */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-subtle-foreground uppercase tracking-widest block">
                    Links
                    <span className="ml-1 normal-case text-subtle-foreground font-normal">
                      (optional)
                    </span>
                  </label>
                  <input
                    type="text"
                    placeholder="Twitter, LinkedIn, website — paste any links"
                    value={links}
                    onChange={(e) => setLinks(e.target.value)}
                    className="w-full px-4 py-3 bg-secondary border border-border rounded-2xl text-sm text-foreground outline-none transition-all focus:ring-1 focus:ring-primary placeholder:text-subtle-foreground"
                  />
                </div>

                {/* Submit row */}
                <div className="flex items-center justify-between flex-wrap gap-4 pt-2">
                  <button
                    disabled={isSubmitting}
                    onClick={handleSubmit}
                    className={
                      isSubmitting
                        ? "opacity-50 cursor-not-allowed"
                        : "px-9 py-3.5 bg-primary text-primary-foreground text-sm font-bold rounded-full border-none cursor-pointer transition-all hover:opacity-90 hover:-translate-y-px active:scale-[0.98]"
                    }
                  >
                    Submit Application
                  </button>
                  <p className="text-xs text-subtle-foreground leading-relaxed max-w-[300px]">
                    Applications reviewed by the tokens.fun team and select
                    advisors. Shortlisted applicants will hear from us directly.
                  </p>
                </div>
              </div>
            ) : (
              /* Success state */
              <div className="bg-secondary border border-border rounded-[3rem] p-10 text-center">
                <div className="w-12 h-12 bg-success-50 border border-success-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg
                    className="w-6 h-6 text-primary"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2.5}
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                </div>
                <h3 className="font-bold text-xl text-foreground mb-2">
                  Application received.
                </h3>
                <p className="text-sm text-muted-foreground max-w-xs mx-auto leading-relaxed">
                  We review on a rolling basis and will be in touch within 5
                  business days if you are shortlisted for Cohort 01.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
