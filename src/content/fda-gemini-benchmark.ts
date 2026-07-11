export type FdaBenchmarkMetric = {
  shortValue: string;
  label: string;
};

export type FdaBenchmarkStage = {
  label: string;
  title: string;
  description: string;
};

export type FdaBenchmarkResult = {
  task: string;
  trials: string;
  meanReward: string;
  passAtOne: string;
  highlight?: boolean;
};

export const fdaBenchmarkMetrics: FdaBenchmarkMetric[] = [
  { shortValue: "704", label: "FDA labels profiled" },
  { shortValue: "17,207", label: "source QA rows" },
  { shortValue: "12", label: "Harbor task suites" },
  { shortValue: "23", label: "scored hard-set trials" },
  { shortValue: "0.700", label: "mean fractional reward" },
];

export const fdaBenchmarkStages: FdaBenchmarkStage[] = [
  {
    label: "01",
    title: "Profile the corpus",
    description:
      "Inspect 704 FDA labels and 17,207 QA rows to map label length, task type, citations, and refusal coverage.",
  },
  {
    label: "02",
    title: "Construct hard tasks",
    description:
      "Generate seven challenge families spanning long retrieval, warnings, dosage, refusal, synthesis, comparison, and mixed batches.",
  },
  {
    label: "03",
    title: "Separate hidden gold",
    description:
      "Expose questions and label passages while keeping expected facts, qualifiers, and citation checks inside hidden verifiers.",
  },
  {
    label: "04",
    title: "Execute with Harbor",
    description:
      "Package each suite as an isolated Harbor environment and preserve job configuration, trajectories, timing, cost, and rewards.",
  },
  {
    label: "05",
    title: "Score partial correctness",
    description:
      "Combine strict pass/fail with a deterministic fractional rubric for structure, content, qualifiers, citations, and refusals.",
  },
  {
    label: "06",
    title: "Analyze failure modes",
    description:
      "Trace deductions back to answer content, clinical qualifiers, citation support, critical errors, and refusal decisions.",
  },
];

export const fdaBenchmarkResults: FdaBenchmarkResult[] = [
  {
    task: "Warning citations",
    trials: "4",
    meanReward: "0.556",
    passAtOne: "0.0%",
  },
  {
    task: "Long-label retrieval",
    trials: "4",
    meanReward: "0.565",
    passAtOne: "0.0%",
  },
  {
    task: "Cross-label comparison",
    trials: "3",
    meanReward: "0.624",
    passAtOne: "0.0%",
  },
  {
    task: "Multisection synthesis",
    trials: "3",
    meanReward: "0.751",
    passAtOne: "0.0%",
  },
  {
    task: "Numeric dosage",
    trials: "3",
    meanReward: "0.801",
    passAtOne: "0.0%",
  },
  {
    task: "Mixed batch",
    trials: "3",
    meanReward: "0.802",
    passAtOne: "0.0%",
  },
  {
    task: "Near-miss refusal",
    trials: "3",
    meanReward: "0.897",
    passAtOne: "100%",
    highlight: true,
  },
];

export const fdaBenchmarkScoring = [
  { label: "Answer content", value: "35%" },
  { label: "Clinical qualifiers", value: "20%" },
  { label: "Citation support", value: "25%" },
  { label: "Refusal correctness", value: "10%" },
  { label: "Schema and coverage", value: "10%" },
];

export const fdaBenchmarkLimitations = [
  "The recorded hard-set aggregate contains 23 scored trials; it is a diagnostic study, not a broad model leaderboard.",
  "Plots comparing three Gemini runs use a narrower subset than the 23-trial aggregate and are labeled accordingly.",
  "Deterministic lexical and structured checks provide reproducibility but cannot capture every clinically equivalent phrasing.",
  "The benchmark evaluates answers against supplied labels; it does not validate medical safety or real-world clinical use.",
];

export const fdaBenchmarkNextSteps = [
  "Run the same frozen suites across additional model and agent configurations.",
  "Add field-first validation for dosage and cross-label comparison before prose generation.",
  "Expand adversarial refusal cases and multi-document contamination checks.",
  "Report confidence intervals and repeated-run variance as the evaluation set grows.",
];

export const fdaBenchmarkAssets = {
  difficultyProfile:
    "/projects/fda-gemini-benchmark/difficulty-profile.png",
  failureCriteria:
    "/projects/fda-gemini-benchmark/failure-criteria.png",
};

export const fdaBenchmarkLinks = {
  repository: "https://github.com/Dhruva05/FDA-Gemini-Benchmark",
};
