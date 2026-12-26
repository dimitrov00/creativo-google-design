// Public entries are derived from implementations, independently of tsconfig.
// This also catches a newly added file that its owner forgot to export.
export const DOMAIN_SRC = 'libs/domains/src';
export const DOMAIN_PREFIX = '@creativo/domains/';
export const OWNERS = new Set([
  'foundation',
  'contracts',
  'identity',
  'team',
  'customers',
  'catalog',
  'scheduling',
  'booking',
  'waitlist',
  'loyalty',
  'notifications',
  'analytics',
  'marketing',
  'governance',
]);

// These entries have callers which cannot import their owner's entire tier.
// Keep the file in its tier so the same purity and coverage rules apply.
const focused = new Map([
  ['booking/systems/appointment-index.system.ts', 'indexing'],
  ['customers/systems/client-stats.system.ts', 'statistics'],
  ...[
    'client-query',
    'customer-record',
    'search-fields',
    'visit-list',
    'visit-sides',
  ].map((name) => ['customers/systems/' + name + '.system.ts', 'records']),
  ...['audit', 'governed-change'].map((name) => [
    'governance/systems/' + name + '.system.ts',
    'audit',
  ]),
  ...['coupon-grant', 'discount', 'voucher'].map((name) => [
    'loyalty/systems/' + name + '.system.ts',
    'redemption',
  ]),
  ...['resolve-shop-zone', 'shop-zone-read'].map((name) => [
    'scheduling/pipelines/' + name + '.pipeline.ts',
    'zone',
  ]),
]);

export function domainFile(path) {
  if (!path.startsWith(DOMAIN_SRC + '/')) return null;
  const relative = path.slice(DOMAIN_SRC.length + 1);
  const [owner, tier, ...rest] = relative.split('/');
  if (!OWNERS.has(owner) || !tier || rest.length === 0) return null;
  const leaf = rest.join('/');
  const barrel = leaf === 'index.ts' || leaf.endsWith('.api.ts');
  const name = leaf.endsWith('.api.ts')
    ? leaf.slice(0, -7)
    : (focused.get(relative) ?? tier);
  return { owner, tier, barrel, alias: DOMAIN_PREFIX + owner + '/' + name };
}

export function domainEntries(files) {
  const entries = new Map();
  for (const path of files.keys()) {
    const file = domainFile(path);
    if (
      !file ||
      file.barrel ||
      !path.endsWith('.ts') ||
      /(?:\.spec|\.type-spec|\.test|\.d)\.ts$/.test(path)
    )
      continue;
    const { owner, tier, alias } = file;
    if (!entries.has(alias))
      entries.set(alias, { owner, tier, members: [], path });
    const entry = entries.get(alias);
    entry.members.push(path);
    if (entry.members.length > 1) {
      const name = alias.split('/').at(-1);
      const leaf = name === tier ? 'index.ts' : name + '.api.ts';
      entry.path = [DOMAIN_SRC, owner, tier, leaf].join('/');
    }
  }
  return entries;
}

/** A same-tier edge across owners is legal if the runtime graph stays acyclic.
 * Within one owner and tier, a sibling must be imported directly. */
export function domainBreach(path, specifier, entries, tiers, isSpec) {
  const from = domainFile(path);
  if (!from)
    return 'Expected a domain owner and tier under ' + DOMAIN_SRC + '.';
  if (!tiers.has(from.tier)) return 'Unknown domain tier ' + from.tier + '.';
  if (specifier.startsWith('./')) {
    if (specifier.split('/').includes('..'))
      return 'Parent traversal is forbidden in domains.';
    if (/^\.\/(?:index|[^/]+\.api)(?:\.ts)?$/.test(specifier))
      return 'Import the sibling file directly.';
    return null;
  }
  if (specifier.startsWith('.'))
    return 'Parent traversal is forbidden in domains.';
  if (!specifier.startsWith(DOMAIN_PREFIX)) {
    if (
      specifier.startsWith('@creativo/') ||
      specifier.startsWith('@core/') ||
      specifier.startsWith('@showcase/')
    ) {
      return 'Domain code may only use domain entries from the workspace.';
    }
    return null;
  }
  const to = entries.get(specifier);
  if (!to) return 'Unknown domain entry ' + specifier + '.';
  if (from.owner === to.owner && from.tier === to.tier)
    return 'Import a sibling directly instead of its own entry.';
  if (isSpec || from.tier === 'testing') return null;
  if (to.tier === 'testing') return 'Test support is reserved for tests.';
  if (from.owner === 'foundation' && to.owner !== 'foundation')
    return 'Foundation cannot depend on business owners or contracts.';
  if (to.tier !== from.tier && !tiers.get(from.tier).includes(to.tier)) {
    return from.tier + ' cannot import ' + to.tier + ' from ' + specifier + '.';
  }
  return null;
}
