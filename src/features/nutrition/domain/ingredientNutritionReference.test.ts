import { describe, expect, it } from 'vitest';
import { newFoodItem, type FoodItem } from './food';
import { newFact } from './defaults';
import { calculateFoodItem } from './foodCalculation';
import { completeIngredientReference as complete, completeRecipeReferences, ingredientReferenceHint, isReferenceCandidate, deriveRecipeReferenceOptions, hasLocalIngredientReference } from './ingredientNutritionReference';
import { buildItem, itemDraft, patchItemDraft } from '../components/foodEditorDraft';
import { buildDishRequestText } from './dishRequestContext';

const item = (name: string, unit: 'g'|'ml'|'piece' = 'g', amount: number|null = 100):FoodItem => ({ ...newFoodItem(name), quantity: { unit, amount } });
describe('bounded ingredient reference scenarios', () => {
  it('round-trips mixed manual cola through unknown, zero and regular without locking old local facts', () => {
    const cola=complete(item('可乐','ml')); cola.label!.nutrients.energy={...cola.label!.nutrients.energy!,value:70,source:'manual'};
    let current=cola;
    for (let round=0;round<2;round++) {
      current=complete(current,{colaType:'unknown'});
      expect(calculateFoodItem(current).nutrients.energy.value).toBe(70);
      expect(calculateFoodItem(current).nutrients.carbs.value).toBeNull();
      expect(hasLocalIngredientReference(current)).toBe(true);
      expect(hasLocalIngredientReference({...current,name:'百事可乐'})).toBe(false);
      expect(hasLocalIngredientReference({...current,quantity:{...current.quantity,unit:'g'}})).toBe(false);
      expect(buildDishRequestText(current)).not.toContain('参考情景待核对');
      expect(deriveRecipeReferenceOptions(current).colaType).toBe('unknown');
      expect(ingredientReferenceHint(current)).toContain('待核对');
      expect(ingredientReferenceHint(current)).not.toContain('普通含糖');
      expect(complete(current,{colaType:'unknown'})).toEqual(current);
      expect(complete(current)).toEqual(current);
      current=complete(JSON.parse(JSON.stringify(current)),{colaType:'zero'});
      expect(calculateFoodItem(current).nutrients.energy.value).toBe(70);
      expect(calculateFoodItem(current).nutrients.carbs.value).toBe(0);
      expect(complete(current,{colaType:'zero'})).toEqual(current);
      current=complete(current,{colaType:'regular'});
      expect(calculateFoodItem(current).nutrients.energy.value).toBe(70);
      expect(calculateFoodItem(current).nutrients.carbs.value).toBe(10.6);
      expect(complete(current,{colaType:'regular'})).toEqual(current);
    }
    const packaged={...current,label:{...current.label!,entryMode:'package' as const}};
    expect(complete(packaged,{colaType:'unknown'})).toEqual(packaged);
  });
  it('retains custom and cleared wing weights when applying the same scenario or cola-only changes after JSON reload', () => {
    for (const grams of ['20','']) {
      const wing=complete(item('翅中','piece',2),{wingKind:'mid'});
      const draft=itemDraft(wing); draft.grams=grams;
      const edited=buildItem(draft,0);
      expect(edited.preparation?.note).toContain(grams?'翅中20g':'克重待填');
      expect(edited.preparation?.note).not.toContain('翅中25g');
      const parent={...item('菜'),recipe:{ingredients:[edited,complete(item('可乐','ml'))],portion:{kind:'fraction' as const,amount:1,total:1}}};
      const saved=JSON.parse(JSON.stringify(parent));
      const opts=deriveRecipeReferenceOptions(saved);
      expect(opts.wingKind).toBe('mid');
      const next=completeRecipeReferences(saved,{...opts,colaType:'zero'});
      expect(next.recipe!.ingredients[0].reference?.gramsPerUnit).toBe(grams?20:null);
      expect(complete(edited,{wingKind:'mid'}).reference?.gramsPerUnit).toBe(grams?20:null);
    }
    expect(complete(complete(item('鸡翅','piece'),{wingKind:'whole'}),{wingKind:'mid'}).reference?.gramsPerUnit).toBe(25);
    expect(complete(item('翅中','piece'),{wingKind:'whole'}).reference).toBeNull();
  });
  it('replaces only local cola facts while retaining manual fields and their basis', () => {
    const cola=complete(item('可乐','ml')); cola.label!.nutrients.energy={...cola.label!.nutrients.energy!,value:70,source:'manual'};
    const zero=complete(cola,{colaType:'zero'});
    expect(calculateFoodItem(zero).nutrients.energy.value).toBe(70);
    expect(calculateFoodItem(zero).nutrients.carbs.value).toBe(0);
    expect(zero.history.length).toBeGreaterThan(cola.history.length);
    const unknown=complete(cola,{colaType:'unknown'});
    expect(calculateFoodItem(unknown).nutrients.energy.value).toBe(70);
    expect(calculateFoodItem(unknown).nutrients.carbs.value).toBeNull();
    expect(unknown.label?.basis).toEqual(cola.label?.basis);
    cola.label!.basis.kind='consumed';
    const crossBasis=complete(cola,{colaType:'zero'});
    expect(crossBasis.label?.basis.kind).toBe('consumed');
    expect(calculateFoodItem(crossBasis).nutrients.energy.value).toBe(70);
    expect(calculateFoodItem(crossBasis).nutrients.carbs.value).toBeNull();
  });
  it('keeps generic wings and bone-in grams unknown; mid25g requires explicit scenario', () => {
    expect(calculateFoodItem(complete(item('鸡翅', 'piece', 2))).nutrients.energy.value).toBeNull();
    expect(calculateFoodItem(complete(item('翅中', 'piece', 2))).nutrients.energy.value).toBeNull();
    const mid = complete(item('翅中', 'piece', 2), {wingKind:'mid'});
    expect(calculateFoodItem(mid).nutrients.energy.value).toBeCloseTo(95.5);
    expect(ingredientReferenceHint(mid)).toContain('非实测');
    expect(ingredientReferenceHint(mid)).toContain('25g');
    expect(ingredientReferenceHint(mid)).not.toContain('http');
    expect(calculateFoodItem(complete(mid,{wingKind:'unknown'})).nutrients.energy.value).toBeNull();
    expect(calculateFoodItem(complete(item('带骨鸡翅', 'g'))).nutrients.energy.value).toBeNull();
    expect(calculateFoodItem(complete(item('翅根', 'piece'), {wingKind:'whole'})).nutrients.energy.value).toBeNull();
  });
  it('uses whole49g only for whole wings, honors quantity and editable mapping', () => {
    const wing = complete(item('完整鸡翅', 'piece', 2));
    expect(calculateFoodItem(wing).nutrients.energy.value).toBeCloseTo(191*.98);
    const draft = itemDraft(wing); draft.grams = '30';
    expect(calculateFoodItem(buildItem(draft, 0)).nutrients.energy.value).toBeCloseTo(191*.6);
  });
  it('scales cola by ml, retains unknown fiber and zero protein; never g to ml', () => {
    const cola = complete(item('可乐', 'ml', 200));
    expect(calculateFoodItem(cola).nutrients.energy.value).toBe(84);
    expect(calculateFoodItem(cola).nutrients.fiber.value).toBeNull();
    expect(ingredientReferenceHint(cola)).toContain('糖类型待核对');
    const zero = complete(cola, {colaType:'zero'});
    expect(calculateFoodItem(zero).nutrients.energy.value).toBe(0);
    expect(calculateFoodItem(zero).nutrients.protein.value).toBeNull();
    expect(calculateFoodItem(complete(item('可乐','g'))).nutrients.energy.value).toBeNull();
    expect(calculateFoodItem(complete(item('无糖可乐','ml'))).nutrients.energy.value).toBe(0);
    expect(calculateFoodItem(complete(item('可乐','ml'), {colaType:'unknown'})).nutrients.energy.value).toBeNull();
  });
  it('preserves packaging, manual, ids, quantity, history and recipe share, idempotently', () => {
    const packaged = item('可乐','ml'); packaged.label = {basis:{kind:'per100ml'},nutrients:{energy:{...newFact('energy'),value:50,source:'label'}}};
    expect(complete(packaged)).toEqual(packaged);
    const manual = item('生姜'); manual.manual.energy = {...newFact('energy'),value:7,source:'manual'};
    expect(calculateFoodItem(complete(manual)).nutrients.energy.value).toBe(7);
    const parent = {...item('菜'), recipe:{ingredients:[item('生姜'),item('可乐','ml')],portion:{kind:'fraction' as const,amount:1,total:2}}};
    const next = completeRecipeReferences(parent);
    expect(next.recipe?.portion).toEqual(parent.recipe.portion);
    expect(next.recipe?.ingredients[0].id).toBe(parent.recipe.ingredients[0].id);
    expect(next.recipe?.ingredients[0].quantity).toEqual(parent.recipe.ingredients[0].quantity);
    expect(completeRecipeReferences(next)).toEqual(next);
    expect(calculateFoodItem(next).nutrients.energy.value).toBe(61);
  });
  it('uses soy volume assumption explicitly and keeps unknown/zero quantities distinct', () => {
    const soy = complete(item('老抽','ml',15));
    expect(calculateFoodItem(soy).nutrients.energy.value).toBeCloseTo(53*.16);
    expect(ingredientReferenceHint(soy)).toContain('近似');
    expect(calculateFoodItem(complete(item('生姜','g',null))).nutrients.energy.value).toBeNull();
    expect(calculateFoodItem(complete(item('生姜','g',0))).nutrients.energy.value).toBe(0);
    const unknown=item('生姜汁','ml'); expect(complete(unknown)).toEqual(unknown);
  });
  it('drops local estimates on rename/unit change while retaining manually edited facts and history', () => {
    const cola = complete(item('可乐','ml'));
    expect(isReferenceCandidate(item('可乐','ml'))).toBe(true);
    expect(isReferenceCandidate(item('鸡翅','piece'))).toBe(true);
    expect(isReferenceCandidate(cola)).toBe(false);
    const draft = itemDraft(cola);
    const renamed = buildItem(patchItemDraft(draft,{name:'牛奶'}),0);
    expect(calculateFoodItem(renamed).nutrients.energy.value).toBeNull();
    expect(renamed.history.length).toBeGreaterThan(cola.history.length);
    expect(calculateFoodItem(buildItem(patchItemDraft(draft,{unit:'g'}),0)).nutrients.energy.value).toBeNull();
    const direct=itemDraft(cola); direct.name='牛奶';
    expect(calculateFoodItem(buildItem(direct,0)).nutrients.energy.value).toBeNull();
    const invalid=itemDraft(cola); invalid.facts.values.energy='1e';
    expect(()=>patchItemDraft(invalid,{name:'牛奶'})).not.toThrow();
  });
  it('clears unknown cola scenario, honors explicit user zero and protects non-AI estimates', () => {
    const regular=complete(item('可乐','ml'));
    expect(calculateFoodItem(complete(regular,{colaType:'unknown'})).nutrients.energy.value).toBeNull();
    const user=item('可乐','ml'); user.preparation={method:'未说明',note:'AI候选：普通可乐',userDescription:{dishName:'可乐',text:'这是无糖可乐'}};
    expect(calculateFoodItem(complete(user)).nutrients.energy.value).toBe(0);
    const known=item('可乐','ml'); known.label={basis:{kind:'per100ml'},nutrients:{energy:{...newFact('energy'),value:55,source:'estimate',note:'本人根据配料估算'}}};
    expect(complete(known)).toEqual(known);
  });
  it('retains intermediate history and explicit edited nutrient on name changes', () => {
    const base=item('可乐','ml'); const draft=itemDraft(base); draft.item=complete(complete(base),{colaType:'zero'});
    Object.assign(draft,itemDraft(draft.item),{original:base});
    expect(buildItem(draft,0).history.length).toBeGreaterThanOrEqual(draft.item.history.length);
    draft.facts.values.energy='70'; draft.facts.sources.energy='manual';
    const renamed=buildItem(patchItemDraft(draft,{name:'奶茶'}),0);
    expect(calculateFoodItem(renamed).nutrients.energy.value).toBe(70);
  });
});
