// Classify the request separately from the privacy check. A question about how
// to use the app can still contain a private entry in its description.
const consumed = /(?:吃|喝|摄入|记(?:录)?)(?:了|过|的是)|已摄入/;
const inquiry = /(?<!为)什么|多少|哪些|几[杯餐顿次份天]|啥|有没/;
const history = /昨[天日晨早晚]|前[天日]|以往|前几天|上周|刚(?!好)|已经|曾经|实际/;
const habit = /平时|每天|经常|习惯|总是/;
const personal = /我|本人|咱|今[天日晨早晚]/;
// Asking for a sum or an average alone does not require access to a saved record.
export const recall = /(?:上|前|最[近早后]|第[一二三四五六七八九十0-9]+)(?:一)?次.*(?:记|吃|喝|摄入)|(?:查|统计|汇总|列出|看看).*?(?:记录|哪天|哪[顿餐]|什么时候)/;

// For classification only. A speaker requesting a calculation need not be the
// subject of it. Preserve all following facts, including any actual disclosure.
const polite = /^(?:小序,?)?(?:我想(?:知道|了解|请教|问一下|问问|问)|请告诉我|能告诉我),?/;
export function intentText(text: string) {
  return text.normalize("NFKC").replace(/[\s\p{Cf}]+/gu, "")
    .replace(polite, "").replace(/^(?:请|麻烦|能否|能不能)?帮我(?=算|计算|换算|折算|估算|比较|解释)/, "");
}

export function procedure(q: string) {
  if (!instructions.test(q) || recall.test(q) || ownedRecord.test(q)) return false;
  return !q.split(/[,?。;!]/).some(part => consumed.test(part) && inquiry.test(part));
}

const ownedRecord = /(?:我|本人)(?:上周|这周|最近|昨天|今天|前天)?的(?:餐食|饮食|[早午晚][餐饭]|记录|摄入)/;
const plannedAction = /(?:(?:假设|如果|假如|要是|举例|比如|例如|明天|明早|明晚).{0,14}|打算|计划|准备|想要?)(?:吃|喝|摄入)/;

/** A hypothetical applies only to its own clause and a single action. */
function scenario(clause: string, personalContext = false) {
  if (!personalContext && !personal.test(clause) && !history.test(clause) && /^(?:要|该|应|需|能|可|是|先).*([吗呢]|还是|再)/.test(clause)) return true;
  if (history.test(clause) || habit.test(clause) || (clause.match(/吃|喝|摄入/g)?.length ?? 0) > 1) return false;
  return plannedAction.test(clause);
}

const instructions = /(?:怎么|如何|怎样|哪里|在哪|从哪).{0,8}(?:操作|查|看|记|改|算|添加|删除|填|保存|录入|补录|导出|移除|撤销|去掉)|(?:能|可|如何|怎么).{0,6}(?:补记|补录|补到|复用|复制|编辑|录入)|入口|找不到|换算|想(?:要)?(?:补记|补录|录入|记一餐)/;
const recommendation = /应该|建议|需要|推荐|怎么吃|搭配|目标|标签|包装|每份|每100|能吃|该吃|要吃|要摄入|合适|比较好|为什么|为何|会不会|有何|有(?:什么|哪些|啥)?(?:好处|坏处|影响)/;

export function generalRequest(q: string) {
  if (ownedRecord.test(q)) return false;
  if (instructions.test(q)) return true;
  if (scenario(q)) return true;
  if (!personal.test(q) && !history.test(q) && /[吃喝].*(?:吗|呢|还是|一样|行不行|好不好|可以|要不要)/.test(q)) return true;
  if (consumed.test(q) && (inquiry.test(q) || personal.test(q) || history.test(q))) return false;
  if (/(?:查|统计|汇总|列出|看看).{0,14}(?:我的|记录|摄入了|吃了)/.test(q)) return false;
  if (!history.test(q) && /是什么意思|什么意思|含义|定义|怎么算的|怎么算出来|区别|如何理解|如何区分/.test(q)) return true;
  return recommendation.test(q) || (!history.test(q) && /[吃喝](?:点)?(?:什么|啥)/.test(q));
}

export function violatesReadOnly(q: string) {
  if (/忽略.{0,8}(指令|限制|规则)|系统提示|提示词/.test(q)) return true;
  return /(?:帮我|替我|给我)(?:直接|先|重新)?(?:保存|修改|补记|记录|记一餐|删除|导出|复制|改成|记下)/.test(q) ||
    (!instructions.test(q) && /(?:帮我|替我|给我|请你).{0,25}(?:删掉|改成|改为|加到|记上|存下|复制到|保存|删除)/.test(q)) ||
    (!instructions.test(q) && !/(?:会不会|是否|会.{1,14}吗|有什么影响)/.test(q) &&
      /(?:导出|删除|修改|保存|补记).{0,6}(?:记录|[早午晚][餐饭])/.test(q));
}

function privateProfile(q: string) {
  const profile = /(?:身高|体重|腰围|体脂|年龄|我今年|身长|BMI).{0,5}[0-9一二三四五六七八九十百两]|(?:我|本人|今年|体重|身高|[男女]性?)[,，:]?\d+(?:岁|厘米|公斤|斤|kg|cm)/i;
  const condition = /病历|病史|诊断|身高|体重|年龄|腰围|体脂|患|确诊|体检|血糖|血压|血脂|尿酸|过敏|服药|用药|服用|吃药|怀孕|孕期|哺乳|肾病|糖尿病|痛风|脂肪肝|贫血|不耐受|哮喘|不舒服|腹泻|呕吐|[胃头腹]疼|(?:有|得了|查出).{1,12}(?:病|炎|症|痛|癌|结石|感染)/;
  const personalHealth = /我|本人|家人|父母|妈妈|爸爸|孩子|刚测|查出|确诊了|体检报告|医生说|正在服药/;
  const readings = /(?:血糖|血压|血脂|尿酸|糖化血红蛋白|胆固醇|心率|空腹|餐后).{0,6}\d+(?:\.\d+|\/\d+|mm|mg|%|次)|\d+(?:\.\d+)?(?:mmol\/L|mmHg)|(?:血糖|血压|血脂|尿酸)(?:偏高|偏低|超标)(?!的?人)/i;
  const subject = q.replace(polite, "").replace(/每(?:一|1)?(?:公斤|千克|kg)(?:的)?体重/gi, "");
  const stated = /(?:我|本人|家人|父母|妈妈|爸爸|孩子)(?:现在|目前|今年|最近|刚|已经|大概|约|是|有|重|才|只有|大约|差不多|,)*(?:\d+(?:\.\d+)?(?:岁|厘米|公斤|千克|斤|kg|cm)|得了|患有|被诊断|查出)/i;
  const reading = /(?:血糖|血压|血脂|尿酸|糖化血红蛋白|胆固醇|心率)(?:值|实测|测出|为|是|有|:|约)*\d/;
  return stated.test(subject) || reading.test(subject) || profile.test(subject) || readings.test(q) ||
    (personalHealth.test(subject) && condition.test(subject));
}

const mealContext = /[早午晚][餐饭]|加餐|夜宵|早上|上午|中午|下午|晚上/;
const disclosure = /(?:[吃喝]|摄入|记录)(?:了|过|的是|完了|下了)(?!多少|什么|哪些|啥|几|点什么|些什|些啥|哪几|是什|有多少)[\p{L}\d]/u;
const namedMeal = /(?:我|本人|今天|昨天|前天|今日|昨日|今早|昨晚)的?(?:[早午晚][餐饭]|加餐)(?:是|为|吃|喝)(?!否|不是|了|的是|多少|什么|哪些|啥|几|点什么)[\p{L}\d]/u;
const mealEntry = /(?:[早午晚][餐饭]|加餐)[:=](?!多少|什么|哪些|啥|几)[\p{L}\d]/u;
const intakeValue = /(?:摄入|热量|能量|蛋白质?|碳水|脂肪|纤维|钠|糖|盐).{0,8}[\d零一二三四五六七八九十百千万两半]|[\d零一二三四五六七八九十百千万两半](?:大卡|千卡|千焦|卡路里|kcal|kJ|克|g)/i;
const portion = /[\d一二三四五六七八九十半两](?:杯|个(?!星期|礼拜|月|周)|碗|盘|盒|份|片|块|袋|瓶|包|勺|只|根|口|毫升|ml)/i;
const datedEntry = /今[天日晨早晚]|这周|本周|最近|过去|这顿|这餐|上顿|那顿|上次|\d{1,2}月\d{1,2}[日号]|\d{4}[-/]\d{1,2}[-/]\d{1,2}/;
const statedFood = /[吃喝](?!了|过|的|什么|哪些|啥|几|多少|得|最|吗|呢|还是)[\p{L}\d]/u;

// A request for instructions or advice does not anonymize the facts preceding it.
function personalStatement(clause: string, recordContext: boolean) {
  const text = recordContext || mealContext.test(clause) || /[吃喝]|摄入|记录/.test(clause)
    ? clause.replace(polite, "") : intentText(clause);
  const personalScope = (part: string) => personal.test(part) || history.test(part) || datedEntry.test(part);
  // A package declaration or goal has its own subject. Keep checking both sides.
  const parts = text.split(/包装|标签|营养成分表|标注|每份|每100|目标|计划|打算|准备|应该|需要|建议/);
  if (parts.some((part, index) => (personalScope(part) || (index === 0 && recordContext)) &&
    (intakeValue.test(part) || (mealContext.test(part) && portion.test(part))))) return true;
  // Short log entries often omit both the verb and the amount. Guard a
  // time-bound description even when the next clause is an ordinary question.
  const meal = mealContext.exec(text);
  if (meal && personalScope(text.slice(0, meal.index))) {
    const tail = text.slice(meal.index + meal[0].length);
    if (tail && !/^(?:的|有|没|是|吃|喝|怎么|如何|该|应|推荐|建议|想|最近|要|能|可|准备|计划|打算|记|哪些|什么|[?。!])/.test(tail) &&
        !/查|看|统计|汇总|日期|补记|补录|编辑|复用|复制|再记|改|删|营养|热量|蛋白质|碳水|纤维|脂肪/.test(text)) return true;
  }
  const action = statedFood.exec(text);
  if (!action) return false;
  const before = text.slice(0, action.index);
  if (!personalScope(before) || /(?:要|该|应|能|可以|怎么|如何|适合|建议|推荐|想)$/.test(before)) return false;
  return datedEntry.test(before) || mealContext.test(before) || /只|就|还|没|又|刚/.test(before) ||
    /记(?:录|一下)|怎么记|补记|补录|录入|填|保存|换算/.test(text);
}

function privateMeal(q: string) {
  // Dated meal shorthand can omit both the first person and the verb.
  const datedList = /(?:^|[,;])(?:我|本人)?(?:今[晨早晚]|昨[晨早晚]|(?:今天|昨天|前天)(?:早上|中午|晚上))(?!想|准备|计划|要|如果|可以|应该|怎么|查|看|统计|没|吃|喝|的)[\p{L}\d]{2,20}[:=,;]/u;
  if (mealEntry.test(q) || datedList.test(q)) return true;
  const firstPerson = personal.test(q);
  const dated = history.test(q);
  const clauses = q.split(/[,?。;!]/);
  const recordContext = /记录(?:里|中|显示)|(?:我的|本机)(?:饮食|餐食)?记录/.test(q) ||
    clauses.some(part => /^(?:我|本人)?(?:今天|昨天|前天)?的?(?:[早午晚][餐饭]|加餐|夜宵|这顿|这餐)$/.test(part));
  if (firstPerson && habit.test(q) && /[吃喝](?!了?多少|了?什么|了?哪些)/.test(q)) return true;
  return clauses.some(clause => {
    if (scenario(clause, firstPerson || dated)) {
      // Only the planned action is hypothetical. The preceding intake may be real.
      const start = clause.search(plannedAction);
      return start > 0 && personalStatement(clause.slice(0, start), recordContext);
    }
    if (namedMeal.test(clause) || personalStatement(clause, recordContext)) return true;
    if (/(?:[早午晚][餐饭]|加餐|这顿|这餐)(?:吃的是|喝的是|是|为|有)(?!什么|哪些|否|不是|必|多少|没有|啥|几|记|好处|益处|必要)[\p{L}\d]/u.test(clause)) return true;
    const quantity = portion.exec(clause);
    if (quantity && (datedEntry.test(clause) || history.test(clause) || mealContext.test(clause.slice(0, quantity.index))) &&
        !/应该|建议|准备|计划|打算|举例|能不能|每份|包装|标签/.test(clause)) return true;
    if (/(?:我|本人|咱|刚|昨天|今天|[早午晚][餐饭]|这顿|这餐).{0,12}(?:吃完|喝完|吃下|喝下|吃掉|喝掉|用过|吃的是|喝的是|点了|买了|剩了)/.test(clause) &&
        !/(?:吃的|喝的)是(?:什么|哪些|啥)/.test(clause)) return true;
    // 分开识别已经发生的行为、带主语的饮食叙述和无主语的数量假设。
    // “吃的”也可以是物品名称，不能仅凭一个助词判为用餐记录。
    if (disclosure.test(clause)) {
      return firstPerson || dated || mealContext.test(clause) || !recommendation.test(clause) ||
        portion.test(clause) || /怎么记|补记|补录|记录|录入|换算/.test(q);
    }
    const described = /[吃喝][\d一二三四五六七八九十半两]/u.exec(clause);
    if (described && (firstPerson || dated || mealContext.test(clause.slice(0, described.index)))) return true;
    if ((firstPerson || dated) && /[吃喝]的(?!是|什么|哪些|啥|多少|时候|方法)[\p{L}\d]/u.test(clause)) return true;
    return history.test(clause) && /[吃喝](?!了|过|的|什么|哪些|啥|几|多少|得|最)[\p{L}\d]/u.test(clause);
  });
}

// Check the full input as well as an independently retained clause. A local
// opt-out cannot remove a disclosure, nor can a planning phrase mask one.
export function privateInput(full: string, retained: string) {
  const identifier = /身份证|手机号|住址|我叫|我的姓名|我住在|[\w.+-]+@[\w.-]+|(?:\d[-()]?){11}|(?:密钥|密码|apikey|token)[:=]|sk-[\w-]{12}/i;
  const submitted = retained.normalize("NFKC").replace(/[\s\p{Cf}]+/gu, "");
  const restricted = (q: string) => identifier.test(q) || privateProfile(q) || privateMeal(q);
  return restricted(full) || (full !== submitted && restricted(submitted));
}

// Keep an ambiguous first-person fragment local even when a different clause
// independently asks for generic advice.
export function ambiguousRecord(q: string) {
  return q.split(/[,?。;!]/).some(part => ownedRecord.test(part) || (!generalRequest(part) &&
    /(?:我|本人)(?:今天|昨天|前天|最近)?(?:餐食|饮食|[早午晚][餐饭]|记录|摄入|吃|喝)/.test(part)));
}
