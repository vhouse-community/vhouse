"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight, Briefcase, Check, CircleAlert, CircleDollarSign, Clapperboard, Code2, Coffee,
  Factory, Gift, Globe2, GraduationCap, Laptop, ListChecks, MessagesSquare, Mic, Palette, PenLine,
  Rocket, RotateCcw, SearchCheck, ShieldCheck, ShoppingBag, Sparkles, Star, TrendingUp, Users,
  Wallet, Workflow, Wrench, Zap, type LucideIcon,
} from "lucide-react";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { FilterSelect } from "../ui/select";
import { brandIconFor } from "./ai-stack";
import { accessInfo, freeTierLabels, persianLabels, type ToolDefinition } from "../../lib/tool-advisor-catalog";
import {
  budgets, businesses, iranPriorities, needIds, needs, pick, teamLabels,
  type BudgetMode, type BusinessType, type IranPriority, type NeedId, type TeamSize,
} from "../../lib/tool-advisor-data";
import {
  recommend, type AdvisorInput, type AlternativeReason, type BadgeId,
  type AlternativeRecommendation, type NeedRecommendation, type Recommendation,
} from "../../lib/tool-advisor";
import styles from "./tool-advisor.module.css";

interface SpeechResultLike { isFinal: boolean; 0?: { transcript?: string } }
interface SpeechEventLike { results: { length: number; [index: number]: SpeechResultLike } }
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;
type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
};

function getSpeechRecognition() {
  if (typeof window === "undefined") return undefined;
  const speechWindow = window as SpeechWindow;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
}

const needIcons: Record<NeedId, LucideIcon> = {
  content: PenLine,
  support: MessagesSquare,
  sales: TrendingUp,
  visual: Palette,
  site: Globe2,
  coding: Code2,
  ops: Workflow,
  research: SearchCheck,
};

const businessIcons: Record<BusinessType, LucideIcon> = {
  cafe: Coffee,
  shop: ShoppingBag,
  freelancer: Laptop,
  creator: Clapperboard,
  tech: Code2,
  education: GraduationCap,
  service: Wrench,
  trade: Factory,
  general: Briefcase,
};

const extraToolIcons: Record<string, LucideIcon> = {
  manychat: MessagesSquare,
  woocommerce: Globe2,
  shopify: ShoppingBag,
  framer: Globe2,
  n8n: Workflow,
  "github-copilot": Code2,
};

const badgeIcons: Record<BadgeId, LucideIcon> = {
  best: Star,
  cheapest: CircleDollarSign,
  "best-free": Gift,
  easiest: Zap,
};

const badgeText: Record<BadgeId, string> = {
  best: "Best overall",
  cheapest: "Cheapest",
  "best-free": "Best free",
  easiest: "Easiest start",
};

const reasonText: Record<AlternativeReason, string> = {
  specialist: "More specialized for this task",
  cheaper: "Cheaper",
  easier: "Easier to start",
  powerful: "More powerful",
  iran: "Easier access from Iran",
  complementary: "Good complement",
};

const teamOptions: TeamSize[] = ["solo", "small", "team", "large"];
const budgetOptions: BudgetMode[] = ["lean", "balanced", "quality"];
const iranOptions: IranPriority[] = ["important", "any"];

const examplePrompts = [
  {
    id: "cafe",
    label: "Café owner",
    text: "I have a small café; I want an online menu, quick replies to DMs and a weekly Instagram post.",
  },
  {
    id: "shop",
    label: "Online shop",
    text: "I run an online clothing shop. I want better product photos, captions, quick customer replies and a proper online store.",
  },
  {
    id: "freelancer",
    label: "Freelancer",
    text: "I'm a freelance graphic designer. I need more clients, quick proposals and a way to keep project work organized.",
  },
  {
    id: "team",
    label: "Software team",
    text: "We're a 6-person software team. We want faster coding, tidier team docs and launch content for our new product.",
  },
] as const;

function ToolMark({ tool }: { tool: ToolDefinition }) {
  const Brand = brandIconFor({ id: tool.id, name: tool.name });
  const Fallback = extraToolIcons[tool.id] ?? Sparkles;
  return (
    <span className={styles.toolMark} aria-hidden>
      {Brand ? <Brand size={22} /> : <Fallback size={20} />}
    </span>
  );
}

function BadgeList({ badges }: { badges: BadgeId[] }) {
  const t = useTranslator();
  if (!badges.length) return null;
  return (
    <ul className={styles.badges} aria-label={t("Badges")}>
      {badges.map((badge) => {
        const Icon = badgeIcons[badge];
        return (
          <li key={badge} className={styles.badge} data-badge={badge}>
            <Icon size={12} aria-hidden />{t(badgeText[badge])}
          </li>
        );
      })}
    </ul>
  );
}

function PrimaryCard({ need, recommendation }: { need: NeedId; recommendation: Recommendation }) {
  const t = useTranslator();
  const locale = useLocale();
  const { formatPercent } = useFormats();
  const { tool, offer, badges, score } = recommendation;
  const access = accessInfo[tool.access];
  const titleId = `advisor-tool-${need}-${tool.id}`;
  return (
    <article className={styles.primaryCard} aria-labelledby={titleId}>
      <div className={styles.cardTop}>
        <div className={styles.toolIdentity}>
          <ToolMark tool={tool} />
          <div className={styles.toolHeading}>
            <BadgeList badges={badges} />
            <h4 id={titleId} dir="auto">{tool.name}</h4>
            <p className={styles.toolMeta}>{pick(tool.category, locale)}</p>
          </div>
        </div>
        <div className={styles.matchScore}>
          <strong>{formatPercent(score / 100)}</strong>
          <span>{t("match")}</span>
        </div>
      </div>
      <p className={styles.toolTagline} dir="auto">{pick(tool.tagline, locale)}</p>
      <dl className={styles.offerFacts}>
        <div>
          <dt>{t("Where it helps")}</dt>
          <dd dir="auto">{pick(offer.helps, locale)}</dd>
        </div>
        <div>
          <dt>{t("What changes for you")}</dt>
          <dd dir="auto">{pick(offer.benefit, locale)}</dd>
        </div>
      </dl>
      <div className={styles.accessBox}>
        <dl className={styles.accessFacts}>
          <div>
            <dt>{t("Cost")}</dt>
            <dd dir="auto">{pick(tool.priceLabel, locale)}</dd>
          </div>
          <div>
            <dt>{t("Conditions and access")}</dt>
            <dd>
              {pick(access.label, locale)} · {pick(freeTierLabels[tool.freeTier], locale)} · {pick(persianLabels[tool.persian], locale)}
            </dd>
          </div>
        </dl>
        <p className={styles.accessHint}>{pick(access.hint, locale)}</p>
      </div>
      <div className={styles.cardActions}>
        <a className={`button primary ${styles.primaryLink}`} href={tool.site} target="_blank" rel="noopener noreferrer">
          {t("Try {name}", { name: tool.name })} <ArrowUpRight size={16} aria-hidden />
          <span className={styles.srOnly}>{t("(opens in a new tab)")}</span>
        </a>
      </div>
    </article>
  );
}

function AlternativeList({ alternatives }: { alternatives: AlternativeRecommendation[] }) {
  const t = useTranslator();
  const locale = useLocale();
  if (!alternatives.length) return null;
  return (
    <div className={styles.alternatives}>
      <h5 className={styles.alternativesTitle}>{t("Alternatives")}</h5>
      <ul className={styles.altList}>
        {alternatives.map((alternative) => {
          const { tool, offer, badges, reasons } = alternative;
          const hasCheaperBadge = badges.includes("cheapest") || badges.includes("best-free");
          const visibleReasons = reasons.filter((reason) =>
            !(reason === "cheaper" && hasCheaperBadge) &&
            !(reason === "easier" && badges.includes("easiest")));
          const access = accessInfo[tool.access];
          return (
            <li key={tool.id} className={styles.altCard}>
              <div className={styles.altMain}>
                <div className={styles.altHeading}>
                  <strong dir="auto">{tool.name}</strong>
                  <span className={styles.altPills}>
                    {badges.map((badge) => {
                      const Icon = badgeIcons[badge];
                      return <span key={badge} className={styles.altBadge} data-badge={badge}><Icon size={12} aria-hidden />{t(badgeText[badge])}</span>;
                    })}
                    {visibleReasons.map((reason) => <span key={reason} className={styles.altReason}>{t(reasonText[reason])}</span>)}
                  </span>
                </div>
                <p className={styles.altHelps} dir="auto">{pick(offer.helps, locale)}</p>
                <p className={styles.altMeta}>
                  {pick(tool.priceLabel, locale)} · {pick(access.label, locale)} · {pick(persianLabels[tool.persian], locale)}
                </p>
              </div>
              <a
                className={styles.altLink}
                href={tool.site}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("Visit {name} website (opens in a new tab)", { name: tool.name })}
              >
                {t("View site")} <ArrowUpRight size={14} aria-hidden />
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function comparisonRows(groups: NeedRecommendation[]) {
  const rows = new Map<string, { tool: ToolDefinition; needs: NeedId[]; primary: boolean }>();
  const add = (recommendation: Recommendation, need: NeedId, primary: boolean) => {
    const existing = rows.get(recommendation.tool.id);
    if (existing) {
      if (!existing.needs.includes(need)) existing.needs.push(need);
      if (primary) existing.primary = true;
    } else {
      rows.set(recommendation.tool.id, { tool: recommendation.tool, needs: [need], primary });
    }
  };
  for (const group of groups) {
    add(group.primary, group.need, true);
    for (const alternative of group.alternatives) add(alternative, group.need, false);
  }
  return [...rows.values()].sort((a, b) => Number(b.primary) - Number(a.primary));
}

export function ToolAdvisor() {
  const t = useTranslator();
  const locale = useLocale();
  const { formatNumber } = useFormats();
  const [description, setDescription] = useState("");
  const [selectedNeeds, setSelectedNeeds] = useState<NeedId[]>([]);
  const [budget, setBudget] = useState<BudgetMode>("balanced");
  const [iran, setIran] = useState<IranPriority>("important");
  const [team, setTeam] = useState<TeamSize | "auto">("auto");
  const [submitted, setSubmitted] = useState<AdvisorInput | null>(null);
  const [error, setError] = useState("");
  const [voiceError, setVoiceError] = useState("");
  const [speechSupported, setSpeechSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const resultsRef = useRef<HTMLElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const manualStopRef = useRef(false);
  const scrollOnResultRef = useRef(false);

  const result = useMemo(() => submitted ? recommend(submitted) : null, [submitted]);
  const stale = Boolean(submitted && submitted.description !== description.trim());

  useEffect(() => {
    setSpeechSupported(Boolean(getSpeechRecognition()));
    return () => {
      const recognition = recognitionRef.current;
      if (!recognition) return;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
      recognitionRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!scrollOnResultRef.current || !result) return;
    scrollOnResultRef.current = false;
    const node = resultsRef.current;
    if (!node) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    node.focus({ preventScroll: true });
  }, [result]);

  function clearErrorIfReady(nextDescription = description, nextNeeds = selectedNeeds) {
    if (error && (nextDescription.trim() || nextNeeds.length)) setError("");
  }

  function syncSubmitted(patch: Partial<AdvisorInput>) {
    setSubmitted((current) => current ? { ...current, ...patch } : current);
  }

  function handleDescriptionChange(value: string) {
    setDescription(value);
    clearErrorIfReady(value);
    if (voiceError) setVoiceError("");
  }

  function toggleNeed(need: NeedId) {
    const next = selectedNeeds.includes(need) ? selectedNeeds.filter((item) => item !== need) : [...selectedNeeds, need];
    setSelectedNeeds(next);
    clearErrorIfReady(description, next);
    syncSubmitted({ needs: next });
  }

  function chooseBudget(next: BudgetMode) {
    setBudget(next);
    syncSubmitted({ budget: next });
  }

  function chooseIran(next: IranPriority) {
    setIran(next);
    syncSubmitted({ iran: next });
  }

  function chooseTeam(next: TeamSize | "auto") {
    setTeam(next);
    syncSubmitted({ team: next });
  }

  function runAnalysis(nextDescription: string) {
    const trimmed = nextDescription.trim();
    if (!trimmed && selectedNeeds.length === 0) {
      setError(t("Describe your work or pick at least one task."));
      textareaRef.current?.focus();
      return;
    }
    setError("");
    setVoiceError("");
    scrollOnResultRef.current = true;
    setSubmitted({ description: trimmed, needs: selectedNeeds, budget, iran, team });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    runAnalysis(description);
  }

  function applyExample(text: string) {
    setDescription(text);
    setError("");
    setVoiceError("");
    runAnalysis(text);
  }

  function reset() {
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
      recognitionRef.current = null;
    }
    setListening(false);
    manualStopRef.current = false;
    setDescription("");
    setSelectedNeeds([]);
    setBudget("balanced");
    setIran("important");
    setTeam("auto");
    setSubmitted(null);
    setError("");
    setVoiceError("");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function voiceErrorMessage(code?: string) {
    if (code === "not-allowed" || code === "service-not-allowed") {
      return t("Microphone access is blocked. Allow it in your browser or type instead.");
    }
    if (code === "no-speech") return t("No speech was detected. Try again or type instead.");
    if (code === "audio-capture") return t("No microphone was found. Check your device or type instead.");
    if (code === "network") return t("Voice input needs a network connection. You can type instead.");
    return t("Voice input couldn't start. Try again or type instead.");
  }

  function toggleVoice() {
    if (listening) {
      manualStopRef.current = true;
      recognitionRef.current?.stop();
      return;
    }
    const Recognition = getSpeechRecognition();
    if (!Recognition) return;
    setVoiceError("");
    manualStopRef.current = false;
    const base = description.trim();
    let heard = false;
    let failed = false;
    const recognition = new Recognition();
    recognition.lang = locale === "fa" ? "fa-IR" : locale === "ru" ? "ru-RU" : "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      let finalText = "";
      let draftText = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const entry = event.results[index];
        const transcript = entry[0]?.transcript ?? "";
        if (transcript.trim()) heard = true;
        if (entry.isFinal) finalText += `${transcript} `;
        else draftText += `${transcript} `;
      }
      const combined = `${finalText}${draftText}`.trim();
      if (!combined) return;
      setDescription(base ? `${base} ${combined}` : combined);
      setError("");
    };
    recognition.onerror = (event) => {
      failed = true;
      setListening(false);
      recognitionRef.current = null;
      setVoiceError(voiceErrorMessage(event.error));
    };
    recognition.onend = () => {
      setListening(false);
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (!heard && !failed && !manualStopRef.current) setVoiceError(t("Didn't catch that. Try again or type instead."));
    };
    try {
      recognitionRef.current = recognition;
      recognition.start();
      setListening(true);
    } catch {
      recognitionRef.current = null;
      setVoiceError(voiceErrorMessage());
    }
  }

  const rows = result ? comparisonRows(result.groups) : [];
  const firstGroup = result?.groups[0];
  const secondGroup = result?.groups[1];
  const firstTool = firstGroup?.primary.tool;
  const firstStartKey = firstTool
    ? (firstTool.monthly === 0 || firstTool.freeTier === "generous" || firstTool.freeTier === "limited"
        ? "Start on the free plan and use it for one real task today: {job}"
        : firstTool.freeTier === "trial"
          ? "Use the free trial for one real task today: {job}"
          : "Start with the lowest paid plan and use it for one real task today: {job}")
    : null;
  const hasVpnTool = rows.some((row) => row.tool.access === "vpn-card");
  const BusinessIcon = result ? businessIcons[result.profile.business] : Briefcase;

  return (
    <div className={`shell ${styles.shell}`}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.heroEyebrow}><Sparkles size={15} aria-hidden />{t("AI tool advisor")}</p>
          <h1>{t("Tell us your work in one sentence. Get the right tools.")}</h1>
          <p className={styles.heroText}>{t("Describe what you do and what slows you down. We'll match each part of your work with a tool, what it solves, what it costs, and whether it works from Iran.")}</p>
          <ul className={styles.heroPoints}>
            <li><Check size={15} aria-hidden />{t("No sign-up")}</li>
            <li><Check size={15} aria-hidden />{t("Runs in your browser")}</li>
            <li><Check size={15} aria-hidden />{t("Speak or type")}</li>
          </ul>
        </div>
        <section className={styles.heroPanel} aria-labelledby="advisor-how-title">
          <h2 id="advisor-how-title">{t("How it works")}</h2>
          <ol className={styles.heroSteps}>
            <li>
              <span className={styles.heroStepIcon} aria-hidden><Mic size={18} /></span>
              <div><strong>{t("Say what you do")}</strong><span>{t("One sentence, by voice or typing.")}</span></div>
            </li>
            <li>
              <span className={styles.heroStepIcon} aria-hidden><Sparkles size={18} /></span>
              <div><strong>{t("We match each task")}</strong><span>{t("Best tool, why it helps, cost and access from Iran.")}</span></div>
            </li>
            <li>
              <span className={styles.heroStepIcon} aria-hidden><Rocket size={18} /></span>
              <div><strong>{t("Start with a simple plan")}</strong><span>{t("Try the top pick or compare alternatives.")}</span></div>
            </li>
          </ol>
        </section>
      </header>

      <section className={styles.builder} aria-labelledby="advisor-builder-title">
        <div className={styles.builderHeader}>
          <div>
            <h2 id="advisor-builder-title">{t("Describe your work")}</h2>
            <p>{t("One sentence is enough. Add quick picks only if you want sharper results.")}</p>
          </div>
          <span className={styles.privateBadge}><ShieldCheck size={14} aria-hidden />{t("Private · no sign-up")}</span>
        </div>
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={styles.promptField}>
            <div className={styles.fieldTop}>
              <label htmlFor="advisor-description">{t("What do you do, and what takes too much time?")}</label>
              {speechSupported ? (
                <button
                  type="button"
                  className={styles.voiceButton}
                  data-listening={listening || undefined}
                  aria-pressed={listening}
                  aria-label={listening ? t("Stop voice input") : t("Describe with voice")}
                  onClick={toggleVoice}
                >
                  <span className={styles.liveDot} data-active={listening || undefined} aria-hidden />
                  <Mic size={16} aria-hidden />{listening ? t("Stop") : t("Speak")}
                </button>
              ) : null}
            </div>
            <textarea
              id="advisor-description"
              ref={textareaRef}
              dir="auto"
              rows={3}
              maxLength={600}
              value={description}
              readOnly={listening}
              placeholder={t("Example: I run a small café and need help with Instagram posts, DMs and an online menu.")}
              aria-invalid={error ? true : undefined}
              aria-describedby="advisor-description-hint"
              onChange={(event) => handleDescriptionChange(event.target.value)}
            />
            <div className={styles.fieldFoot}>
              <p id="advisor-description-hint" className={styles.hint} role={listening ? "status" : undefined}>
                {listening ? t("Listening… speak naturally, then tap stop.") : t("No need to write perfectly. Mention your business and what's annoying you.")}
              </p>
              {voiceError ? <p className={styles.voiceError} role="alert"><CircleAlert size={15} aria-hidden />{voiceError}</p> : null}
            </div>
          </div>

          <div className={styles.examples}>
            <span className={styles.examplesLabel}>{t("Try an example:")}</span>
            <div className={styles.exampleChips}>
              {examplePrompts.map((example) => (
                <button key={example.id} type="button" className={styles.exampleChip} onClick={() => applyExample(t(example.text))}>
                  {t(example.label)}
                </button>
              ))}
            </div>
          </div>

          <fieldset className={styles.needsFieldset}>
            <legend>{t("Or tap what takes the most time")} <span className={styles.optional}>{t("optional")}</span></legend>
            <div className={styles.needChips}>
              {needIds.map((need) => {
                const active = selectedNeeds.includes(need);
                const Icon = needIcons[need];
                return (
                  <button key={need} type="button" className={styles.needChip} aria-pressed={active} data-need={need} onClick={() => toggleNeed(need)}>
                    <Icon size={16} aria-hidden />
                    <span>{pick(needs[need].label, locale)}</span>
                    {active ? <Check size={14} aria-hidden /> : null}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className={styles.optionsRow}>
            <fieldset className={styles.optionGroup}>
              <legend>{t("Budget")}</legend>
              <div className={styles.segmented}>
                {budgetOptions.map((mode) => (
                  <button key={mode} type="button" className={styles.segmentButton} aria-pressed={budget === mode}
                    title={pick(budgets[mode].hint, locale)} onClick={() => chooseBudget(mode)}>
                    {pick(budgets[mode].label, locale)}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className={styles.optionGroup}>
              <legend>{t("Access from Iran")}</legend>
              <div className={styles.segmented}>
                {iranOptions.map((priority) => (
                  <button key={priority} type="button" className={styles.segmentButton} aria-pressed={iran === priority}
                    title={pick(iranPriorities[priority].hint, locale)} onClick={() => chooseIran(priority)}>
                    {pick(iranPriorities[priority].label, locale)}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className={styles.teamField}>
              <span className={styles.teamLabel}>{t("Team size")}</span>
              <FilterSelect
                variant="field"
                label={t("Team size")}
                value={team}
                onChange={(next) => chooseTeam(next as TeamSize | "auto")}
                options={[
                  ["auto", t("Detect automatically")],
                  ...teamOptions.map((size) => [size, pick(teamLabels[size], locale)] as const),
                ]}
              />
            </div>
          </div>

          {error ? <p className={styles.formError} role="alert"><CircleAlert size={16} aria-hidden />{error}</p> : null}

          <div className={styles.submitRow}>
            <button className={`button primary ${styles.submitButton}`} type="submit">
              <Sparkles size={17} aria-hidden />{submitted ? t("Update recommendations") : t("Show my tool plan")}
            </button>
            <span className={styles.submitNote}>{t("Instant results · no email needed")}</span>
          </div>
          {stale ? <p className={styles.staleHint} role="status">{t("Your sentence changed. Press update to refresh the plan.")}</p> : null}
        </form>
      </section>

      {result && firstGroup ? (
        <section ref={resultsRef} tabIndex={-1} className={styles.results} aria-labelledby="advisor-results-title">
          <p className={styles.srOnly} role="status">
            {t("{count} recommendations ready.", { count: formatNumber(result.groups.length) })}
          </p>
          <header className={styles.resultsHeader}>
            <div>
              <p className={styles.resultsEyebrow}><Sparkles size={15} aria-hidden />{t("Your tailored plan")}</p>
              <h2 id="advisor-results-title">{t("{count} work areas, matched with tools", { count: formatNumber(result.groups.length) })}</h2>
            </div>
            <button type="button" className="button" onClick={reset}><RotateCcw size={16} aria-hidden />{t("Start over")}</button>
          </header>

          {result.fallback ? (
            <p className={styles.fallbackNote} role="note">
              <CircleAlert size={17} aria-hidden />
              <span>{t("We couldn't tell your exact business from that sentence, so here's a practical general starting point. Add a few words or pick tasks above for sharper results.")}</span>
            </p>
          ) : null}

          <section className={styles.understand} aria-labelledby="advisor-understood-title">
            <h3 id="advisor-understood-title">{t("What we understood")}</h3>
            <dl className={styles.understandGrid}>
              <div>
                <dt><BusinessIcon size={14} aria-hidden />{t("Business")}</dt>
                <dd>{pick(businesses[result.profile.business].label, locale)}</dd>
              </div>
              <div>
                <dt><Users size={14} aria-hidden />{t("Team size")}</dt>
                <dd>{pick(teamLabels[result.profile.team], locale)}</dd>
              </div>
              <div>
                <dt><Wallet size={14} aria-hidden />{t("Budget")}</dt>
                <dd>{pick(budgets[result.profile.budget].label, locale)}</dd>
              </div>
              <div>
                <dt><ShieldCheck size={14} aria-hidden />{t("Access from Iran")}</dt>
                <dd>{pick(iranPriorities[result.profile.iran].label, locale)}</dd>
              </div>
            </dl>
            <div className={styles.focusNeeds}>
              <span className={styles.focusLabel}>{t("Focus areas")}</span>
              <ul className={styles.focusList}>
                {result.profile.needs.map((need) => {
                  const Icon = needIcons[need];
                  const selected = result.profile.selectedNeeds.includes(need);
                  return (
                    <li key={need} className={styles.focusItem} data-selected={selected || undefined}>
                      <Icon size={14} aria-hidden />
                      {pick(needs[need].label, locale)}
                      <em>{selected ? t("selected") : t("inferred")}</em>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>

          <div className={styles.planStrip}>
            <div className={styles.planStat}>
              <ListChecks size={20} aria-hidden />
              <span>{t("Primary tools")}</span>
              <strong>{formatNumber(result.plan.primaryCount)}</strong>
            </div>
            <div className={styles.planStat}>
              <Gift size={20} aria-hidden />
              <span>{t("Free to start")}</span>
              <strong>{t("{free} of {total}", { free: formatNumber(result.plan.freeStarterCount), total: formatNumber(result.plan.primaryCount) })}</strong>
            </div>
            <div className={styles.planStat}>
              <CircleDollarSign size={20} aria-hidden />
              <span>{t("If you upgrade every primary pick")}</span>
              <strong>{t("{amount} USD/month", { amount: formatNumber(result.plan.monthlyTotal) })}</strong>
            </div>
          </div>

          <div className={styles.groups}>
            {result.groups.map((group, index) => {
              const Icon = needIcons[group.need];
              return (
                <section key={group.need} className={styles.group} aria-labelledby={`advisor-need-${group.need}`}>
                  <header className={styles.groupHeader}>
                    <span className={styles.groupIcon} aria-hidden><Icon size={20} /></span>
                    <div className={styles.groupHeading}>
                      <p className={styles.groupStep}>{t("Part {number}", { number: formatNumber(index + 1) })}</p>
                      <h3 id={`advisor-need-${group.need}`}>{pick(needs[group.need].label, locale)}</h3>
                      <p>{pick(needs[group.need].description, locale)}</p>
                    </div>
                  </header>
                  <PrimaryCard need={group.need} recommendation={group.primary} />
                  <AlternativeList alternatives={group.alternatives} />
                </section>
              );
            })}
          </div>

          <section className={styles.compareSection} aria-labelledby="advisor-compare-title">
            <h3 id="advisor-compare-title">{t("Compare at a glance")}</h3>
            <p className={styles.sectionIntro}>{t("Every primary pick and alternative side by side.")}</p>
            <div className={styles.tableScroll} role="region" aria-labelledby="advisor-compare-title" tabIndex={0}>
              <table className={styles.compareTable}>
                <caption className={styles.srOnly}>{t("Comparison of recommended tools")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("Tool")}</th>
                    <th scope="col">{t("Helps with")}</th>
                    <th scope="col">{t("Free plan")}</th>
                    <th scope="col">{t("Paid from")}</th>
                    <th scope="col">{t("Access from Iran")}</th>
                    <th scope="col">{t("Persian")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.tool.id} data-primary={row.primary || undefined}>
                      <th scope="row">
                        <span className={styles.tableTool}>
                          {row.tool.name}
                          {row.primary ? <em>{t("Primary")}</em> : null}
                        </span>
                      </th>
                      <td>{row.needs.map((need) => pick(needs[need].label, locale)).join(locale === "fa" ? "، " : ", ")}</td>
                      <td>{pick(freeTierLabels[row.tool.freeTier], locale)}</td>
                      <td>{row.tool.monthly === 0 ? t("Free") : t("{amount} USD/month", { amount: formatNumber(row.tool.monthly) })}</td>
                      <td>{pick(accessInfo[row.tool.access].label, locale)}</td>
                      <td>{pick(persianLabels[row.tool.persian], locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className={styles.startPlan} aria-labelledby="advisor-plan-title">
            <header className={styles.planHeader}>
              <span className={styles.planIcon} aria-hidden><Rocket size={20} /></span>
              <div>
                <h3 id="advisor-plan-title">{t("Your first steps")}</h3>
                <p>{t("Don't set up everything at once. Start with one real task, then add the next tool when it saves you time.")}</p>
              </div>
            </header>
            <ol className={styles.planSteps}>
              <li className={styles.planStep}>
                <span className={styles.stepNumber} aria-hidden>{formatNumber(1)}</span>
                <div>
                  <h4>{t("Try {tool} for {task}", { tool: firstGroup.primary.tool.name, task: pick(needs[firstGroup.need].label, locale) })}</h4>
                  <p>{firstStartKey ? t(firstStartKey, { job: pick(firstGroup.primary.offer.helps, locale) }) : null}</p>
                </div>
              </li>
              <li className={styles.planStep}>
                <span className={styles.stepNumber} aria-hidden>{formatNumber(2)}</span>
                {secondGroup ? (
                  <div>
                    <h4>{t("Add {tool} for {task}", { tool: secondGroup.primary.tool.name, task: pick(needs[secondGroup.need].label, locale) })}</h4>
                    <p>{t("Once the first task feels easy, try this tool for: {result}", { result: pick(secondGroup.primary.offer.benefit, locale) })}</p>
                  </div>
                ) : (
                  <div>
                    <h4>{t("Compare one alternative")}</h4>
                    <p>{t("Try the top alternative above on the same real task before paying for anything.")}</p>
                  </div>
                )}
              </li>
              <li className={styles.planStep}>
                <span className={styles.stepNumber} aria-hidden>{formatNumber(3)}</span>
                <div>
                  <h4>{t("Review after one week")}</h4>
                  <p>
                    {result.plan.freeStarterCount > 0 && result.plan.monthlyTotal > 0
                      ? t("Stay on free plans while you test. Upgrade only a tool that saves you time every week; all {count} primary picks would cost about {amount} USD/month if you paid for them all.", { count: formatNumber(result.plan.primaryCount), amount: formatNumber(result.plan.monthlyTotal) })
                      : result.plan.freeStarterCount > 0
                        ? t("Stay on free plans while you test. Upgrade only a tool that saves you time every week.")
                        : t("Start small and upgrade only after a tool saves you time every week.")}
                  </p>
                </div>
              </li>
            </ol>
            {hasVpnTool ? (
              <p className={styles.planNote}>
                <ShieldCheck size={16} aria-hidden />
                {t("Some picks need a VPN and an international card from Iran. Each card shows the exact access condition.")}
              </p>
            ) : null}
          </section>

          <p className={styles.disclaimer}>
            {t("Recommendations are a starting point based on your answers. Prices and access rules can change; check each tool's site before paying.")}
          </p>
        </section>
      ) : null}
    </div>
  );
}
