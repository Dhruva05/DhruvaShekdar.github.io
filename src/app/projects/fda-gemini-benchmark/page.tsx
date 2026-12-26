import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { ResultsTableHint } from "@/components/projects/results-table-hint";

import {
  fdaBenchmarkAssets,
  fdaBenchmarkLimitations,
  fdaBenchmarkLinks,
  fdaBenchmarkMetrics,
  fdaBenchmarkNextSteps,
  fdaBenchmarkResults,
  fdaBenchmarkScoring,
  fdaBenchmarkStages,
} from "@/content/fda-gemini-benchmark";
import { assetPath } from "@/lib/paths";

const siteUrl =
  "https://dhruva05.github.io/DhruvaShekdar.github.io";
const pageUrl = `${siteUrl}/projects/fda-gemini-benchmark`;

export const metadata: Metadata = {
  title: "FDA-Gemini Benchmark | Grounded LLM Evaluation",
  description:
    "An evidence-first case study of a Harbor benchmark for grounded LLM reasoning over FDA drug labels, with hidden verifiers, fractional scoring, and failure analysis.",
  alternates: {
    canonical: pageUrl,
  },
  openGraph: {
    title: "FDA-Gemini Benchmark | Grounded LLM Evaluation",
    description:
      "Twelve Harbor task suites testing retrieval, citations, clinical qualifiers, structured dosage, and calibrated refusal across FDA drug labels.",
    url: pageUrl,
    type: "article",
    images: [
      {
        url: `${siteUrl}${fdaBenchmarkAssets.difficultyProfile}`,
        width: 1780,
        height: 1037,
        alt: "FDA benchmark difficulty profile by task family",
      },
    ],
  },
};

export default function FdaGeminiBenchmarkPage() {
  return (
    <main id="main-content" className="page-shell case-study">
      <header className="case-study__hero">
        <a href={assetPath("/")} className="case-study__back-link">
          <ArrowLeft aria-hidden="true" />
          Back to home
        </a>
        <div className="case-study__hero-grid">
          <div>
            <p className="case-study__category">
              LLM evaluation and grounded clinical QA
            </p>
            <h1 className="case-study__title--wide">
              FDA-Gemini Benchmark
            </h1>
          </div>
          <div className="case-study__introduction">
            <p className="case-study__lede">
              A reproducible benchmark for testing whether LLM agents can
              reason over FDA drug labels while preserving evidence,
              clinically important qualifiers, and refusal discipline.
            </p>
            <p>
              The project moves beyond answer similarity with isolated Harbor
              tasks, hidden deterministic verifiers, fractional rewards, and
              trajectory-level failure analysis.
            </p>
            <div className="case-study__actions">
              <Link
                href={fdaBenchmarkLinks.repository}
                target="_blank"
                rel="noreferrer"
                className="button"
              >
                View repository
                <ArrowUpRight aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
        <dl className="case-study__metrics">
          {fdaBenchmarkMetrics.map((metric) => (
            <div key={metric.label}>
              <dt>{metric.label}</dt>
              <dd>{metric.shortValue}</dd>
            </div>
          ))}
        </dl>
        <p className="case-study__benchmark-note">
          Independent research benchmark. The 0.700 aggregate covers 23
          recorded scored hard-set trials; the plots below compare a narrower
          three-run Gemini subset. Benchmark outputs are not medical advice.
        </p>
      </header>

      <section className="case-study__section">
        <div className="case-study__section-heading">
          <p className="section-label">01 / Problem</p>
          <div>
            <h2>Correct words are not enough</h2>
            <p>
              In label-grounded QA, an answer can sound plausible while citing
              the wrong product, dropping a population restriction, changing a
              dose, or answering a claim the source never supports.
            </p>
          </div>
        </div>
        <div className="case-study__split">
          <article>
            <h3>What the benchmark tests</h3>
            <p>
              Retrieval from long labels, exact warning and dosage extraction,
              multi-section synthesis, cross-label comparison, mixed batches,
              and calibrated refusal for near-miss questions.
            </p>
          </article>
          <article>
            <h3>What counts as grounded</h3>
            <p>
              Every expected question ID must be present in valid JSON, cited
              passages must belong to the correct label, quotes must occur in
              those passages, and clinical claims must retain their qualifiers.
            </p>
          </article>
        </div>
      </section>

      <section className="case-study__section">
        <div className="case-study__section-heading">
          <p className="section-label">02 / Pipeline</p>
          <div>
            <h2>From corpus to diagnosis</h2>
            <p>
              The workflow keeps data profiling, task construction, execution,
              scoring, and error analysis reproducible as separate stages.
            </p>
          </div>
        </div>
        <ol className="process-flow">
          {fdaBenchmarkStages.map((stage) => (
            <li key={stage.label} className="process-flow__stage">
              <p className="process-flow__index">{stage.label}</p>
              <h3>{stage.title}</h3>
              <p>{stage.description}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="case-study__section">
        <div className="case-study__section-heading">
          <p className="section-label">03 / Verifier</p>
          <div>
            <h2>Strict outcomes, useful gradients</h2>
            <p>
              Binary pass/fail protects the safety-critical threshold, while
              fractional reward reveals whether a failure came from structure,
              content, qualifiers, citations, or refusal behavior.
            </p>
          </div>
        </div>
        <div className="case-study__facts">
          {fdaBenchmarkScoring.map((criterion) => (
            <div key={criterion.label}>
              <p>{criterion.label}</p>
              <strong>{criterion.value}</strong>
            </div>
          ))}
        </div>
        <p className="case-study__technical-note">
          A run passes only at an aggregate score of at least 0.85 with no
          critical errors. Wrong dose, unit, route, population, cross-label
          citation, unsupported answer, invalid JSON, or question-ID mismatch
          can force a failure even when partial reward remains high.
        </p>
      </section>

      <section className="case-study__section">
        <div className="case-study__section-heading">
          <p className="section-label">04 / Results</p>
          <div>
            <h2>The hard set separated behavior</h2>
            <p>
              Refusal behavior was strongest. Warning retrieval and long-label
              retrieval were hardest, while dosage and mixed-batch outputs often
              looked close but missed strict qualifiers or structured fields.
            </p>
          </div>
        </div>
        <ResultsTableHint id="benchmark-results-hint" />
        <div className="results-table" role="region" aria-label="Benchmark results" aria-describedby="benchmark-results-hint" tabIndex={0}>
          <table>
            <caption>
              <span>Aggregate recorded hard-set results across 23 scored trials.</span>
            </caption>
            <thead>
              <tr>
                <th scope="col">Task family</th>
                <th scope="col">Trials</th>
                <th scope="col">Mean reward</th>
                <th scope="col">Pass@1</th>
              </tr>
            </thead>
            <tbody>
              {fdaBenchmarkResults.map((result) => (
                <tr
                  key={result.task}
                  className={
                    result.highlight ? "results-table__highlight" : undefined
                  }
                >
                  <th scope="row">{result.task}</th>
                  <td>{result.trials}</td>
                  <td>{result.meanReward}</td>
                  <td>{result.passAtOne}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="case-study__section">
        <div className="case-study__section-heading">
          <p className="section-label">05 / Evidence</p>
          <div>
            <h2>Near-misses became visible</h2>
            <p>
              Fractional scoring exposed a gap that strict pass rates alone
              hide: outputs were frequently structurally valid and broadly
              relevant but still lost credit for content precision and
              clinically meaningful qualifiers.
            </p>
          </div>
        </div>
        <div className="case-study__gallery">
          <figure>
            <Image
              src={assetPath(fdaBenchmarkAssets.difficultyProfile)}
              alt="Mean fractional reward across three Gemini runs for each FDA benchmark task family"
              width={1780}
              height={1037}
              sizes="(max-width: 760px) 100vw, 1200px"
            />
            <figcaption>
              Three-run comparison: near-miss refusal scored highest; cross-label
              comparison scored lowest.
            </figcaption>
          </figure>
          <figure>
            <Image
              src={assetPath(fdaBenchmarkAssets.failureCriteria)}
              alt="Counts of content, qualifier, citation, critical error, and refusal deductions"
              width={1620}
              height={937}
              sizes="(max-width: 760px) 100vw, 1200px"
            />
            <figcaption>
              Across analyzed attempts, answer content and clinical qualifiers
              dominated the deduction counts.
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="case-study__section">
        <div className="case-study__section-heading">
          <p className="section-label">06 / Judgment</p>
          <div>
            <h2>Limits and next experiments</h2>
            <p>
              The benchmark is designed as an auditable research scaffold. Its
              claims stay bounded to the recorded corpus, verifier, and runs.
            </p>
          </div>
        </div>
        <div className="case-study__lists">
          <div>
            <h3>Current limitations</h3>
            <ul>
              {fdaBenchmarkLimitations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Next experiments</h3>
            <ul>
              {fdaBenchmarkNextSteps.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="case-study__paper">
        <p className="section-label">07 / Repository</p>
        <div>
          <h2>Inspect the benchmark</h2>
          <p>
            The repository includes the Harbor task environments, builders,
            hidden-verifier logic, tests, job artifacts, aggregate tables, and
            trajectory failure reports used for this case study.
          </p>
        </div>
        <div className="case-study__paper-actions">
          <Link
            href={fdaBenchmarkLinks.repository}
            target="_blank"
            rel="noreferrer"
            className="button"
          >
            View repository
            <ArrowUpRight aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
