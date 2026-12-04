/*!
 * scripts/math-guard.js —— 让 kramed 不要碰数学公式
 *
 * 背景：本站用 hexo-renderer-kramed（marked 的 fork）渲染 markdown。它在处理
 * `$...$` 时按 markdown 规则先跑强调解析，于是成对的下划线被当成斜体标记：
 *   $v_{id}^{k}=\omega v_{id}^{k-1}$  →  $v<em>{id}^{k}=\omega v</em>...
 * 下划线被吃掉，MathJax 拿到的已经不是公式，页面上就显示成残缺的文本。
 *
 * 做法：markdown 渲染前把公式换成占位符，渲染后再原样换回来。
 * 公式内容一个字都不改，只是让 kramed 看不见它们。
 * 前置条件：Butterfly 的 math.use 为 mathjax（inlineMath 含 $...$）。
 */
'use strict';

const OPEN = '\uE000';
const CLOSE = '\uE001';
const DOLLAR = '\uE002';   // 代码里的字面 $

const stashMath = (text, math) => {
  // 1) 块级公式 $$...$$（可跨行）
  let out = text.replace(/\$\$[\s\S]+?\$\$/g, (m) => OPEN + 'M' + (math.push(m) - 1) + CLOSE);
  // 2) 行内公式 $...$：不跨行、首尾都不许是空格、避开 \$ 转义
  out = out.replace(/(?<![\\$])\$(?![\s$])([^\n$]*?[^\s$])(?<![\\$])\$/g,
    (m) => OPEN + 'M' + (math.push(m) - 1) + CLOSE);
  return out;
};

const shape = (text, math) => {
  const fences = [];
  const codes = [];
  // 代码围栏整体暂存，内部一切按字面量处理
  let out = text.replace(/(^|\n)([ \t]*)(```|~~~)[\s\S]*?\n\2\3/g, (m) => {
    fences.push(m);
    return OPEN + 'F' + (fences.length - 1) + CLOSE;
  });
  // 行内代码同样暂存；里面的 $ 换成哨兵，等 markdown 跑完再变回 $
  out = out.replace(/`[^`\n]*`/g, (m) => {
    codes.push(m.replace(/\$/g, DOLLAR));
    return OPEN + 'C' + (codes.length - 1) + CLOSE;
  });
  out = stashMath(out, math);
  // 代码要照常交给 markdown 渲染，只把公式留着占位
  out = out.replace(new RegExp(OPEN + 'F(\\d+)' + CLOSE, 'g'), (m, i) => fences[+i]);
  out = out.replace(new RegExp(OPEN + 'C(\\d+)' + CLOSE, 'g'), (m, i) => codes[+i]);
  return out;
};

// 公式是原样塞回 HTML 文本节点的，< > & 必须转义，否则 `trial<limit` 这种会被浏览器
// 当成标签开始而吞掉后面的内容；MathJax 读的是 textContent，转义后拿到的仍是原字符。
const escapeHtml = (s) => s
  .replace(/&(?!(?:amp|lt|gt|quot|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

const restore = (text, math) => text
  .replace(new RegExp(OPEN + 'M(\\d+)' + CLOSE, 'g'), (m, i) => (math[+i] === undefined ? m : escapeHtml(math[+i])))
  .replace(new RegExp(DOLLAR, 'g'), '$');

module.exports = { shape, restore };

if (typeof hexo !== 'undefined' && hexo.extend && hexo.extend.filter) {
  hexo.extend.filter.register('before_post_render', function (data) {
    if (!data || typeof data.content !== 'string' || data.content.indexOf('$') === -1) return data;
    const math = [];
    data.content = shape(data.content, math);
    data.__mathStore = math;
    return data;
  }, 9);

  hexo.extend.filter.register('after_post_render', function (data) {
    if (!data || typeof data.content !== 'string') return data;
    const math = data.__mathStore;
    data.content = restore(data.content, math && math.length ? math : []);
    delete data.__mathStore;
    return data;
  }, 10);
}
