/**
 * 站内「称呼/昵称」的浏览器记忆与随机生成。
 *
 * 上一次使用的称呼保存在 localStorage，各表单初始化时读回，
 * 提交成功后写回；也可以一键随机生成一个匿名称呼并保存。
 */

const STORAGE_KEY = "hackhtu:nickname";

const ADJECTIVES = [
  "快乐的",
  "神秘的",
  "爱吃瓜的",
  "打瞌睡的",
  "好奇的",
  "飞快的",
  "爱学习的",
  "温柔的",
  "蹦蹦跳跳的",
  "爱运动的",
  "安静的",
  "热心肠的",
  "熬夜的",
  "赶due的",
  "图书馆里的",
];

const NOUNS = [
  "水豚",
  "柴犬",
  "猫头鹰",
  "小海豚",
  "企鹅",
  "兔子",
  "柯基",
  "小鹿",
  "松鼠",
  "浣熊",
  "刺猬",
  "海豹",
  "橘猫",
  "大鹅",
  "仓鼠",
];

/** 读取上一次使用的称呼，没有则返回空字符串。 */
export const loadNickname = (): string => {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
};

/** 提交成功后调用：非空时保存，供下次表单自动填充。 */
export const saveNickname = (value: string): void => {
  const trimmed = value.trim();

  if (trimmed === "") {
    return;
  }

  try {
    localStorage.setItem(STORAGE_KEY, trimmed);
  } catch {
    // 隐私模式下写入失败就跳过，不影响使用。
  }
};

/** 随机生成一个匿名称呼，如「快乐的柴犬042」。 */
export const randomNickname = (): string => {
  const adjective = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const serial = String(Math.floor(Math.random() * 100)).padStart(2, "0");

  return `${adjective}${noun}${serial}`;
};
