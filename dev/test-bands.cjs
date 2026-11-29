/**
 * test-bands.cjs —— 验证长度边界公式与边界复核。
 *
 * 档位合并之后只剩一条内置规则（auto），但这个测试仍然有必要：
 * 它把「提示词里写的上限」和「引擎复核时用的上限」钉在同一套数字上。
 *
 * 覆盖：
 *   1. 上限 = max(原文长度 × 倍数, 原文长度 + 加字额度)，再被 absMax 截顶；
 *   2. 短输入必须能扩得开（加字额度占优），长输入必须被倍数收住；
 *   3. 提示词里写明的上限数字与引擎常量一致；
 *   4. 规则必须要求「补这类任务常见的坑」，且必须禁止编造具体事实。
 *
 * 第 4 条是这次改造的核心断言：一句话的输入（「要清理c盘」）能不能被补成
 * 一份能照着做的提示词，取决于提示词里有没有写「要补常见的坑」。
 */
const { pathToFileURL } = require('node:url')

const PLUGIN = process.env.DSHO_PLUGIN || require('node:path').join(__dirname, '..', 'index.js')

async function main() {
  const mod = await import(pathToFileURL(PLUGIN).href)

  // 这些是内部函数，没有导出；直接读源码里的常量做等价计算，
  // 再对导出的 STYLE_ITEMS 做校验。
  const src = require('node:fs').readFileSync(PLUGIN, 'utf8')

  const bands = {}
  const bandRe = /(\w+): \{ ratioMax: ([\d.]+), plusChars: (\d+), absMax: (\d+) \}/g
  let m
  while ((m = bandRe.exec(src)) !== null) {
    bands[m[1]] = {
      ratioMax: Number(m[2]),
      plusChars: Number(m[3]),
      absMax: Number(m[4]),
    }
  }
  console.log('bands       :', JSON.stringify(bands))
  if (Object.keys(bands).length !== 1) throw new Error('expected exactly 1 band (auto)')
  if (!bands.auto) throw new Error('the only band must be named auto')

  // 引擎里的公式：上限 = max(长度 × 倍数, 长度 + 加字额度)，再被 absMax 截顶。
  const limitFor = (styleId, len) => {
    const band = bands[styleId]
    return Math.min(band.absMax, Math.round(Math.max(len * band.ratioMax, len + band.plusChars)))
  }

  // ── 1. 长度上限 = max(倍数, 加字额度)，absMax 兜底 ──────────────────
  const cases = [
    [5, 155],      // max(11, 155) = 155  ← 一句话的输入必须能扩开
    [10, 160],     // max(22, 160) = 160
    [20, 170],     // max(44, 170) = 170
    [100, 250],    // max(220, 250) = 250  ← 加字额度仍占优
    [150, 330],    // max(330, 300) = 330  ← 倍数开始占优
    [200, 440],    // max(440, 350) = 440
    [1000, 2200],
    [1400, 3000],  // absMax 兜底（3080 → 3000）
    [5000, 3000],  // 长输入被 absMax 收住，再由 lengthLimitFor 抬回原文长度
  ]
  for (const [len, expected] of cases) {
    const got = limitFor('auto', len)
    if (got !== expected) throw new Error(`limit auto/${len}: got ${got}, want ${expected}`)
  }
  console.log('limits      : ✓', cases.length, 'cases')

  // ── 2. 短输入必须能扩开：8 个字的任务要能写到 60 字以上 ────────────
  const shortCap = limitFor('auto', 8)
  if (shortCap < 120) {
    throw new Error('short input cap too tight: ' + shortCap + ' 字，补不出做法与注意事项')
  }
  console.log('short input : ✓ 8 字输入的上限是', shortCap, '字（够写做法 + 产出 + 坑）')

  // ── 3. 每条规则都必须写明长度上限，且数字与引擎一致 ─────────────────
  for (const item of mod.STYLE_ITEMS) {
    if (!item.band) throw new Error(`style ${item.id} lacks band label`)
    if (!item.bandBadge) throw new Error(`style ${item.id} lacks band badge`)
    if (!item.summary) throw new Error(`style ${item.id} lacks summary`)
    const band = bands[item.id]
    if (band === undefined) throw new Error(`style ${item.id} has no band in STYLE_BANDS`)
    const ratio = String(band.ratioMax)
    const plus = String(band.plusChars)
    if (!item.prompt.includes(ratio)) {
      throw new Error(`style ${item.id} prompt does not mention ratio ${ratio}`)
    }
    if (!item.prompt.includes(`+ ${plus} 字`)) {
      throw new Error(`style ${item.id} prompt does not mention + ${plus} 字`)
    }
    if (!item.prompt.includes('长度上限')) {
      throw new Error(`style ${item.id} prompt lacks 长度上限 section`)
    }
    if (!item.prompt.includes('DSH 场景约定')) throw new Error(`style ${item.id} lacks DSH scene`)
    if (!item.prompt.includes('公共规则')) throw new Error(`style ${item.id} lacks COMMON`)
    if (!item.band.includes(ratio) || !item.band.includes(`+ ${plus} 字`)) {
      throw new Error(`style ${item.id} band label does not match engine constants: ${item.band}`)
    }
  }
  console.log('prompts     : ✓ each states its own length bound + DSH scene + COMMON')

  // ── 4. 规则语义：必须要求补「坑」，必须禁止编造事实 ─────────────────
  const prompt = mod.STYLE_ITEMS[0].prompt

  if (!prompt.includes('坑')) throw new Error('rule must ask for 这类任务常见的坑')
  if (!prompt.includes('常常') && !prompt.includes('常见的注意事项') && !prompt.includes('不可逆')) {
    throw new Error('rule must say what the 坑 are (不可逆 / 常见的注意事项)')
  }
  if (!prompt.includes('不能编造') && !prompt.includes('不编造') && !prompt.includes('不得编造')) {
    throw new Error('rule must forbid fabricating concrete facts')
  }
  // 原样退回必须被明令禁止 —— 这是「输出原话」的直接对策。
  if (!prompt.includes('原样退') && !prompt.includes('原样返回')) {
    throw new Error('rule must forbid returning the input unchanged')
  }
  if (!prompt.includes('清理c盘')) {
    throw new Error('rule must keep the 清理c盘 worked example')
  }
  console.log('semantics   : ✓ 要求补常见的坑 / 禁止编造事实 / 禁止原样退回 / 带正例')

  // ── 5. 档位只剩一个：内置规则 + 自定义，不许再冒出别的预设 ───────────
  const ids = mod.STYLE_ITEMS.map((s) => s.id)
  if (ids.join(',') !== 'auto') throw new Error('STYLE_ITEMS must contain exactly auto, got ' + ids.join(','))
  console.log('tiers       : ✓ 只有 auto（自定义由 customPrompt 承担，不进 STYLE_ITEMS）')

  console.log('\nBAND LOGIC TEST PASSED')
}

main().catch((err) => { console.error('FAILED:', err); process.exit(1) })
