import { sumDay } from "./sumDay";
import { coreKeys } from "./nutrientSpecs";
import { targetsForDate } from "./recommendations";
import { validDate } from "./validation";
import type { CoreKey, MealRecord, Settings } from "./types";

export function windowDates(end: string, days: 7 | 30 | 31) {
  if (!validDate(end) || (days !== 7 && days !== 30 && days !== 31)) throw Error("请选择有效日期与统计窗口");
  const last = Date.parse(end+"T00:00:00Z");
  return Array.from({length:days},(_,i)=>{
    const date=new Date(last-(days-1-i)*86400000).toISOString().slice(0,10);
    if (!validDate(date) || date.startsWith("0000")) throw Error("统计日期超出范围");
    return date;
  });
}

interface WindowTotal {
  knownTotal:number|null;
  missingMeals:number;
  incompleteDays:number;
  hasEstimate:boolean;
  traces:number;
  averageHasEstimate:boolean;
  completeDays:number;
  average:number|null;
}
export function summarizeWindow(records:MealRecord[],settings:Settings,end:string,days:7|30|31) {
  const dates=windowDates(end,days);
  const groups=new Map<string,MealRecord[]>();
  for (const record of records) {
    const date=record.input.date;
    if (date<dates[0] || date>end) continue;
    if (!groups.has(date)) groups.set(date,[]);
    groups.get(date)!.push(record);
  }
  const daily=dates.map(date=>{
    const meals=groups.get(date)??[];
    return {date,mealCount:meals.length,summary:sumDay(meals,date),targets:targetsForDate(settings,date)};
  });
  const recorded=daily.filter(day=>day.mealCount>0);
  const totals=Object.fromEntries(coreKeys.map(key=>{
    let knownTotal:number|null=null, missingMeals=0, completeDays=0, completeTotal=0, hasEstimate=false;
    let traces=0, averageHasEstimate=false;
    for(const day of recorded) {
      const row=day.summary[key]!;
      missingMeals+=row.missingMeals;
      traces+=row.traces??0;
      hasEstimate ||= row.hasEstimate;
      if(row.knownTotal===null) continue;
      knownTotal=(knownTotal??0)+row.knownTotal;
      if(!Number.isFinite(knownTotal)) throw Error("区间合计过大");
      if(row.missingMeals===0) {
        completeTotal+=row.knownTotal;
        completeDays++;
        averageHasEstimate ||= row.hasEstimate;
      }
    }
    return [key,{traces,averageHasEstimate,knownTotal,missingMeals,hasEstimate,completeDays,incompleteDays:recorded.length-completeDays,
      average:completeDays ? completeTotal/completeDays : null}];
  })) as Record<CoreKey,WindowTotal>;
  return {start:dates[0],end,days,recordedDays:recorded.length,emptyDays:days-recorded.length,daily,totals};
}
