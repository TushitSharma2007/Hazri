// Tailwind v4 writes CSS for browsers from 2023. Android 5 stops at Chrome 95 and Android 6 at
// Chrome 106, so this rewrites what those cannot read. Together with build.target (vite.config)
// and src/polyfills.ts it lets Hazri run on Chrome 66 and newer.
import cascadeLayers from '@csstools/postcss-cascade-layers';
import type { AcceptedPlugin, Declaration, Plugin } from 'postcss';

const BOXES: Record<string, [string, string]> = {
  'inset-inline': ['left', 'right'],
  'inset-block': ['top', 'bottom'],
  'padding-inline': ['padding-left', 'padding-right'],
  'padding-block': ['padding-top', 'padding-bottom'],
  'margin-inline': ['margin-left', 'margin-right'],
  'margin-block': ['margin-top', 'margin-bottom'],
};

/** Splits "a b" on spaces that are outside brackets: "0 calc(1px + 2px)" is two values. */
function values(text: string): string[] {
  return text.match(/(?:[^\s()]+|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/g) ?? [text];
}

const rewrite: Plugin = {
  postcssPlugin: 'hazri-old-phones',
  Once(root) {
    // Tailwind's variable defaults sit behind a test that only Safari and Firefox pass; browsers
    // without @property need them too, or every transform, shadow and border is dropped.
    root.walkAtRules('supports', (rule) => {
      if (rule.params.includes('-moz-orient') && rule.nodes) rule.replaceWith(rule.nodes);
    });
    root.walkRules((rule) => {
      // :where() and :is() (Chrome 88): one unknown selector drops the whole rule.
      let selector = rule.selector;
      for (let before = ''; before !== selector; ) {
        before = selector;
        selector = selector.replace(/:(?:where|is)\(((?:[^(),]|\([^()]*\))*)\)/g, '$1');
      }
      if (selector !== rule.selector) rule.selector = selector;
    });
    root.walkDecls((decl: Declaration) => {
      const box = BOXES[decl.prop];
      if (box) {
        const [start = decl.value, end = start] = values(decl.value);
        decl.cloneBefore({ prop: box[0], value: start });
        decl.replaceWith(decl.clone({ prop: box[1], value: end }));
      } else if (decl.prop === 'inset') {
        const [top = '0', right = top, bottom = top, left = right] = values(decl.value);
        decl.cloneBefore({ prop: 'top', value: top });
        decl.cloneBefore({ prop: 'right', value: right });
        decl.cloneBefore({ prop: 'bottom', value: bottom });
        decl.replaceWith(decl.clone({ prop: 'left', value: left }));
      } else if (decl.prop === 'translate' && decl.value !== 'none') {
        // `translate:` is Chrome 104; transform works everywhere.
        decl.replaceWith(decl.clone({ prop: 'transform', value: `translate(${values(decl.value).slice(0, 2).join(', ')})` }));
      } else if (decl.value.includes('dvh')) {
        // dvh is Chrome 108: plain vh first, dvh wins where it is known.
        decl.cloneBefore({ value: decl.value.replaceAll('dvh', 'vh') });
      }
    });
  },
};

export const oldPhones: AcceptedPlugin[] = [rewrite, cascadeLayers() as AcceptedPlugin];
