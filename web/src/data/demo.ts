import type { BootstrapPayload, ChatMessage, DailyCard, ReviewSession } from "@/src/types";
import {
  addDays,
  atNoon,
  dateKey,
  formatChineseDate,
  resolveTimezone,
} from "@/src/lib/date";
import { formatScore, gradeDefinition } from "@/src/lib/grades";

const seedEntries = [
  {
    title: "梳理卷积网络笔记",
    summary: "归纳常见卷积结构，补写参数量计算例题，并把三个容易混淆的 receptive field 例子整理到同一页。",
    score: 5.5,
    aiComment: "推进稳定，内容已经从摘录转向自己的整理。",
  },
  {
    title: "开始整理实验记录",
    summary: "找回原始截图，对照表还没整理完，明天先把变量和结果按日期补齐。",
    score: 4,
    aiComment: "今天更偏准备，真正需要推进的是把材料收束成可复用的记录。",
  },
  {
    title: "完成矩阵分解习题",
    summary: "独立完成两道习题并核对计算结果，记录了两种分解方式在约束上的差异。",
    score: 6.4,
    aiComment: "完成度不错，推导过程比结果更值得保留。",
  },
  {
    title: "复习注意力机制",
    summary: "手算一组 Q/K/V 小例子，核对每一步形状，并用一句话解释缩放点积为什么需要温度系数。",
    score: 6,
    aiComment: "理解在变扎实，可以再补一个可视化来巩固直觉。",
  },
  {
    title: "整理实验变量表",
    summary: "把随机种子、学习率和数据切分条件列成表，标出两组需要重新跑的对照。",
    score: 6.8,
    aiComment: "变量被清楚地固定下来，后续复现实验会更稳。",
  },
  {
    title: "完成 Transformer 章节",
    summary: "写完章节笔记，并独立走通一次前向传播。位置编码部分还留了一个待验证的问题。",
    score: 6.5,
    aiComment: "章节已经闭环，留下的问题可以直接变成下一轮练习。",
  },
  {
    title: "复现注意力可视化",
    summary: "把注意力权重画成热力图，发现层间差异比预期更明显，记录了三处异常样本。",
    score: 7.4,
    aiComment: "从理解概念走到了可观察的证据，今天的推进很实在。",
  },
  {
    title: "搭好实验环境",
    summary: "完成依赖安装和小样本运行，整理出环境启动脚本，并记录显卡占用。",
    score: 5.5,
    aiComment: "基础工作完成，下一步可以把环境信息纳入实验记录模板。",
  },
  {
    title: "复现实验基线",
    summary: "跑完训练，保存日志和基线指标，确认验证集切分与论文一致。",
    score: 7,
    aiComment: "基线终于可用了，后面的对照实验有了比较的起点。",
  },
  {
    title: "精读时序定位论文",
    summary: "写出模型流程和两个失败案例，标出作者没有解释清楚的一处对齐假设。",
    score: 6.5,
    aiComment: "不止读完，还找到了可以继续追问的地方。",
  },
  {
    title: "验证优化器对照结果",
    summary: "完成三组重复对照，复核损失曲线和验证集指标，异常波动来自一次未清除的缓存。",
    score: 8.5,
    aiComment: "这是很完整的一次验证：有重复、有核对，也找到了异常原因。",
  },
  {
    title: "撰写论文讨论部分",
    summary: "今天不只完成了写作任务，还把证据链和待补材料一起理清，明确了两处需要补实验的论点。",
    score: 8.8,
    aiComment: "写作与证据被放在一起推进，讨论部分开始有自己的判断。",
  },
  {
    title: "整理阶段材料",
    summary: "汇总代码和文档，列出下周任务，并把需要和导师确认的问题单独记下。",
    score: 5,
    aiComment: "",
  },
  {
    title: "推导矩阵分解",
    summary: "独立完成两道习题并核对计算，补充了约束条件下解的唯一性讨论。",
    score: 6,
    aiComment: "推导完整，最后补充的唯一性讨论是今天的增量。",
  },
];

function isoAt(value: Date, hour = 21): string {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate(), hour).toISOString();
}

function assistantMessage(content: string, value: Date, id: string): ChatMessage {
  return { id, role: "assistant", content, createdAt: isoAt(value, 20) };
}

export function createDemoState(): BootstrapPayload {
  const today = atNoon();
  const cards: DailyCard[] = seedEntries.map((entry, index) => {
    const date = addDays(today, index - seedEntries.length);
    const key = dateKey(date);
    const manual = entry.title === "整理阶段材料";
    return {
      id: `demo-card-${key}`,
      date: key,
      title: entry.title,
      summary: entry.summary,
      score: entry.score,
      aiComment: entry.aiComment,
      entryMethod: manual ? "manual" : "ai",
      sourceSessionId: manual ? null : `demo-session-${(index % 3) + 1}`,
      edited: false,
      updatedAt: isoAt(date, manual ? 18 : 21),
    };
  });

  const sessions: ReviewSession[] = [
    {
      id: "demo-session-welcome",
      title: "开始今天的记录",
      review: false,
      saved: false,
      createdAt: isoAt(today, 9),
      updatedAt: isoAt(today, 9),
      messages: [
        assistantMessage(
          "晚上好，我是渐明。今天过得怎么样？可以从一件让你有印象的小事说起。",
          today,
          "demo-msg-welcome",
        ),
      ],
    },
    {
      id: "demo-session-attention",
      title: "关于注意力的讨论",
      review: false,
      saved: false,
      createdAt: isoAt(addDays(today, -2), 19),
      updatedAt: isoAt(addDays(today, -2), 20),
      messages: [
        {
          id: "demo-msg-a1",
          role: "user",
          content: "怎么判断自己真的理解了注意力机制，而不是只记住了公式？",
          createdAt: isoAt(addDays(today, -2), 19),
        },
        assistantMessage(
          "可以试着不看公式，用一个很小的序列手算每一步的 Q、K、V 和权重，再解释每个形状为什么变化。能独立复述因果链，通常比记住结论更接近理解。",
          addDays(today, -2),
          "demo-msg-a2",
        ),
      ],
    },
    {
      id: "demo-session-experiment",
      title: "下周实验怎么安排",
      review: false,
      saved: false,
      createdAt: isoAt(addDays(today, -4), 16),
      updatedAt: isoAt(addDays(today, -4), 17),
      messages: [
        {
          id: "demo-msg-e1",
          role: "user",
          content: "下周想同时做消融和补充实验，会不会太赶？",
          createdAt: isoAt(addDays(today, -4), 16),
        },
        assistantMessage(
          "同时铺开两组任务容易让变量互相影响。可以先把补充实验限定为最小可验证版本，确认基线不再变化后，再展开完整消融。",
          addDays(today, -4),
          "demo-msg-e2",
        ),
      ],
    },
    {
      id: "demo-session-transformer",
      title: "Transformer 阅读笔记",
      review: false,
      saved: false,
      createdAt: isoAt(addDays(today, -7), 20),
      updatedAt: isoAt(addDays(today, -7), 21),
      messages: [
        {
          id: "demo-msg-t1",
          role: "user",
          content: "位置编码为什么用正弦和余弦，而不是直接拼接一个位置编号？",
          createdAt: isoAt(addDays(today, -7), 20),
        },
        assistantMessage(
          "正弦和余弦给模型提供了连续、可外推的位置信号，也让不同维度共享固定的几何结构；直接拼接整数编号则很难表达相对距离。可以先从‘相对位置能否由线性变换得到’这个角度继续查。",
          addDays(today, -7),
          "demo-msg-t2",
        ),
      ],
    },
  ];

  return {
    today: dateKey(today),
    timezone: resolveTimezone(),
    profile: {
      id: "local-demo-user",
      name: "我的成长空间",
      timezone: resolveTimezone(),
    },
    cards,
    sessions,
  };
}

export function demoReviewPrompt(todayKey: string): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role: "assistant",
    content: `开始今天的复盘吧（${formatChineseDate(new Date(`${todayKey}T12:00:00`))}）。今天学习、科研或生活上做了什么？挑一两件最想记录的说就好，如果有笔记、实验结果或遇到的卡点，也可以一起告诉我。`,
    createdAt: new Date().toISOString(),
  };
}

export function demoReply(input: string, review: boolean, reviewMessageCount: number): string {
  const trimmed = input.trim();
  if (!review) {
    if (/注意力|transformer|模型|公式/i.test(trimmed)) {
      return "如果想把这个问题真正收进自己的理解，可以试着找一个最小例子复述因果链。需要的话，我们也可以从今天的实际进展开始记录，让讨论落到一张卡片上。";
    }
    return "我在。这里可以先随意聊聊，也可以点「开启今日复盘」，把今天的学习、科研或生活整理成一张卡片。";
  }

  if (reviewMessageCount <= 1) {
    return "收到。这里面有没有一项可以具体说说的成果，比如完成的题目、跑出来的结果、解决的一个问题？也请说说过程中哪里最花时间。";
  }
  if (reviewMessageCount === 2) {
    return "这条也记下了。今天还有没有想补充的卡点、收获，或者明天最想接着推进的一步？";
  }
  return "信息已经比较完整了。需要继续补充也可以，准备好后点「结束并生成日报」，我会把今天的线索整理成一张卡片。";
}

export function demoBuildCard(
  session: ReviewSession,
  todayKey: string,
): DailyCard {
  const reviewTexts = session.messages
    .filter((message) => message.role === "user")
    .map((message) => message.content.trim())
    .filter(Boolean);

  if (!reviewTexts.length) throw new Error("先写下一条今天的进展。");

  const joined = reviewTexts.join("；");
  const chars = reviewTexts.join("").length;
  const score = Math.min(9.2, 6.8 + Math.min(2.2, chars / 90));
  const grade = gradeDefinition(score);
  const rawTitle = reviewTexts[0]
    .replace(/^[，。！？、\s]+/, "")
    .split(/[，。！？；\n]/)[0]
    .trim();
  const title = (rawTitle || "今天的进展").slice(0, 22);
  const summary =
    reviewTexts.length > 1
      ? `${reviewTexts[0].slice(0, 78)}${reviewTexts[0].length > 78 ? "…" : ""} 另外，${reviewTexts[reviewTexts.length - 1].slice(0, 62)}`
      : reviewTexts[0].slice(0, 130);

  return {
    id: `demo-card-${todayKey}`,
    date: todayKey,
    title,
    summary,
    score: Number(score.toFixed(1)),
    aiComment: `今天的记录落在「${grade.label}」这一档。${chars > 90 ? "你不仅说了做了什么，也提到了过程中的判断，这种线索比单纯的完成清单更有价值。" : "信息已经足够形成一条可回看的线索，补充一点具体证据会让它更扎实。"}`,
    entryMethod: "ai",
    sourceSessionId: session.id,
    edited: false,
    updatedAt: new Date().toISOString(),
  };
}

export function demoFinishMessage(card: DailyCard): string {
  return `今日复盘已整理到 ${formatChineseDate(new Date(`${card.date}T12:00:00`))} 的卡片，评分 ${formatScore(card.score)}。你可以在月历里继续查看或编辑。`;
}