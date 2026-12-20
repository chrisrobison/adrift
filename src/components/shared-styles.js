/**
 * Shared constructable stylesheet adopted by all Shadow DOM UI components.
 */

const SHARED_CSS = `
*{box-sizing:border-box;min-width:0}
:host{
  color:var(--ink,#eef6f8);
  font:15px/1.45 Manrope,system-ui,-apple-system,"Segoe UI",sans-serif;
  -webkit-user-select:none;
  user-select:none;
}
[hidden]{display:none!important}
button,select,input{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.glass{background:var(--glass);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid var(--line)}
.btn{min-height:44px;padding:8px 16px;border-radius:999px;border:1px solid var(--line);background:rgba(255,255,255,.07);font-weight:600}
.btn:hover{background:rgba(255,255,255,.15)}
.btn.pri{background:var(--acc);border-color:var(--acc);color:#230804}
.btn[disabled]{opacity:.38;cursor:not-allowed}
kbd{font:700 12px Manrope,system-ui;opacity:.65;margin-left:6px}
.sheet{position:fixed;inset:0;display:grid;place-items:center;padding:16px;background:rgba(2,10,14,.4);z-index:5}
.card{width:min(880px,100%);max-height:calc(100dvh - 32px);overflow:auto;border-radius:20px;padding:18px 20px 22px;overscroll-behavior:contain}
.card header{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:6px}
.card h2{margin:0;font-size:30px;line-height:1.1}
.card h3{margin:16px 0 6px;font-size:15px;color:var(--dim)}
.card p{margin:4px 0 8px;max-width:68ch}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:0 28px}
.it{display:grid;grid-template-columns:12px minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)}
.it small{display:block;color:var(--dim);font-size:13px;line-height:1.35}
.it .btn{min-height:38px;padding:4px 14px}
.sw{width:12px;height:12px;border-radius:4px}
.need{font-size:13px;color:var(--dim)}
.need b{font-weight:700}.need .ok{color:#9fe39a}.need .no{color:var(--acc)}
.empty{color:var(--dim);padding:10px 0}
.paper{margin:14px 0 10px;padding:14px 16px;border-radius:10px;background:#e9e1cc;color:#2a2218;font:500 15px/1.55 Georgia,"Times New Roman",serif}
.lead{font-weight:600;color:#ffd9a8}
.lead::before{content:"\\2192  "}
.jc{padding:12px 0 14px;border-bottom:1px solid var(--line)}
.jc h3{margin:0 0 2px;color:var(--ink);font-size:17px}
.jc .paper{margin:8px 0 6px;font-size:14px}
.jc .lead{margin:0;font-size:14px}
h1{font-size:clamp(40px,7vw,52px);line-height:1.05;margin:0 0 12px;letter-spacing:-.01em}
.story p{font-size:16px;line-height:1.55}
.keys{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 14px;font-size:14px;color:var(--dim);margin:6px 0 12px}
.keys b{color:var(--ink)}
.row{display:flex;gap:10px;flex-wrap:wrap}
@media (max-width:760px){kbd{display:none}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;

const supportsAdopted = typeof CSSStyleSheet !== 'undefined' && 'replaceSync' in CSSStyleSheet.prototype;

export const baseSheet = supportsAdopted ? (() => {
  const s = new CSSStyleSheet();
  s.replaceSync(SHARED_CSS);
  return s;
})() : null;

export function adoptStyles(shadow, extraCss = '') {
  if (supportsAdopted && 'adoptedStyleSheets' in shadow) {
    if (extraCss) {
      const s = new CSSStyleSheet();
      s.replaceSync(extraCss);
      shadow.adoptedStyleSheets = [baseSheet, s];
    } else {
      shadow.adoptedStyleSheets = [baseSheet];
    }
  } else {
    const style = document.createElement('style');
    style.textContent = SHARED_CSS + '\n' + extraCss;
    shadow.prepend(style);
  }
}

export const swatch = c => `<span class="sw" style="background:${c}"></span>`;
