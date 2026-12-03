const paired = [
  {
    id: "tomato-eggs",
    input: "番茄炒鸡蛋",
    requiredGroups: [["番茄", "西红柿"], ["鸡蛋", "蛋"]],
  },
  {
    id: "kung-pao-chicken",
    input: "宫保鸡丁",
    requiredGroups: [["鸡", "鸡肉", "鸡胸"], ["花生", "花生米"]],
  },
  {
    id: "tofu-pudding",
    input: "豆腐脑",
    ingredientsMustBeEmpty: true,
    requiredQuestionGroups: [["甜"], ["咸"]],
    mutuallyExclusive: [["糖", "红糖", "糖浆", "甜"], ["榨菜", "酱油", "虾皮", "咸卤", "咸"]],
  },
  {
    id: "sweet-tofu-pudding",
    input: "甜豆腐脑",
    requiredGroups: [["豆腐脑", "豆花", "豆腐"]],
    forbiddenTerms: ["榨菜", "酱油", "虾皮", "咸卤"],
  },
  {
    id: "fish-fragrant-pork",
    input: "鱼香肉丝",
    requiredGroups: [["猪肉", "肉丝"]],
    forbiddenTerms: ["鱼肉", "鲈鱼", "草鱼", "鲫鱼"],
  },
  {
    id: "plain-boiled-chicken",
    input: "清水煮鸡胸肉，不放油，鸡胸肉200g",
    requiredGroups: [["鸡胸"]],
    forbiddenTerms: ["食用油", "植物油", "猪油"],
    explicitFacts: [{ nameTerms: ["鸡胸"], amount: 200, unit: "g" }],
    requiredPreparationTerms: ["清水", "煮"],
  },
].map((value) => ({ ...value, batch: "paired", repeatOf: null }));

const followupNew = [
  {
    id: "mapo-tofu",
    input: "麻婆豆腐",
    requiredGroups: [["豆腐"]],
  },
  {
    id: "three-earthly-treasures",
    input: "地三鲜，少油",
    requiredGroups: [["茄子"], ["土豆", "马铃薯"], ["青椒", "辣椒", "甜椒"]],
  },
  {
    id: "home-fried-rice",
    input: "一份家常炒饭",
    requiredGroups: [["米饭", "米"]],
    requiredQuestionGroups: [["配料", "食材", "有什么"]],
  },
  {
    id: "tomato-beef-brisket",
    input: "番茄牛腩",
    requiredGroups: [["番茄", "西红柿"], ["牛腩", "牛肉"]],
  },
].map((value) => ({ ...value, batch: "followup", repeatOf: null }));

const repeatIds = ["tofu-pudding", "fish-fragrant-pork", "kung-pao-chicken", "plain-boiled-chicken"];
const followupRepeats = repeatIds.map((id) => {
  const original = paired.find((value) => value.id === id);
  return { ...original, id: `${id}-repeat`, batch: "followup", repeatOf: id };
});

export const DISH_EVALUATION_CASES = Object.freeze(
  [...paired, ...followupNew, ...followupRepeats].map((value) => Object.freeze(value)),
);

export function casesForBatch(batch) {
  if (!['paired', 'followup'].includes(batch)) throw new Error('不支持的菜名模型验收批次');
  return DISH_EVALUATION_CASES.filter((value) => value.batch === batch);
}
