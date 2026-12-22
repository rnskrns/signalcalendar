const colorCanvas = document.createElement('canvas');
const colorContext = colorCanvas.getContext('2d');

function normalizeColor(value) {
    if (!value) return '';
    value = value.trim();
    if (/^(inherit|initial|unset|currentcolor|revert)/i.test(value)) return '';
    if (/^light-dark\(/i.test(value) && value.endsWith(')')) {
        const inner = value.slice(value.indexOf('(') + 1, -1);
        let depth = 0;
        let separator = -1;
        for (let index = 0; index < inner.length; index++) {
            if (inner[index] === '(') depth++;
            else if (inner[index] === ')') depth--;
            else if (inner[index] === ',' && depth === 0) {
                separator = index;
                break;
            }
        }
        if (separator < 0) return '';
        const light = normalizeColor(inner.slice(0, separator));
        const dark = normalizeColor(inner.slice(separator + 1));
        return light && dark ? (light === dark ? light : `light-dark(${light}, ${dark})`) : '';
    }
    if (!CSS.supports('color', value)) return '';
    colorContext.fillStyle = '#010203';
    colorContext.fillStyle = value;
    const first = colorContext.fillStyle;
    colorContext.fillStyle = '#fefdfc';
    colorContext.fillStyle = value;
    if (first !== colorContext.fillStyle) return '';
    const normalized = first.toLowerCase();
    if (normalized === 'transparent' || /^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(normalized) || /^#[0-9a-f]{6}00$/.test(normalized)) return '';
    return normalized;
}

export function stripPartDividerFootnotes(text) {
    return String(text || '').replace(/\[\d+\]/g, '');
}

export function parsePartDividerClipboard(html, plain) {
    if (!html) return stripPartDividerFootnotes(plain).replace(/\r\n/g, '\n').split('\n').map(text => [{ text, color: '' }]);
    const documentFragment = new DOMParser().parseFromString(html, 'text/html');
    const lines = [[]];
    const blockTags = new Set(['DIV', 'P', 'TR', 'LI', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE']);
    function boundary() {
        if (lines.at(-1).some(run => run.text.trim())) lines.push([]);
    }
    function append(text, color) {
        text = stripPartDividerFootnotes(text);
        if (!text) return;
        const line = lines.at(-1);
        const previous = line.at(-1);
        if (previous && previous.color === color) previous.text += text;
        else line.push({ text, color });
    }
    function walk(node, inherited) {
        if (node.nodeType === 3) {
            if (node.nodeValue.trim() || !/[\r\n]/.test(node.nodeValue)) append(node.nodeValue.replace(/\r?\n/g, ' '), inherited);
            return;
        }
        if (node.nodeType !== 1 || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'IMG', 'IFRAME', 'OBJECT'].includes(node.tagName)) return;
        const href = node.getAttribute('href') || '';
        if (node.tagName === 'A' && (/(?:#|%23)(?:r?fn|footnote)-/i.test(href) || /^\[\d+\]$/.test(node.textContent.trim()))) return;
        if (node.tagName === 'SUP' && /^\[?\d+\]?$/.test(node.textContent.trim())) return;
        if (node.tagName === 'BR') {
            lines.push([]);
            return;
        }
        const block = blockTags.has(node.tagName);
        if (block) boundary();
        const color = normalizeColor(node.style.getPropertyValue('-webkit-text-fill-color')) || normalizeColor(node.style.color || node.getAttribute('color')) || inherited;
        for (const child of node.childNodes) walk(child, color);
        if (block) boundary();
    }
    walk(documentFragment.body, '');
    while (lines.length && !lines.at(-1).some(run => run.text.trim())) lines.pop();
    return lines;
}

export function partDividerClipboardText(lines) {
    return lines.map(line => line.map(run => run.text).join('')).join('\n');
}

export function partDividerColorRules(lines) {
    const colors = new Map();
    for (const run of lines.flat()) {
        const name = run.text.trim();
        if (!name) continue;
        const previous = colors.get(run.color);
        if (previous && previous !== name) throw new Error('동일한 색상에 여러 멤버가 있습니다.');
        colors.set(run.color, name);
    }
    if (colors.size < 2 || ![...colors.keys()].some(Boolean)) throw new Error('멤버별 색상 정보를 찾지 못했습니다.');
    return [...colors].map(([color, name]) => ({ color, name }));
}

export function partDividerColorParts(lines, rules) {
    const names = new Map(rules.map(rule => [rule.color, rule.name]));
    const aliases = new Map();
    const variants = color => color.startsWith('light-dark(') ? color.slice(11, -1).split(', ') : [color];
    for (const rule of rules) {
        for (const color of variants(rule.color)) {
            if (!aliases.has(color)) aliases.set(color, new Set());
            aliases.get(color).add(rule.name);
        }
    }
    function resolveName(color) {
        if (names.has(color)) return names.get(color);
        const candidates = new Set(variants(color).flatMap(value => [...(aliases.get(value) || [])]));
        if (candidates.size === 1) return [...candidates][0];
        return null;
    }
    const parts = [];
    for (const line of lines) {
        let first = true;
        for (const run of line) {
            if (!run.text.trim()) continue;
            const name = resolveName(run.color);
            if (!name) throw new Error('규칙과 일치하지 않는 가사 색상: ' + (run.color || '색상 없음'));
            const previous = parts.at(-1);
            if (previous && previous.name === name) previous.text += (first ? '\n' : '') + run.text;
            else parts.push({ name, text: run.text });
            first = false;
        }
    }
    return parts.map(part => ({ ...part, text: part.text.trim() })).filter(part => part.text);
}
