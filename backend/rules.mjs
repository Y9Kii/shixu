// Pure functions only. The embedded VM has no filesystem, network or Node API.
import { recordingClarification } from "../shared/dishPreparation.ts";
import { reconcileDishRecordingFacts } from "../shared/dishInputFacts.ts";
import { parseAiDishRequest } from "../shared/aiDishContract.ts";
import { localDishClarification, parseProviderDish } from "../server/dishProviderResult.mjs";
import { DishIdentityError } from "../server/dishIdentity.mjs";
import { generalDishMessages } from "../server/dishGeneralPrompt.mjs";
import { DISH_SYSTEM_PROMPT } from "../server/prompt.mjs";

import { decodeMeals, canonical } from "../src/features/nutrition/data/localRepository.ts";
import { decodeLibrary } from "../src/features/nutrition/data/localPersonalFoodRepository.ts";
import { normalizeIntake } from "../src/features/nutrition/domain/normalizeIntake.ts";
import { sumDay } from "../src/features/nutrition/domain/sumDay.ts";
import { validatePersonal, targetsForDate } from "../src/features/nutrition/domain/recommendations.ts";
import { validDate, validateTarget } from "../src/features/nutrition/domain/validation.ts";

globalThis.structuredClone = value => JSON.parse(JSON.stringify(value));
import { identifyFood } from "../src/features/nutrition/domain/foodIdentity.ts";
import { weighFood, estimateUpper } from "../src/features/nutrition/domain/foodWeight.ts";
import { calculateFoodItem } from "../src/features/nutrition/domain/foodCalculation.ts";
import { summarizeWindow } from "../src/features/nutrition/domain/mealWindow.ts";
import { frequentFoods } from "../src/features/nutrition/domain/frequentFoods.ts";
import {pilot, termKey, pilotNames} from "../src/features/nutrition/domain/mainlandPilot.ts";
import {checkSample,privatePreview} from "../src/features/nutrition/domain/privateNutrition.ts";
const rules = {
  nutritionVocabulary: () => pilot,
  nutritionTerms: terms => terms.map(term=>[termKey(term),pilotNames(term)]),
  nutritionCheck: checkSample,
  nutritionPreview: privatePreview,
  frequent: ({records,templates,end}) => frequentFoods(records,templates,end),
  window: ({records,settings,end,days}) => summarizeWindow(records,settings,end,days),
  identifyFood,
  previewWeight: ({item,catalogId,measurement,alternatives}) => {
    const draft = alternatives ? estimateUpper(item,alternatives,measurement) : weighFood(item,catalogId,measurement);
    return draft.status==="ready" ? {...draft,...calculateFoodItem(draft.item)} : draft;
  },
  canonical,
  meal: input => ({consumed: normalizeIntake(input), signature: canonical(input)}),
  day: ({records, date}) => sumDay(records, date),
  meals: snapshot => {
    const {records} = decodeMeals(JSON.stringify(snapshot));
    const dates = new Map();
    for (const record of records) {
      const day = record.input.date;
      if (!dates.has(day)) dates.set(day, []);
      dates.get(day).push(record);
    }
    for (const [day, group] of dates) sumDay(group, day);
    return true;
  },
  personalFoods: snapshot => Boolean(decodeLibrary(JSON.stringify(snapshot))),
  settings: ({previous, personal, target, effectiveDate, mode}) => {
    if (!validDate(effectiveDate)) throw Error();
    const settings = {...previous};
    if (personal) {
      validatePersonal(personal);
      personal.legacyTarget = previous.personal?.legacyTarget ?? (previous.personal ? null : previous.dailyEnergyTarget);
      settings.personal = personal;
    }
    if (mode === "personal") {
      if (!personal) throw Error();
      settings.dailyEnergyTarget = targetsForDate(settings, effectiveDate).energy?.value ?? null;
    } else {
      validateTarget(target);
      if (!personal && settings.personal) {
        const last = settings.personal.versions.filter(v => v.effectiveDate <= effectiveDate)
          .sort((a,b) => a.effectiveDate.localeCompare(b.effectiveDate)).at(-1);
        settings.personal.versions.push({effectiveDate, origin:"manual", reference:last?.reference,
          manualOverrides:{...last?.manualOverrides,energy:target}});
        validatePersonal(settings.personal);
      }
      settings.dailyEnergyTarget = target;
    }
    return settings;
  },
  request: data => parseAiDishRequest(data).text,
  clarify: ({text, configured}) => recordingClarification(text) || (configured && localDishClarification(text)) || null,
  messages: ({text, profile}) => profile === "general-v2" ? generalDishMessages(text)
    : [{role:"system", content:DISH_SYSTEM_PROMPT}, {role:"user", content:text}],
  candidate: ({content, text}) => {
    try { return parseProviderDish(content, text, reconcileDishRecordingFacts); }
    catch (error) {
      if (error instanceof DishIdentityError) return { mismatch: true };
      throw error;
    }
  }
};
globalThis.runRule = (name, data) => JSON.stringify(rules[name](JSON.parse(data)));
