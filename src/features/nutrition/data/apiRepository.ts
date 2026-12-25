import type { NutritionResult, Selection } from "../domain/privateNutrition";
import {setPersonalNutrition, usingPersonalNutrition} from "../domain/nutritionMode";
import {createLocalNames} from "../domain/mainlandPilot";
import type {FoodItem} from "../domain/food";
import { createId } from "../../../shared/createId";
import type { MealRepository } from "./MealRepository";
import type { PersonalFoodRepository, PersonalFoodTemplate } from "./PersonalFoodRepository";
import { createLocalBackup, type BackupPreview, type BackupDomain, type LocalBackup } from "./localBackup";
import type { MealRecord, Settings } from "../domain/types";

import { copyMealForDate } from "../domain/mealReuse";
import type { FrequentFood } from "../domain/frequentFoods";
import { summarizeWindow, windowDates } from "../domain/mealWindow";

type Export = { text: string; versions: Record<BackupDomain, number> };
type FileData = { meals: string | null; personalFoods: string | null };
type Snapshot = { privateNutrition?:boolean; records: MealRecord[]; settings: Settings; settingsVersion: number };

async function api<T>(path: string, command?: object): Promise<T> {
  const offline = "记录服务未连接或响应中断，请保留输入，重试前核对保存状态。";
  let response: Response;
  try {
    response = await fetch("/api/" + path, {
      method: command ? "POST" : "GET",
      ...(command ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) } : {}),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(30000),
    });
  } catch { throw new Error(offline); }
  if (!response.headers.get("content-type")?.includes("application/json")) throw new Error(offline);
  const data = await response.json().catch(() => { throw new Error(offline); });
  if (!response.ok) throw new Error(typeof data?.error?.message === "string" ? data.error.message : offline);
  return data;
}

async function write<T>(command: object): Promise<T> {
  return (await api<{result: T}>("write", command)).result;
}

// Previews never upload the selected file. Reuse v1 validation and conflict
// checks against an isolated copy of the active database export.
function previewStore(text: string) {
  const current: FileData = JSON.parse(text);
  return createLocalBackup({
    getItem: key => key === "shixu.development.v1" ? current.meals : current.personalFoods,
    setItem: () => { throw new Error("预览只读"); },
  });
}

export function lookupNutrition(term:string,selection?:Selection) {
  return api<NutritionResult>("nutrition",{term,selection});
}

export function personalTerm(name:string,storage:Storage){
  const match=createLocalNames(storage).lookup(name);
  return match.candidates.find(c=>c.id===match.preferred && c.personal.length)?.name??name;
}

// Keep cuts, skin and bone qualifiers intact. Only discard redundant raw markers.
export function ingredientTerm(name:string){
  return name.replace(/\s*[（(]\s*(?:生|生重|生原料)\s*[）)]\s*$/u,"").trim()||name;
}

// Personal aliases are resolved locally. Never send the user's list to the service.
export async function resolvePersonalItems(items:FoodItem[],storage:Storage,previous?:FoodItem[],
  dish?:{states:("raw"|"cooked"|"conflict")[];signal:AbortSignal}){
  if(!usingPersonalNutrition())return;
  const names=createLocalNames(storage);
  for(const [index,item] of items.entries()){
    if(dish?.signal.aborted)return;
    const prior=previous?.[index];
    if(item.recipe){await resolvePersonalItems(item.recipe.ingredients,storage,prior?.recipe?.ingredients);continue}
    if(previous && !prior?.reference && !prior?.localFoodMatch && !prior?.label?.personal)continue;
    // A previous batch, bone weight or a different preparation is not evidence for a new meal.
    const snapshot=prior?.label?.personal;
    const selection=snapshot?.request.selection;
    if(prior?.reference?.weight || selection?.batch || selection?.edibleGrams!==undefined ||
        selection?.leftovers || selection?.basis==="gross")continue;
    const {amount,unit}=item.quantity;
    if(item.kind!=="food" || item.label || item.reference || item.attribution!=="food" ||
        Object.keys(item.manual).length || !amount || (unit!=="g"&&unit!=="ml"&&unit!=="serving"))continue;
    const name=dish?ingredientTerm(item.name):item.name;
    const match=names.lookup(name);
    const own=match.candidates.find(c=>c.id===match.preferred && c.personal.length);
    const term=own?.name??name;
    const result=await lookupNutrition(term);
    if(result.mode==="builtin")throw Error("营养库已切换，请刷新后核对。");
    if(result.mode==="synthetic" || result.ambiguous || result.candidates.length!==1)continue;
    const c=result.candidates[0];
    if(dish && (dish.signal.aborted || c.state!==dish.states[index] ||
        (name!==item.name && c.state!=="raw") ||
        c.unit!==(unit==="g"?"per100g":unit==="ml"?"per100ml":"perServing")))continue;
    if(!c.ref||!c.state||!c.skin||!c.method||c.basis!=="edible"||c.skin!=="notApplicable"||
        (own && c.food!==own.id) || (snapshot && (snapshot.food!==c.food || selection?.state!==c.state ||
          selection.method!==c.method || selection.skin!==c.skin)))continue;
    const {preview}=await lookupNutrition(term,{ref:c.ref,state:c.state,skin:c.skin,method:c.method,quantity:{amount,unit}});
    if(preview?.status==="ready"){
      item.name=preview.name;
      item.label=preview.label;
    }
  }
}

export function createApiRepositories(today: () => string) {
  let settingsVersion = -1;
  let loadId = 0;
  const loadRange = (start:string,end:string) => api<Snapshot>("meals?"+new URLSearchParams({start,end}));
  const repository: MealRepository & {
    frequent(end:string):Promise<FrequentFood[]>;
    draftFor(candidate:FrequentFood,date:string):Promise<MealRecord["input"]>;
    loadRange: typeof loadRange;
    loadDay(day:string): Promise<Snapshot>;
    summary(end:string,days:7|30): Promise<ReturnType<typeof summarizeWindow>>;
  } = {
    async load() {
      const current = ++loadId;
      const snapshot = await api<Snapshot>("meals");
      if (current === loadId) {
        settingsVersion = snapshot.settingsVersion;
        setPersonalNutrition(snapshot.privateNutrition === true);
      }
      return snapshot;
    },
    loadRange,
    frequent: frequentOn=>api<FrequentFood[]>("meals?"+new URLSearchParams({frequentOn})),
    async draftFor({example},date) {
      const {records}=await repository.loadDay(example.date);
      const meal=records.find(r=>r.id===example.id && r.revision===example.revision);
      if(!meal) throw Error("原餐已变更，请刷新后再试。");
      const draft=copyMealForDate(meal.input,date);
      if(usingPersonalNutrition())await resolvePersonalItems(draft.items??[],window.localStorage,meal.input.items);
      return draft;
    },
    loadDay: day=>api<Snapshot>("meals?"+new URLSearchParams({day})),
    async summary(end,days) {
      const {records,settings}=await loadRange(windowDates(end,days)[0],end);
      return summarizeWindow(records,settings,end,days);
    },
    create: (input, requestId) => write<MealRecord>({ domain: "meals", action: "create", input, requestId }),
    update: (id, input, revision) => write<MealRecord>({ domain: "meals", action: "update", input, id, revision }),
    remove: (id, revision) => write<void>({ domain: "meals", action: "remove", id, revision }),
    setTarget: (target, options) => write<void>({ domain: "meals", action: "settings", mode: "target",
      version: settingsVersion, target, personal: options?.personal ?? null, effectiveDate: options?.effectiveDate ?? today() }),
    savePersonalSettings: (personal, effectiveDate) => write<void>({ domain: "meals", action: "settings", mode: "personal",
      version: settingsVersion, target: null, personal, effectiveDate }),
  };
  const pending = new Map<string, string>();
  const personalRepository: PersonalFoodRepository = {
    list: () => api<PersonalFoodTemplate[]>("personal-foods"),
    async create(name, input) {
      const identity = JSON.stringify([name, input]);
      const requestId = pending.get(identity) ?? createId();
      pending.set(identity, requestId);
      const item = await write<PersonalFoodTemplate>({ domain: "personalFoods", action: "create", name, input, requestId });
      pending.delete(identity);
      return item;
    },
    remove: (id, revision) => write<void>({ domain: "personalFoods", action: "remove", id, revision }),
  };

  const plans = new WeakMap<BackupPreview, { file: FileData; versions: Export["versions"]; allowed: Set<BackupDomain> }>();
  const backup: LocalBackup = {
    async exportFile() {
      const { text } = await api<Export>("backup");
      await previewStore(text).preview(text);
      return text;
    },
    async preview(text) {
      const current = await api<Export>("backup");
      const preview = await previewStore(current.text).preview(text);
      const allowed = new Set((["meals", "personalFoods"] as const).filter(k => preview[k].canRestore && !preview[k].error));
      plans.set(preview, { file: JSON.parse(text), versions: current.versions, allowed });
      return preview;
    },
    async restore(preview, domain) {
      const plan = plans.get(preview);
      if (!plan?.allowed.has(domain)) throw new Error("请重新预览并核对备份。");
      await write<void>({ domain, action: "restore", version: plan.versions[domain], data: JSON.parse(plan.file[domain]!) });
      plan.allowed.delete(domain);
    },
  };
  return { repository, personalRepository, backup, lookupNutrition };
}
