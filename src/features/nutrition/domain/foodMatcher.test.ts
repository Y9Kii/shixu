import { describe, expect, it } from "vitest";
import { matchLocalFood, retrieveFoodCandidates } from "./foodMatcher";
import { parseFoodQuery } from "./foodQuery";
import { findFoodCandidates, localFoodCatalogSnapshot } from "./foodCatalog";

describe("deterministic local food matching", () => {
  it("ends clarification after two answers while retaining candidates without adopting", () => {
    const result = matchLocalFood("肉", { selections: { species: "chicken", cut: "wing" } });
    expect(result.clarification).toBeNull();
    expect(result.automaticId).toBeNull();
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.candidates.every(c => c.entry.attributes.species === "chicken" && c.entry.attributes.cut === "wing")).toBe(true);
  });

  it("ignores a third answer without reopening clarification or changing the two-answer range", () => {
    const result = matchLocalFood("肉", { selections: { species: "chicken", cut: "wing", category: "fruit" } });
    expect(result).toEqual(matchLocalFood("肉", { selections: { species: "chicken", cut: "wing" } }));
    expect(result.clarification).toBeNull();
  });

  it("counts unsure as an answer without repeating that facet or filtering candidates", () => {
    const first = matchLocalFood("肉", { selections: { species: "unsure" } });
    expect(first.clarification?.facet).toBe("cut");
    expect(first.candidates).toEqual(matchLocalFood("肉").candidates);
    const second = matchLocalFood("肉", { selections: { species: "unsure", cut: "unsure" } });
    expect(second.clarification).toBeNull();
    expect(second.automaticId).toBeNull();
    expect(second.candidates).toEqual(first.candidates);
    expect(matchLocalFood("苹果", { selections: { category: "unsure" } }).automaticId).toBeNull();
  });

  it("returns no question when no remaining facet can distinguish candidates", () => {
    expect(matchLocalFood("苹果果")).toMatchObject({ automaticId: null, clarification: null });
    expect(matchLocalFood("猪里脊", { selections: { cut: "unsure" } }).clarification).toBeNull();
    expect(matchLocalFood("未收录食物xyz", { selections: { category: "unsure" } }).clarification).toBeNull();
  });
  it("does not automatically identify 羅漢果 as 山竹 through an ambiguous official alias", () => {
    expect(matchLocalFood("羅漢果").automaticId).toBeNull();
    expect(localFoodCatalogSnapshot.entries.find(entry => entry.id === "tfda:D0100101")?.aliases).not.toContain("羅漢果");
  });

  it.each(localFoodCatalogSnapshot.entries)("recalls every admitted name and alias for $id", entry => {
    const missing: string[] = [];
    for (const name of [entry.name, ...entry.aliases]) {
      const candidates = retrieveFoodCandidates(parseFoodQuery(name), localFoodCatalogSnapshot.entries.length);
      if (!candidates.some(candidate => candidate.entry.id === entry.id)) missing.push(`${entry.id}: ${name}`);
    }
    expect(missing).toEqual([]);
  });

  it.each(["生草莓", "生低脂鮮乳", "熟草莓", "熟低脂鮮乳"])("excludes unknown state through the literal query %s", name => {
    const query = parseFoodQuery(name);
    expect(query.explicitFacets).toContain("state");
    expect(query.attributes.state).toBe(name.startsWith("生") ? "raw" : "cooked");
    expect(retrieveFoodCandidates(query, localFoodCatalogSnapshot.entries.length).every(candidate => candidate.entry.attributes.state === query.attributes.state)).toBe(true);
    expect(matchLocalFood(name).automaticId).toBeNull();
  });

  it.each(["牛肉牛奶", "鱼肉墨魚", "去皮牛奶", "带骨牛奶"])("retains explicit external conflicts in %s", name => {
    const query = parseFoodQuery(name);
    const candidates = retrieveFoodCandidates(query, localFoodCatalogSnapshot.entries.length);
    expect(candidates.every(candidate => query.explicitFacets.every(facet => candidate.entry.attributes[facet] === query.attributes[facet]))).toBe(true);
    expect(matchLocalFood(name).automaticId).toBeNull();
  });

  it.each([["牛蒡", "tfda:E0100101"], ["雞蛋(白殼)", "tfda:K0100101"], ["章魚", "tfda:J3500201"], ["鮑魚", "tfda:J3501301"], ["棒棒腿(肉雞)", "tfda:I0404302"]])("retrieves the official identity %s without a misleading animal token", (name, id) => {
    expect(matchLocalFood(name).automaticId).toBe(id);
  });
  it("recalls an official item with unknown state without inventing a state", () => {
    const candidates = retrieveFoodCandidates(parseFoodQuery("低脂鮮乳"));
    expect(candidates.find(candidate => candidate.entry.id === "tfda:L0106101")?.entry.attributes.state).toBe("unknown");
  });

  it.each(["raw", "cooked"] as const)("excludes unknown catalog state from explicit %s queries", state => {
    const query = parseFoodQuery("低脂鮮乳");
    query.attributes.state = state;
    query.explicitFacets = ["state"];
    expect(retrieveFoodCandidates(query).some(candidate => candidate.entry.id === "tfda:L0106101")).toBe(false);
    expect(matchLocalFood("低脂鮮乳", { selections: { state } }).automaticId).toBeNull();
  });

  it("recalls egg aliases and can retain their scope after a category answer", () => {
    expect(matchLocalFood("鸡蛋").candidates.map(c => c.entry.id)).toEqual(["usda:171287", "usda:173424"]);
    expect(matchLocalFood("鸡蛋").automaticId).toBeNull();
    expect(matchLocalFood("水煮鸡蛋")).toMatchObject({ automaticId: "usda:173424", confidence: "high" });
    const scoped = matchLocalFood("鸡蛋", { selections: { category: "egg" } });
    expect(scoped.candidates.map(c => c.entry.id)).toEqual(["usda:171287", "usda:173424"]);
    expect(scoped.clarification?.facet).toBe("state");
  });

  it("filters cooked sweet potatoes from an explicitly raw query", () => {
    expect(matchLocalFood("生红薯")).toMatchObject({ automaticId: null, candidates: [] });
  });

  it.each(["猪里脊（去除可分离脂肪）", "猪里脊（含可分离脂肪）"])("preserves the legacy tenderloin family for %s", name => {
    expect(findFoodCandidates(name).map(e => e.id)).toEqual(["usda:168249", "usda:168312"]);
  });

  it("adopts an exact unique alias and canonical name with distinct ranking scores", () => {
    expect(matchLocalFood("苹果")).toMatchObject({ confidence: "high", automaticId: "usda:171688" });
    expect(retrieveFoodCandidates(parseFoodQuery("苹果"))[0]).toMatchObject({ method: "alias", retrievalScore: 0.98 });
    expect(retrieveFoodCandidates(parseFoodQuery("大豆油"))[0]).toMatchObject({ method: "canonical", retrievalScore: 1 });
  });

  it("clarifies meat species without mixing cuts or fat options", () => {
    const result = matchLocalFood("肉");
    expect(result.automaticId).toBeNull();
    expect(result.clarification?.facet).toBe("species");
    expect(result.clarification?.options.map(option => option.label)).toEqual(["鸡肉", "猪肉", "牛肉", "羊肉", "不确定"]);
    expect(result.clarification?.options[0].entryIds).toEqual(expect.arrayContaining(["srlegacy:05100", "tfda:I0400201"]));
    const selected = matchLocalFood("肉", { selections: { species: "chicken" } });
    expect(selected.candidates.map(c => c.entry.id)).toContain("srlegacy:05100");
    expect(selected.candidates.every(c => c.entry.attributes.species === "chicken" && c.entry.attributes.category === "meat")).toBe(true);
    expect(selected.automaticId).toBeNull();
  });

  it("never promotes ambiguous aliases or fuzzy keywords through a result limit", () => {
    for (const name of ["猪里脊", "辣椒", "红薯", "苹果果", "番茄炒蛋"]) {
      expect(matchLocalFood(name, { limit: 1 }).automaticId).toBeNull();
    }
    expect(matchLocalFood("猪里脊").clarification?.facet).toBe("cut");
    expect(matchLocalFood("辣椒").clarification?.facet).toBe("species");
  });

  it("filters explicit state, species, cut, skin, fat and bone or shell conflicts", () => {
    expect(matchLocalFood("熟鸡胸肉").candidates.every(c => c.entry.attributes.state === "cooked")).toBe(true);
    expect(matchLocalFood("带骨鸡翅").automaticId).toBeNull();
    expect(matchLocalFood("带骨鸡翅").candidates).toEqual([]);
    expect(matchLocalFood("带壳蓝蟹").candidates).toEqual([]);
    expect(matchLocalFood("去皮鸡翅").candidates).toEqual([]);
    expect(matchLocalFood("牛里脊").candidates).toEqual([]);
    expect(matchLocalFood("猪里脊（去除可分离脂肪）").candidates.map(c => c.entry.id)).toEqual(["usda:168249"]);
    expect(matchLocalFood("猪里脊（含可分离脂肪）").candidates.map(c => c.entry.id)).toEqual(["usda:168312"]);
    expect(matchLocalFood("生鸡腿").candidates).toEqual([]);
  });

  it("asks category for unavailable names and scopes follow-up selections without adopting", () => {
    const unknown = matchLocalFood("未收录食物xyz");
    expect(unknown).toMatchObject({ confidence: "low", automaticId: null, candidates: [] });
    expect(unknown.clarification?.facet).toBe("category");
    const selected = matchLocalFood("未收录食物xyz", { selections: { category: "meat", species: "chicken", state: "cooked" } });
    expect(selected.automaticId).toBeNull();
    expect(selected.candidates.map(c => c.entry.id)).toContain("srlegacy:05100");
    expect(selected.candidates.every(c => c.entry.attributes.category === "meat" && c.entry.attributes.species === "chicken")).toBe(true);
    expect(selected.candidates.some(c => c.entry.attributes.state === "raw")).toBe(true);
    expect(matchLocalFood("苹果", { selections: { category: "fruit" } }).automaticId).toBeNull();
  });

  it("keeps deterministic retrieval and safe empty or nonpositive limits", () => {
    expect(retrieveFoodCandidates(parseFoodQuery(""))).toEqual([]);
    expect(retrieveFoodCandidates(parseFoodQuery("辣椒"), 0)).toEqual([]);
    expect(retrieveFoodCandidates(parseFoodQuery("辣椒"), -1)).toEqual([]);
    expect(retrieveFoodCandidates(parseFoodQuery("辣椒"), 10).slice(0, 2).map(c => c.entry.id)).toEqual(["usda:170427", "usda:170497"]);
    const canonical = localFoodCatalogSnapshot.entries.find(e => e.id === "usda:168249")!;
    expect(matchLocalFood(canonical.name).automaticId).toBe(canonical.id);
  });

  it("preserves legacy precise family ambiguity", () => {
    expect(findFoodCandidates("肉")).toEqual([]);
    expect(findFoodCandidates("油")).toEqual([]);
    expect(findFoodCandidates("螃蟹")).toEqual([]);
    expect(findFoodCandidates("辣椒").map(e => e.id)).toEqual(["usda:170427", "usda:170497"]);
    expect(findFoodCandidates("青甜椒").map(e => e.id)).toEqual(["usda:170427"]);
    expect(findFoodCandidates("红薯")).toHaveLength(2);
    expect(findFoodCandidates("鸡蛋").map(e => e.id)).toEqual(["usda:173424", "usda:171287"]);
  });
});
