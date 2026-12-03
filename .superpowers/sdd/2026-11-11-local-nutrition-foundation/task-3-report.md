# Task 3 Report: food query attributes

## Result

Implemented `parseFoodQuery` for extracting independent food attributes. The parser reuses `FoodAttributes` and `FoodFacet` from `localFoodKnowledge.ts`, normalizes with Unicode NFKC, removes whitespace/punctuation/symbols, records only query-supported facets as explicit, and defaults recognized meat species to raw state and edible basis without marking those defaults explicit. It deliberately does not bind dish labels such as `红烧肉` to an ingredient.

## TDD evidence

- RED: `npm.cmd test -- src/features/nutrition/domain/foodQuery.test.ts` failed as expected because `./foodQuery` did not exist (failed import resolution).
- Initial GREEN attempt found `带骨翅中` lacked species; parser was adjusted to infer chicken from chicken-specific cuts.
- GREEN: `npm.cmd test -- src/features/nutrition/domain/foodQuery.test.ts` — 1 file passed, 7 tests passed.
- Typecheck: `npm.cmd run typecheck` — `tsc -b` passed.
- Full regression: `npm.cmd test` — 40 files passed, 1 failed; 545 tests passed, 2 failed. Failures were in existing `src/features/nutrition/foodFlow.test.tsx`: one 5-second timeout and one expected `神秘家常菜` but got `120神秘家常菜`. Neither test references the new parser; not changed as part of this task.
- Failure follow-up: `npm.cmd test -- src/features/nutrition/foodFlow.test.tsx` — 1 file passed, all 20 tests passed. Both full-suite failures did not reproduce in the isolated rerun, so this points to suite-level flakiness or isolation/timing sensitivity; it does not establish a cause.

## Files

- `src/features/nutrition/domain/foodQuery.ts`
- `src/features/nutrition/domain/foodQuery.test.ts`

## Self-review and concerns

- Attribute extraction is intentionally narrow and token based; unrecognized food names remain unbound.
- Chicken-specific cuts imply chicken, while generic `肉` does not imply species.
- Some uncommon synonyms/cuts may need to be added when the catalog vocabulary is established.
- Full-suite run had two failures described above, but both were absent when the same test file was run alone; their cause remains undetermined.

## Commit

Final HEAD: `<private-stage-commit>` (`feat: 提取本地食材查询属性`). The commit was amended after the initial `0296621` commit to include this report and its corrected commit reference; no further commit was made for the follow-up rerun update.

## Task 3 fix round 1

### RED/GREEN evidence

- RED command: `npm.cmd test -- src/features/nutrition/domain/foodQuery.test.ts` — failed as expected: 11 tests total, 4 failed. Findings reproduced: `去皮带骨鸡腿` returned `edibleBasis: edible`; `未熟鸡胸肉` returned `cooked`; both `花生` and `生菜` incorrectly included the explicit `state` facet.
- GREEN command: `npm.cmd test -- src/features/nutrition/domain/foodQuery.test.ts` — 1 file passed, 11 tests passed.
- Typecheck command: `npm.cmd run typecheck` — `tsc -b` passed.

### Files changed

- `src/features/nutrition/domain/foodQuery.test.ts`: added a cross-facet skin/bone combination case, a `未熟` state case, and false-positive raw-state cases for `花生` and `生菜`.
- `src/features/nutrition/domain/foodQuery.ts`: removed skin-to-edible-basis override; checks explicit uncooked phrases before cooked substrings; limits raw detection to explicit terms/context (`未熟`, `生的`, `生肉`, or `生` prefixed to a meat species).

### Commit

`<private-stage-commit>` (`fix: 保持食材查询属性维度独立`; amended to include the final report reference)

## Task 3 fix round 2

### RED/GREEN evidence

- RED command: `npm.cmd test -- src/features/nutrition/domain/foodQuery.test.ts` — 1 file failed, 1 of 12 tests failed. `去皮生鸡胸肉` had no explicit `state` facet, reproducing the prefix-anchor regression.
- GREEN command: `npm.cmd test -- src/features/nutrition/domain/foodQuery.test.ts` — 1 file passed, 12 tests passed.
- Typecheck command: `npm.cmd run typecheck` — `tsc -b` passed.

### Files changed

- `src/features/nutrition/domain/foodQuery.test.ts`: added a combined skin + raw-state case for `去皮生鸡胸肉`.
- `src/features/nutrition/domain/foodQuery.ts`: raw-state species marker now matches after other independent modifiers while still requiring `生` immediately before a recognized meat species; avoids matching the `生` in `花生` or `生菜`.

### Commit

`d429888` (`fix: 允许修饰词前置的生食状态`)
