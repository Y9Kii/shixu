import type {MealInput} from "./types";
import type {FoodItem} from "./food";
import {copyMealForDate} from "./mealReuse";
import {identifyFood} from "./foodIdentity";
import type {createLocalNames} from "./mainlandPilot";

// Isolated review of an existing template. Nothing is saved or automatically confirmed.
type Names=ReturnType<typeof createLocalNames>;
export function prepareReuse(original:MealInput,date:string,names:Names){
  const draft=copyMealForDate(original,date);
  const pending:{itemId:string;matches:ReturnType<Names["lookup"]>}[]=[];
  function review(items:FoodItem[], prior:FoodItem[]){
    for(const [index,item] of items.entries()){
      const old=prior[index];
      if(item.recipe)review(item.recipe.ingredients,old.recipe?.ingredients??[]);
      if(!old.reference&&!old.localFoodMatch)continue;
      const query=identifyFood(item.name);
      const matches=names.lookup(query.identity?.name??item.name);
      pending.push({itemId:item.id,matches});
    }
  }
  review(draft.items??[],original.items??[]);
  return {draft,pending};
}
