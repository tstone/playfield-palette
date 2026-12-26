// Deals a palette: a set of elements plus rules that apply to them.
const KINDS = ['relationship', 'multiple', 'modifier', 'playfield', 'ban'];
const KIND_WEIGHT = { relationship: 1, multiple: 0.4, modifier: 1, playfield: 0.5, ban: 0.8 };
const RULE_COUNTS = [{ count: 1, weight: 1 }, { count: 2, weight: 2 }, { count: 3, weight: 2 }];
const MAX_PER_CATEGORY = 2;
const HEAT_SPREAD = 25; // larger = more elements from the far side of the slider

export const shortName = el => {
  if (el.short) return el.short;
  const n = el.name.replace(/\s*\(.*?\)/g, '');
  return n[0].toLowerCase() + n.slice(1);
};

export const pluralName = el => el.plural || shortName(el) + 's';

const pick = list => list[Math.floor(Math.random() * list.length)];

function weightedPick(list, weightOf) {
  const weights = list.map(weightOf);
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) if ((roll -= weights[i]) <= 0) return list[i];
  return list[list.length - 1];
}

const ruleText = (rule, a, b, side) => (rule.textFor?.[a?.id] ?? rule.text)
  .replace('{as}', () => pluralName(a)).replace('{a}', () => shortName(a)).replace('{b}', () => shortName(b)).replace('{side}', side);

const isRare = el => el.rarity === 'rare' || el.rarity === 'super-rare';

// options: heat 0-100, weirdness 0-100, size, lockedItems [element ids], lockedRules [rules from an earlier deal],
// avoidItems [element ids], avoidRules [rule ids], ruleCount (default: random)
export function deal(elementData, ruleData, { heat, weirdness, size, lockedItems = [], lockedRules = [], avoidItems = [], avoidRules = [], ruleCount = weightedPick(RULE_COUNTS, c => c.weight).count }) {
  const { elements, conflicts } = elementData;
  const expand = selectors => new Set((selectors || []).flatMap(s => ruleData.groups[s] || [s]));
  const ruleById = id => ruleData.rules.find(r => r.id === id);
  const w = weirdness / 100;
  const rarityWeight = { common: 3 - 2 * w, uncommon: 2, rare: 0.1 + 1.6 * w * w, 'super-rare': 0.01 + 0.5 * w * w };

  // --- elements ---
  const items = elements.filter(e => lockedItems.includes(e.id));
  const banned = new Set([...avoidItems, ...lockedRules.flatMap(r => [...expand(ruleById(r.id).excludes)])]);
  const rareLimit = Math.round(w * size);
  while (items.length < size) {
    const clashes = e => conflicts.some(set => set.includes(e.id) && items.some(i => set.includes(i.id)));
    const options = elements.filter(e =>
      !items.includes(e) && !banned.has(e.id) && !clashes(e) &&
      items.filter(i => i.category === e.category).length < MAX_PER_CATEGORY &&
      (!isRare(e) || items.filter(isRare).length < rareLimit) &&
      (e.rarity !== 'super-rare' || !items.some(i => i.rarity === 'super-rare')));
    if (!options.length) break;
    items.push(weightedPick(options, e =>
      rarityWeight[e.rarity] * (e.weight ?? 1) * Math.exp(-(((e.heat - heat) / HEAT_SPREAD) ** 2))));
  }

  // --- rules ---
  const rules = [...lockedRules];
  const inPalette = selectors => { const ids = expand(selectors); return items.filter(i => ids.has(i.id)); };
  const matching = (selectors, exceptions) => { const not = expand(exceptions); return inPalette(selectors).filter(i => !not.has(i.id)); };
  const timesUsed = el => rules.filter(r => r.uses.includes(el.id)).length;
  const conflictsWithDealt = rule => rules.some(r =>
    (rule.conflicts || []).includes(r.id) || (ruleById(r.id).conflicts || []).includes(rule.id));

  const targetsFor = rule => {
    if (rule.kind === 'playfield' || rule.kind === 'ban') return [[]];
    if (rule.kind !== 'relationship') return matching(rule.appliesTo, rule.not).map(a => [a]);
    const bs = matching(rule.b, rule.notB);
    return matching(rule.a, rule.notA).flatMap(a => bs.filter(b => b !== a).map(b => [a, b]));
  };

  // Draw one rule per kind, in random order, until the palette has enough. Kept rules count too.
  const kindsLeft = KINDS.filter(k => !rules.some(r => r.kind === k));
  while (rules.length < ruleCount && kindsLeft.length) {
    const kind = weightedPick(kindsLeft, k => KIND_WEIGHT[k]);
    kindsLeft.splice(kindsLeft.indexOf(kind), 1);
    const options = ruleData.rules
      .filter(r => r.kind === kind && !avoidRules.includes(r.id) && !rules.some(d => d.id === r.id) && !conflictsWithDealt(r) &&
        (!r.requires || inPalette(r.requires).length) && !inPalette(r.excludes).length)
      .map(rule => ({ rule, targets: targetsFor(rule) }))
      .filter(o => o.targets.length);
    if (!options.length) continue;

    // Prefer rules that suit the slider, and items no other rule has touched.
    const freshness = els => 0.1 ** els.reduce((n, e) => n + timesUsed(e), 0);
    const { rule, targets } = weightedPick(options, o =>
      (o.rule.weight ?? 1) * Math.exp(((heat - 50) / 50) * (o.rule.heat / 8)) * Math.max(...o.targets.map(freshness)));
    const [a, b] = weightedPick(targets, freshness);
    const needed = rule.requires ? [pick(inPalette(rule.requires))] : [];
    const side = rule.text.includes('{side}') ? pick(ruleData.tokens.side) : '';
    rules.push({
      id: rule.id, kind,
      uses: [a, b, ...needed].filter(Boolean).map(e => e.id),
      side, text: ruleText(rule, a, b, side),
    });
  }
  rules.sort((x, y) => KINDS.indexOf(x.kind) - KINDS.indexOf(y.kind));
  return { items, rules };
}

// How a palette came out, on the same 0-100 scales as the sliders.
// mean: average heat of the items, shifted by a third of each constraint's heat. weird: average rarity of the items.
const RARITY_SCORE = { common: 0, uncommon: 33, rare: 67, 'super-rare': 100 };
export function score({ items, rules }, ruleData) {
  const average = valueOf => items.reduce((sum, i) => sum + valueOf(i), 0) / items.length;
  const shift = rules.reduce((sum, r) => sum + ruleData.rules.find(d => d.id === r.id).heat, 0) / 3;
  return {
    mean: Math.round(Math.min(100, Math.max(0, average(i => i.heat) + shift))),
    weird: Math.round(average(i => RARITY_SCORE[i.rarity])),
  };
}

// A palette as link text, for example items=scoop.spinner&rules=feeds.spinner.scoop_one-half.scoop.left
export const toLink = ({ items, rules }) =>
  `items=${items.map(i => i.id).join('.')}&rules=${rules.map(r => [r.id, ...r.uses, r.side].filter(Boolean).join('.')).join('_')}`;

// Returns null if the text holds no palette. complete is false if parts of it are no longer in the data.
export function fromLink(text, elementData, ruleData) {
  const params = new URLSearchParams(text);
  const split = (value, by) => (value || '').split(by).filter(Boolean);
  const itemIds = [...new Set(split(params.get('items'), '.'))], ruleParts = split(params.get('rules'), '_');
  const items = itemIds.map(id => elementData.elements.find(e => e.id === id)).filter(Boolean);
  if (!items.length) return null;
  const rules = ruleParts.map(part => {
    const [id, ...rest] = part.split('.');
    const rule = ruleData.rules.find(r => r.id === id);
    if (!rule) return null;
    const side = rule.text.includes('{side}') ? rest.pop() : '';
    const used = rest.map(useId => items.find(i => i.id === useId));
    const needed = { relationship: 2, playfield: 0, ban: 0 }[rule.kind] ?? 1;
    if (used.length < needed || used.includes(undefined) || (side && !ruleData.tokens.side.includes(side)) || side === undefined) return null;
    return { id, kind: rule.kind, uses: rest, side, text: ruleText(rule, used[0], used[1], side) };
  }).filter(Boolean);
  return { items, rules, complete: items.length === itemIds.length && rules.length === ruleParts.length };
}
