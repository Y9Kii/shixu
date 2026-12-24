// Pure functions only. The embedded VM has no filesystem, network or Node API.
import { recordingClarification } from "../shared/dishPreparation.ts";
import { reconcileDishRecordingFacts } from "../shared/dishInputFacts.ts";
import { parseAiDishRequest } from "../shared/aiDishContract.ts";
import { localDishClarification, parseProviderDish } from "../server/dishProviderResult.mjs";
import { DishIdentityError } from "../server/dishIdentity.mjs";
import { generalDishMessages } from "../server/dishGeneralPrompt.mjs";
import { DISH_SYSTEM_PROMPT } from "../server/prompt.mjs";

const rules = {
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
