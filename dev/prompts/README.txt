本模板的文件角色与组装方式

1. 文件角色分三层：
   - auto.txt：内置改写规则。只有这一份 —— 早先的 brief/balanced/detailed 三档
     已经合并：让用户选力度，等于让他替「模型会怎么判」做决定，而实测默认值
     恰好是最克制的那一档，结果就是「点了优化，拿回自己的原话」。
   - shared-scene.txt：DSH 场景约定，任何输入都带。
   - shared-common.txt：公共规则，任何输入都带。
2. 组装顺序固定：auto.txt + shared-scene.txt + shared-common.txt = effective-auto.txt。
   effective-auto.txt 是给模型用的成品。修改了任何源文件后，必须用
   `npm run prompts:dump` 重新拼装出 effective 文件（源文件是导出物，
   真相在 index.js；要改提示词就改 index.js，再 dump）。
3. 优先级链（冲突时按此取舍）：公共规则 > 改写规则 > 场景约定。
4. tiers.json 是元数据（供选择器或加载器读取），band 字段与规则里的长度公式
   保持一致；改了长度公式要同步改这里。
5. shared-scene.txt 里有两个 {{...}} 占位符，**运行时由代码填**，不要在文件里写死值：
   - {{workspace}}：这次请求所在会话的工作区绝对路径。拿不到时整行会被删掉（宁可不说，不能说错）。
   - {{environment}}：本机操作系统与终端，由 index.js 的 describeEnvironment() 按 process.platform 生成。
   要改这两个值不在 prompts 里改，改代码；文件里只保留占位符。
6. 长度一律按字符数计（中文、英文、标点都算一个字符），不含首尾空白。
7. 改完提示词的验证顺序：`npm run prompts:apply`（把 txt 写回 index.js）→
   `npm run prompts:dump`（重新导出）→ `npm run check` → `npm test`。
   只走前两步不跑测试，等于没验证。
