import { localFoodCatalogSnapshot } from "../data/localFoodCatalog.generated";
import { matchLocalFood, type FoodMatchResult } from "../domain/foodMatcher";
import type { FoodFacet, NumericRange } from "../domain/localFoodKnowledge";
import { rangeForCandidates, type NutritionRange, type RangeQuantity } from "../domain/nutritionRange";
import type { CoreKey } from "../domain/types";

export interface LocalFoodEvaluationCase {
  id: string;
  partition: "development" | "calibration" | "heldout";
  query: string;
  acceptableIds: readonly string[];
  shouldAutoMatch: boolean;
}

export interface MatchOutcome {
  rank: number | null;
  auto: boolean;
  autoCorrect: boolean;
  shouldAuto: boolean;
  /** Unknown/rejected inputs have no relevant entity and do not define recall. */
  retrievalEligible?: boolean;
}

export interface EntityBenchmarkResult {
  sampleSize: number;
  autoPrecision: number | null;
  wrongAutoMatchRate: number | null;
  recallAt3: number | null;
  mrr: number | null;
  abstentionCorrectness: number | null;
  autoPrecision95: NumericRange | null;
}

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

export function wilsonInterval(successes: number, total: number, z = 1.96): NumericRange | null {
  if (total === 0) return null;
  const p = successes / total;
  const denominator = 1 + z * z / total;
  const center = (p + z * z / (2 * total)) / denominator;
  const margin = z * Math.sqrt((p * (1 - p) + z * z / (4 * total)) / total) / denominator;
  return { min: Math.max(0, center - margin), max: Math.min(1, center + margin) };
}

export function evaluateOutcomes(outcomes: readonly MatchOutcome[]): EntityBenchmarkResult {
  const automatic = outcomes.filter(outcome => outcome.auto);
  const correct = automatic.filter(outcome => outcome.autoCorrect && outcome.shouldAuto).length;
  const abstentions = outcomes.filter(outcome => !outcome.auto);
  const retrieval = outcomes.filter(outcome => outcome.retrievalEligible !== false);
  return {
    sampleSize: outcomes.length,
    autoPrecision: ratio(correct, automatic.length),
    wrongAutoMatchRate: ratio(automatic.length - correct, outcomes.length),
    recallAt3: ratio(retrieval.filter(outcome => outcome.rank !== null && outcome.rank <= 3).length, retrieval.length),
    mrr: ratio(retrieval.reduce((sum, outcome) => sum + (outcome.rank === null ? 0 : 1 / outcome.rank), 0), retrieval.length),
    abstentionCorrectness: ratio(abstentions.filter(outcome => !outcome.shouldAuto).length, abstentions.length),
    autoPrecision95: wilsonInterval(correct, automatic.length),
  };
}

export interface NutritionRangeEvaluationCase {
  id: string;
  query: string;
  selections?: Partial<Record<FoodFacet, string>>;
  quantity: RangeQuantity;
  truthId: string;
  answers: readonly { facet: FoodFacet; value: string }[];
}

export interface BenchmarkFailure {
  id: string;
  query: string;
  reason: string;
  predictedIds?: readonly string[];
}

export interface RangeBenchmarkResult {
  rangeSampleSize: number;
  resolvedWithinTwoClarifications: number | null;
  nutritionRangeCoverage: number | null;
  medianEnergyRelativeWidth: number | null;
  medianClarificationShrink: number | null;
  measuredWidthCount: number;
  measuredShrinkCount: number;
  failures: BenchmarkFailure[];
}

export interface LocalFoodBenchmarkResult extends EntityBenchmarkResult, RangeBenchmarkResult {
  autoDecisions: number;
  retrievalSampleSize: number;
}

const coreKeys: readonly CoreKey[] = ["energy", "protein", "fat", "carbs", "fiber"];

function median(values: number[]): number | null {
  if (!values.length) return null;
  const ordered = values.toSorted((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

function relativeEnergyWidth(range: NutritionRange): number | null {
  const { min, max } = range.energy;
  return ratio(max - min, (max + min) / 2);
}

function candidateRange(result: FoodMatchResult, quantity: RangeQuantity): NutritionRange {
  // Match the normal consumer's three displayed candidates. Never widen retrieval for coverage.
  return rangeForCandidates(result.candidates
    .filter(candidate => result.automaticId === null || candidate.entry.id === result.automaticId)
    .map(candidate => candidate.entry), quantity);
}

function optionalWidth(result: FoodMatchResult, quantity: RangeQuantity): number | null {
  try {
    const { min, max } = candidateRange(result, quantity).energy;
    return max - min;
  } catch {
    // An empty/incompatible intermediate retrieval can still be clarified.
    return null;
  }
}

export function evaluateNutritionRanges(cases: readonly NutritionRangeEvaluationCase[]): RangeBenchmarkResult {
  let resolved = 0;
  let coveredNutrients = 0;
  const widths: number[] = [];
  const shrinks: number[] = [];
  const failures: BenchmarkFailure[] = [];
  for (const testCase of cases) {
    const truth = localFoodCatalogSnapshot.entries.find(entry => entry.id === testCase.truthId);
    if (!truth) throw new Error(`真值不在同版本目录：${testCase.id}`);
    try {
      const truthRange = rangeForCandidates([truth], testCase.quantity);
      const selections = { ...testCase.selections };
      let result = matchLocalFood(testCase.query, { selections });
      const initialWidth = optionalWidth(result, testCase.quantity);
      for (const [index, answer] of testCase.answers.entries()) {
        // The domain owns termination; truncating here would hide a repeated third question.
        if (!result.clarification) break;
        if (index >= 2) throw new Error("领域澄清超过两次");
        if (result.clarification?.facet !== answer.facet ||
            !result.clarification.options.some(option => option.value === answer.value)) {
          throw new Error("答案不属于当前同层级澄清选项");
        }
        selections[answer.facet] = answer.value;
        result = matchLocalFood(testCase.query, { selections });
        if (index === 1 && result.clarification) throw new Error("领域澄清超过两次");
        const nextWidth = optionalWidth(result, testCase.quantity);
        if (index === 0 && initialWidth !== null && initialWidth > 0 && nextWidth !== null) {
          shrinks.push((initialWidth - nextWidth) / initialWidth);
        }
      }
      const current = candidateRange(result, testCase.quantity);
      resolved++;
      const width = relativeEnergyWidth(current);
      if (width !== null) widths.push(width);
      const covered = coreKeys.filter(key => current[key].min <= truthRange[key].min + 1e-9 &&
        current[key].max + 1e-9 >= truthRange[key].max).length;
      coveredNutrients += covered;
      if (covered !== coreKeys.length) failures.push({ id: testCase.id, query: testCase.query,
        reason: `真值未被全部营养区间覆盖（${covered}/5）`, predictedIds: current.energy.sourceIds });
    } catch (error) {
      failures.push({ id: testCase.id, query: testCase.query, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  return { rangeSampleSize: cases.length,
    resolvedWithinTwoClarifications: ratio(resolved, cases.length),
    nutritionRangeCoverage: ratio(coveredNutrients, cases.length * coreKeys.length),
    medianEnergyRelativeWidth: median(widths), medianClarificationShrink: median(shrinks),
    measuredWidthCount: widths.length, measuredShrinkCount: shrinks.length, failures };
}

export function evaluateLocalFoodMatcher(cases: readonly LocalFoodEvaluationCase[],
  rangeCases: readonly NutritionRangeEvaluationCase[] = []): LocalFoodBenchmarkResult {
  const failures: BenchmarkFailure[] = [];
  const outcomes = cases.map(testCase => {
    // Full ranking is needed for MRR; Recall@3 still only credits ranks 1–3.
    const result: FoodMatchResult = matchLocalFood(testCase.query, { limit: localFoodCatalogSnapshot.entries.length });
    const rankIndex = result.candidates.findIndex(candidate => testCase.acceptableIds.includes(candidate.entry.id));
    const autoCorrect = result.automaticId !== null && testCase.acceptableIds.includes(result.automaticId);
    if (result.automaticId !== null && (!autoCorrect || !testCase.shouldAutoMatch)) {
      failures.push({ id: testCase.id, query: testCase.query, reason: "错误或不安全的自动匹配", predictedIds: [result.automaticId] });
    } else if (testCase.acceptableIds.length && (rankIndex < 0 || rankIndex >= 3)) {
      failures.push({ id: testCase.id, query: testCase.query, reason: "Recall@3未命中",
        predictedIds: result.candidates.map(candidate => candidate.entry.id) });
    }
    return { rank: rankIndex < 0 ? null : rankIndex + 1, auto: result.automaticId !== null,
      autoCorrect, shouldAuto: testCase.shouldAutoMatch, retrievalEligible: testCase.acceptableIds.length > 0 };
  });
  const ranges = evaluateNutritionRanges(rangeCases);
  return { ...evaluateOutcomes(outcomes), ...ranges,
    autoDecisions: outcomes.filter(outcome => outcome.auto).length,
    retrievalSampleSize: outcomes.filter(outcome => outcome.retrievalEligible).length,
    failures: [...failures, ...ranges.failures] };
}
