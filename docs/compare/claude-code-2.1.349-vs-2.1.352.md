# Claude Code 2.1.349 与 2.1.352 对比

[English](#english) · 测试日期 2026-12-22 · [全部数字](claude-code-2.1.349-vs-2.1.352.json)

**结论：在 Linux 命令行上，没有测到会让上下文变大的客户端改动。** 同样的命令，两个版本送回模型的内容逐字相同。每次会话开头的固定文字多了 298 个字符，约 0.6%。

这不能说明额度变快是错觉，只能说明在这次测到的范围里，原因不在客户端。

## 为什么测这两个版本

Claude Code 的 [issue #118276](https://github.com/anthropics/claude-code/issues/118276) 报告，从 2.1.351 起上下文增长约为之前的 3 倍，2.1.352 也一样，2.1.349 正常。测试当天 npm 的 `stable` 标签正是 2.1.352。为了找出改动出现在哪一版，另外加测了 2.1.350、2.1.351 和 2.1.354。

## 结果

| 检查 | 2.1.349 | 2.1.350 | 2.1.351 | 2.1.352 | 2.1.354 |
|---|---:|---:|---:|---:|---:|
| 4 条短命令的结果 | 基准 | 相同 | 相同 | 相同 | 相同 |
| 6 个文件的读取结果 | 基准 | 相同 | 相同 | 相同 | 相同 |
| 100 秒慢命令及其后一条的结果 | 基准 | 相同 | 相同 | 相同 | 相同 |
| 会话中自动插入的提醒 | 4 条 | 相同 | 相同 | 相同 | 相同 |
| hook 触发的次数和顺序 | 基准 | 相同 | 相同 | 相同 | 相同 |
| 会话日志的字段 | 基准 | 相同 | 相同 | 相同 | 相同 |
| 系统提示词（字符） | 5,947 | 5,947 | 5,947 | 5,947 | 5,947 |
| 工具说明（字符） | 31,335 | 31,335 | 31,335 | 31,330 | 31,330 |
| 开场消息（字符） | 9,816 | 9,816 | 9,816 | 10,119 | 10,047 |

“相同”指归一化后的内容哈希一致。归一化只去掉每次运行都会变的会话编号、临时文件名和版本号。日志字段不含工具定义里的字段。

## 2.1.352 改了什么

2.1.350 和 2.1.351 在这些检查里与 2.1.349 没有差别。下面的改动都从 2.1.352 开始：

- **Read 的说明：** 原来说默认读 2,000 行，现在说按 25,000 token 分页。实际行为没变，2.1.349 读 6,000 行的短行文件时也是整个返回。
- **读中等大小的文件前少一次 token 计数：** 3,000 行、约 4.3 万字符的那个文件，2.1.351 及以前会先请求计数，2.1.352 不再请求。返回内容相同。
- **ReportFindings** 多了一个可选字段，**ScheduleWakeup** 的说明变短，两个内置技能的介绍变长。

说明文字变了，模型可能因此选择不同的读法。这次用的是固定脚本，测不出这种影响。

## 没有覆盖的情况

- **真实模型。** 模拟接口按脚本回复。模型是否选择了输出更多的命令，这里看不到。
- **服务端下发的设置。** 测试环境断网，客户端拿不到远程开关或提醒。同一版本前后行为不同的报告（[#112194](https://github.com/anthropics/claude-code/issues/112194)、[#117998](https://github.com/anthropics/claude-code/issues/117998)）也指向客户端版本以外的原因。
- **其他运行方式。** 只测了 Linux x64 的 `-p` 模式。交互界面、自动模式、子 agent、VS Code 扩展、macOS 和 Windows 都没测。
- **token 数是粗估。** 模拟接口按字符估算，不是真实分词，所以分页位置和真实使用会有出入。

## 怎么重跑

需要 Linux、root、Bun、`unshare` 和 `ip`（iproute2）。客户端用 npm 上的官方包。

```sh
work=$HOME/cc-compare   # 不能放在 /tmp 下，运行时 /tmp 会被替换
mkdir -p "$work/2.1.352"
(cd "$work/2.1.352" && npm pack @anthropic-ai/claude-code-linux-x64@2.1.352 && tar xzf ./*.tgz)

src/compare/run-one.sh "$work/2.1.352/package/claude" base "$work/raw/2.1.352/base-1"
src/compare/run-one.sh "$work/2.1.352/package/claude" slow "$work/raw/2.1.352/slow-1"
bun src/compare/summarize.ts "$work/raw" > "$work/result.json"
```

每个版本的常规检查跑 3 遍，慢命令跑 2 遍，同一版本各遍的结果一致。运行在没有外网的网络命名空间里，不用账号，密钥是假的，只允许执行脚本里写明的命令。

`raw` 目录含客户端的提示词原文，不要提交。`summarize.ts` 只输出长度、名称和哈希。

---

## English

**On the Linux command line, we measured no client change that would make the context larger.** The same commands sent back exactly the same text to the model in both versions. The fixed text at the start of a session grew by 298 characters, about 0.6%.

This does not show that faster usage is imagined. It shows that, within what we tested, the client is not the cause.

**Why these versions.** [Issue #118276](https://github.com/anthropics/claude-code/issues/118276) reports about three times the context growth since 2.1.351, also on 2.1.352, with 2.1.349 normal. On the day of the test, npm's `stable` tag was 2.1.352. We added 2.1.350, 2.1.351 and 2.1.354 to see where changes began.

**Same in all five versions:** the results of 4 short commands, 6 file reads, a 100-second command and the one after it; the four reminders the client added; the order and number of hook events; the session log fields.

**New in 2.1.352** (2.1.350 and 2.1.351 matched 2.1.349):

- The Read tool now describes its limit as 25,000 tokens a page instead of 2,000 lines. The results did not change: 2.1.349 already returned a whole file of 6,000 short lines.
- The client no longer asks the API to count tokens before returning a file of about 43,000 characters. The returned text is the same.
- ReportFindings has one more optional field, ScheduleWakeup has a shorter description, and two built-in skills have longer ones.

New wording may lead a model to read differently. A fixed script cannot show that.

**Not covered:** a real model and the commands it picks; settings or reminders sent by the server, since the test has no network; interactive and auto mode, subagents, the VS Code extension, macOS and Windows. Token counts are rough estimates.

The commands under “怎么重跑” reproduce the run. Each version ran the regular checks three times and the slow command twice, with the same result every time.
