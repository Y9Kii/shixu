import { createServer } from 'vite';

// Fixed synthetic list. Counts measure this vocabulary and a single weighing scenario.
const names = '番茄 鸡蛋 西兰花 虾仁 胡萝卜 土豆 马铃薯 黄瓜 大白菜 小白菜 青菜 生菜 菠菜 芹菜 洋葱 大蒜 生姜 葱 小葱 蒜末 姜末 茄子 西葫芦 冬瓜 南瓜 莲藕 白萝卜 香菇 金针菇 黑木耳 平菇 杏鲍菇 海带 紫菜 豆腐 嫩豆腐 北豆腐 豆干 腐竹 豆芽 四季豆 豆角 豌豆 玉米 鸡胸肉 鸡腿肉 五花肉 猪里脊 排骨 牛肉 牛腩 羊肉 鲈鱼 草鱼 三文鱼 鳕鱼 蛤蜊 米饭 大米 面条 燕麦 面粉 白砂糖 食用油 菜籽油 花生油 橄榄油 香油 生抽 老抽 蚝油 豆瓣酱 味噌 醋 盐'.split(' ');
const vite = await createServer({
  configFile: false, appType: 'custom', server: { middlewareMode: true, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const { applyDishSuggestion } = await vite.ssrLoadModule('/src/features/nutrition/domain/dishSuggestion.ts');
  const { newFoodItem } = await vite.ssrLoadModule('/src/features/nutrition/domain/food.ts');
  const { matchLocalFood } = await vite.ssrLoadModule('/src/features/nutrition/domain/foodMatcher.ts');
  const { localFoodCatalogSnapshot } = await vite.ssrLoadModule('/src/features/nutrition/domain/foodCatalog.ts');
  const rows = names.map(name => {
    const parent = newFoodItem('覆盖检查');
    parent.preparation = { method: '其他', note: '', userDescription: { dishName: parent.name, text: `${name}100g` } };
    const dish = applyDishSuggestion(parent, {
      provider: 'synthetic', model: 'coverage',
      suggestion: {
        version: 1, dishName: parent.name, summary: '覆盖检查', questions: [],
        ingredients: [{ name, amount: null, unit: 'g', preparation: '', quantityBasis: 'unknown', reason: '覆盖检查' }],
      },
    });
    const auto = dish.recipe.ingredients[0].reference?.catalogId ?? null;
    const lookup = matchLocalFood(name);
    return { name, status: auto ? 'auto' : lookup.automaticId ? 'basis_or_flow_review' : lookup.candidates.length ? 'candidate_review' : 'no_search_match',
      auto, lookupExact: lookup.automaticId, candidates: lookup.candidates.map(({ entry, method }) => ({ id: entry.id, name: entry.name, state: entry.attributes.state, method })) };
  });
  const counts = Object.fromEntries(['auto', 'basis_or_flow_review', 'candidate_review', 'no_search_match']
    .map(status => [status, rows.filter(row => row.status === status).length]));
  process.stdout.write(`${JSON.stringify({ catalogVersion: localFoodCatalogSnapshot.version, weighing: 'default_raw_100g', counts, rows }, null, 2)}\n`);
} finally {
  await vite.close();
}
