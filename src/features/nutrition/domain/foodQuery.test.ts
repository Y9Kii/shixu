import { describe, expect, it } from "vitest";
import { parseFoodQuery } from "./foodQuery";

it("does not interpret the official plant name 牛蒡 as beef", () => {
  expect(parseFoodQuery("牛蒡").attributes.species).toBeUndefined();
  expect(parseFoodQuery("牛蒡牛肉").attributes.species).toBe("beef");
});

it.each(["章魚", "鮑魚"])("does not label the official non-fish seafood name %s as fish", name => {
  expect(parseFoodQuery(name).attributes.species).toBeUndefined();
});

it.each(["山羊前腿肉片", "豬後腿肉(2025年取樣)", "棒棒腿(肉雞)", "去皮去骨雞腿(肉雞)"])("keeps %s as the documented leg instead of assuming thigh", name => {
  expect(parseFoodQuery(name).attributes.cut).toBe("leg");
});

it.each(["雞蛋(白殼)", "雞蛋（白殼）", "雞蛋白(白殼)", "雞蛋黃(白殼)", "土雞蛋(2022年取樣)"])("keeps official qualified egg name %s in the egg category", name => {
  const query = parseFoodQuery(name);
  expect(query.attributes.category).toBe("egg");
  expect(query.attributes.species).toBeUndefined();
  expect(query.explicitFacets).toContain("category");
});

describe("food query attributes", () => {
  it.each(["牛奶", "牛乳", "牛油果(梨)", "羊角豆", "雞豆", "墨魚", "八爪魚"])("keeps the whole identity %s instead of treating its animal character as meat", name => {
    expect(parseFoodQuery(name).attributes.species).toBeUndefined();
  });

  it.each(["生草莓", "生低脂鮮乳", "去皮生草莓"])("recognizes raw modifier in %s", name => {
    const query = parseFoodQuery(name);
    expect(query.attributes.state).toBe("raw");
    expect(query.explicitFacets).toContain("state");
  });

  it("does not use 成熟 in an official crab alias as a cooking state", () => {
    expect(parseFoodQuery("青蟳(蟹)(交配後卵巢成熟雌蟹)").explicitFacets).not.toContain("state");
  });

  it.each(["花生", "生菜", "生姜", "生薑", "生抽", "生瓜"])("protects the identity word %s from a raw modifier", name => {
    expect(parseFoodQuery(name).explicitFacets).not.toContain("state");
  });

  it.each([["牛肉", "beef"], ["鱼肉", "fish"], ["牛奶牛肉", "beef"], ["墨魚鱼肉", "fish"]])("retains the explicit animal ingredient in %s", (name, species) => {
    expect(parseFoodQuery(name).attributes.species).toBe(species);
    expect(parseFoodQuery(name).explicitFacets).toContain("species");
  });

  it("does not hide an external meat species behind a recognized egg identity", () => {
    const query = parseFoodQuery("鸡蛋牛肉");
    expect(query.attributes.species).toBe("beef");
    expect(query.explicitFacets).toContain("species");
  });

  it.each(["鸡蛋", "水煮鸡蛋"])("recognizes %s as egg category rather than chicken meat species", name => {
    const query = parseFoodQuery(name);
    expect(query.attributes.category).toBe("egg");
    expect(query.explicitFacets).toContain("category");
    expect(query.attributes.species).toBeUndefined();
    expect(query.explicitFacets).not.toContain("species");
  });

  it("marks raw sweet potato state explicit", () => {
    const query = parseFoodQuery("生红薯");
    expect(query.attributes.state).toBe("raw");
    expect(query.explicitFacets).toContain("state");
  });

  it.each([
    ["猪里脊", { species: "pork", cut: "tenderloin", state: "raw", edibleBasis: "edible" }],
    ["熟鸡胸肉", { species: "chicken", cut: "breast", state: "cooked" }],
    ["带骨翅中", { species: "chicken", cut: "midWing", edibleBasis: "boneIn" }],
    ["去皮鸡腿肉", { species: "chicken", cut: "leg", skin: "skinless", edibleBasis: "edible" }],
  ])("parses %s without mixing facets", (raw, expected) => {
    expect(parseFoodQuery(raw).attributes).toMatchObject(expected);
  });

  it("normalizes width and whitespace while keeping explicit facets separate", () => {
    const query = parseFoodQuery("  熟　鸡胸肉， ");
    expect(query.normalizedName).toBe("熟鸡胸肉");
    expect(query.attributes.state).toBe("cooked");
    expect(query.explicitFacets).toEqual(["species", "cut", "state"]);
  });

  it("defaults an unspecified meat state without marking it explicit", () => {
    const query = parseFoodQuery("猪里脊");
    expect(query.attributes.state).toBe("raw");
    expect(query.explicitFacets).not.toContain("state");
  });

  it("does not infer ingredient attributes from a dish name", () => {
    expect(parseFoodQuery("红烧肉").attributes.species).toBeUndefined();
  });

  it("keeps skin and bone basis as independent facets", () => {
    const query = parseFoodQuery("去皮带骨鸡腿");
    expect(query.attributes).toMatchObject({ skin: "skinless", edibleBasis: "boneIn" });
    expect(query.explicitFacets).toContain("edibleBasis");
  });

  it("recognizes an explicit uncooked state before cooked substrings", () => {
    const query = parseFoodQuery("未熟鸡胸肉");
    expect(query.attributes.state).toBe("raw");
    expect(query.explicitFacets).toContain("state");
  });

  it("recognizes raw state after another independent attribute", () => {
    const query = parseFoodQuery("去皮生鸡胸肉");
    expect(query.attributes).toMatchObject({ skin: "skinless", state: "raw" });
    expect(query.explicitFacets).toContain("state");
  });

  it.each(["花生", "生菜"])("does not treat %s as an explicit raw state", (name) => {
    const query = parseFoodQuery(name);
    expect(query.explicitFacets).not.toContain("state");
    expect(query.attributes.state).toBeUndefined();
  });
});
