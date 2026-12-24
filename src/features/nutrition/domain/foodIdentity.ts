// USDA SR-Legacy FOOD_DES 05100, refuse = bone and connective tissue (38%).
// This is an optional conversion for this exact reference, never a new nutrient row.
export const refuse = {
  id: "srlegacy:05100", ratio: 0.62, evidence: "FOOD_DES 05100 · bone and connective tissue 38%",
  version: "April 2018",
};

// Mapping only. The catalog owns every nutrient, source name, attribute and code.
export interface FoodIdentity {
  id: string;
  name: string;
  aliases: string[];
  category: string;
  cut: string;
  weighing: "gross" | "edible" | "shellOn";
  refs: string[];
}

function food(id: string, names: string, category: string, refs: string,
              cut = "", weighing: FoodIdentity["weighing"] = "edible"): FoodIdentity {
  const [name, ...aliases] = names.split("|");
  return { id, name, aliases, category, cut, weighing, refs: refs ? refs.split(" ") : [] };
}
export const focusFoods = [
  food("rice", "大米|白米|稻米", "staple", "usda:169756 tfda:A0500103 tfda:A0500205"),
  food("rice-meal", "米饭|白饭|白飯|米飯|蒸米饭", "staple", "tfda:A0550601"),
  food("wing", "鸡翅|雞翅", "meat", "srlegacy:05100", "wing", "gross"),
  food("whole-wing", "鸡整翅|整翅|全翅|完整鸡翅|鸡全翅|三节翅|三節翅|鸡翅全翅", "meat", "tfda:I0406203", "wholeWing", "gross"),
  food("two-wing", "二节翅|二節翅|鸡二节翅|两节翅", "meat", "tfda:I0406102", "twoJointWing", "gross"),
  food("mid-wing", "鸡中翅|鸡翅中|中翅|翅中|雞翅中", "meat", "", "midWing", "gross"),
  food("wing-root", "鸡翅根|翅根|雞翅根", "meat", "", "wingRoot", "gross"),
  food("wing-tip", "鸡翅尖|翅尖|雞翅尖", "meat", "", "wingTip", "gross"),
  food("leg", "鸡腿|雞腿|鸡腿肉", "meat", "tfda:I0404501", "leg", "gross"),
  food("drumstick", "鸡小腿|棒棒腿", "meat", "tfda:I0404302", "drumstick", "gross"),
  food("thigh", "鸡清腿|清腿", "meat", "tfda:I0404202", "thigh", "gross"),
  food("breast", "鸡胸肉|鸡胸|鸡胸脯肉|雞胸肉", "meat", "usda:171474 tfda:I0402402", "breast"),
  food("ribs", "排骨|猪排骨|猪小排|豬小排|肋小排", "meat", "tfda:I0304301", "porkRibs", "gross"),
  food("egg", "鸡蛋|雞蛋|全蛋", "egg", "usda:171287 usda:173424 tfda:K0100101"),
  food("shrimp", "虾|蝦", "seafood", "", "", "shellOn"),
  food("shrimp-meat", "虾仁|蝦仁|虾肉", "seafood", "usda:174210"),
  food("lettuce", "生菜", "vegetable", "tfda:E5300601"),
];
// TFDA A0550601 describes rice cooked with water in an electric rice cooker.
export function preparationOf(id: string, method?: string) {
  return method ?? (id === "tfda:A0550601" ? "boiledSteamed" : "unknown");
}
const names = new Map(focusFoods.flatMap(row => [row.name, ...row.aliases].map(n => [n, row] as const)));
const byId = new Map(focusFoods.flatMap(row => row.refs.map(ref => [ref, row] as const)));
export function foodForReference(id: string) { return byId.get(id); }

// Exact identity after removing *only* explicit weighing and preparation words.
// Never remove 生 inside a food name, or infer a wing section from a substring.
export function identifyFood(text: string) {
  const name = text.normalize("NFKC").replace(/\s/g, "");
  const core = name.replace(/(?:生重|熟重|带骨|帶骨|去骨|无骨|脱骨|净肉|可食部|带皮|含皮|去皮|无皮|毛重|净重|生的|熟的|水煮|清蒸|油炸|煎烤|烤|炸|煮|蒸)/g, "");
  const identity = names.get(core) ?? names.get(core.replace(/^[生熟]/, ""));
  return { identity, raw: /生重|生的/.test(name) || (name.startsWith("生") && !name.startsWith("生菜")),
    cooked: /熟|煮|蒸|烤|煎|炸/.test(name), skinless: /去皮|无皮/.test(name),
    withSkin: /带皮|含皮/.test(name), gross: /带骨|帶骨|毛重/.test(name),
    edible: /去骨|无骨|脱骨|净肉|可食部|净重/.test(name),
    method: /炸/.test(name) ? "deepFried" : /烤|煎/.test(name) ? "roastedPanFried" :
      /蒸|煮/.test(name) ? "boiledSteamed" : undefined };
}
