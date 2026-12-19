// Keep the frozen OCR entry point intact. Unknown messages pass through unchanged.
const hints = new Map([
  ['加载中文检测与识别模型，所有资源仅请求同源…', [
    '正在为你准备识别工具…',
    '首次加载可能需要一点时间…',
    '准备好后，就可以识别营养表了…',
  ]],
  ['浏览器内识别中，图片未上传…', [
    '正在本机识别营养表…',
    '正在读取营养数值和单位…',
    '识别完成后，结果会自动显示…',
  ]],
]);

const status = document.getElementById('status');
let timers = [];
function stopHints() {
  timers.forEach(id => clearTimeout(id));
  timers = [];
}

// app.js replaces the text node on every status change. Updating only its
// data keeps hints out of the observer and cannot overwrite a later result.
new MutationObserver(() => {
  stopHints();
  const messages = hints.get(status.textContent);
  if (!messages) return;
  const node = status.firstChild;
  node.data = messages[0];
  timers = messages.slice(1).map((text, i) =>
    setTimeout(() => { node.data = text; }, (i + 1) * 3000)
  );
}).observe(status, { childList: true });

document.getElementById('cancel').addEventListener('click', () => {
  stopHints();
  status.textContent = '正在取消…';
}, { capture: true });
