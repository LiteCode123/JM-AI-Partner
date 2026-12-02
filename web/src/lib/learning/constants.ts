export const TYPE_ORDER = [
  "论文复现",
  "知识学习",
  "论文阅读",
  "实验研究",
  "编程实践",
  "其他",
  "习题练习",
] as const;

export const TYPE_COLORS: Record<string, string> = {
  论文复现: "#397554",
  知识学习: "#c49752",
  论文阅读: "#6086a5",
  实验研究: "#a17da5",
  编程实践: "#7e9b69",
  其他: "#c07465",
  习题练习: "#769f9d",
};

export const FALLBACK_COLORS = [
  "#397554",
  "#c49752",
  "#6086a5",
  "#a17da5",
  "#7e9b69",
  "#c07465",
  "#769f9d",
];

export function typeColor(name: string): string {
  const known = TYPE_COLORS[name];
  if (known) return known;
  const sum = [...String(name)].reduce((total, char) => total + char.charCodeAt(0), 0);
  return FALLBACK_COLORS[sum % FALLBACK_COLORS.length];
}

export const REQUIRED_COLUMNS = [
  "记录ID",
  "用户ID",
  "日期",
  "用户时区",
  "记录用途",
  "学习类型",
  "主主题",
  "标题",
  "内容摘要",
  "关联项目",
  "关联论文",
  "本次涉及的知识点",
  "知识关系",
  "收获或成果",
  "困难或疑问",
  "下一步计划",
  "AI评分",
  "AI评价与评分依据",
  "来源与原始输入",
  "确认状态",
  "创建时间",
] as const;

export const MAX_RANGE_DAYS = 730;
export const MAX_API_RANGE_DAYS = 400;

export const DEMO_FILE_NAME = "学习记录_模拟数据.xlsx";
export const DEMO_FILE_URL = `/demo/${encodeURIComponent(DEMO_FILE_NAME)}`;