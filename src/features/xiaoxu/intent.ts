// Data-loss guard only. No classification of food, portions, advice or record intent.
export function privateInput(question: string): boolean {
  const text = question.normalize("NFKC").replace(/[\s\p{Cf}]+/gu, "");
  const identifier = /身份证|手机号|住址|我叫|我的姓名|我住在|[\w.+-]+@[\w.-]+|(?:\d[-()]?){11}|(?:密钥|密码|apikey|token)[:=]|sk-[\w-]{12}/i;
  const measurement = /(?:身高|体重|腰围|体脂率?|年龄|BMI|血压|血糖|血脂|尿酸|心率|糖化血红蛋白|胆固醇)(?:实测|测出|为|是|有|:|约|大概|现在|目前|值|最近)*(?:\d+(?:\.\d+)?(?![\d.])(?:岁|厘米|公斤|千克|斤|kg|cm|%|mmol|mmhg|次|(?=[,?。!;/]|$))|[一二三四五六七八九十百两]+(?:岁|厘米|公斤|千克|斤|次))/i;
  const profile = /(?:我|本人|家人|父母|妈妈|爸爸|孩子)(?:现在|目前|今年|最近|刚|已经|大概|约|是|有|重|才|只有|大约|差不多|,)*(?:\d+(?:\.\d+)?(?:岁|厘米|公斤|千克|斤|kg|cm)|得了|患有|被诊断|确诊|查出|怀孕|正在服药|病史|糖尿病|肾病|高血压|痛风|哮喘|脂肪肝|贫血|对[^,?。!;]{1,14}过敏)/i;
  return identifier.test(text) || measurement.test(text) || profile.test(text);
}
