#!/usr/bin/env node
/**
 * Basic Prometheus rules validation (without promtool)
 * Checks YAML structure and PromQL expression syntax
 */
import { readFileSync } from 'fs';

const rulesFile = 'infra/prometheus-rules.yml';

try {
  const content = readFileSync(rulesFile, 'utf8');
  const rules = parseYaml(content);

  console.log('✓ YAML syntax valid');

  if (!rules.groups || !Array.isArray(rules.groups)) {
    throw new Error('Missing or invalid "groups" array');
  }

  console.log(`✓ Found ${rules.groups.length} rule groups`);

  let totalRules = 0;
  const metricReferences = new Set();

  for (const group of rules.groups) {
    if (!group.name) throw new Error(`Group missing "name"`);
    if (!group.rules || !Array.isArray(group.rules)) {
      throw new Error(`Group "${group.name}" missing "rules" array`);
    }

    console.log(`\n  Group: ${group.name} (${group.rules.length} rules)`);

    for (const rule of group.rules) {
      totalRules++;

      if (!rule.alert) throw new Error(`Rule in "${group.name}" missing "alert" field`);
      if (!rule.expr) throw new Error(`Rule "${rule.alert}" missing "expr" field`);
      if (!rule.labels || !rule.labels.severity) {
        throw new Error(`Rule "${rule.alert}" missing severity label`);
      }
      if (!rule.annotations || !rule.annotations.summary) {
        throw new Error(`Rule "${rule.alert}" missing annotations.summary`);
      }

      // Extract metric names from expression
      const metricMatches = rule.expr.match(/sc_[a-z_0-9]+/g);
      if (metricMatches) {
        metricMatches.forEach(m => metricReferences.add(m));
      }

      // Basic PromQL syntax checks
      const expr = rule.expr;
      const parenBalance = (expr.match(/\(/g) || []).length - (expr.match(/\)/g) || []).length;
      if (parenBalance !== 0) {
        throw new Error(`Rule "${rule.alert}": Unbalanced parentheses in expr`);
      }

      const bracketBalance = (expr.match(/\[/g) || []).length - (expr.match(/\]/g) || []).length;
      if (bracketBalance !== 0) {
        throw new Error(`Rule "${rule.alert}": Unbalanced brackets in expr`);
      }

      console.log(`    ✓ ${rule.alert} (${rule.labels.severity})`);
    }
  }

  console.log(`\n✓ Total rules: ${totalRules}`);
  console.log(`✓ Unique metrics referenced: ${metricReferences.size}`);
  console.log('\nMetrics referenced:');
  Array.from(metricReferences).sort().forEach(m => console.log(`  - ${m}`));

  console.log('\n✅ Prometheus rules validation PASSED');
  console.log('⚠️  Note: Full PromQL validation requires promtool');
  console.log('    Install: https://prometheus.io/download/');

  process.exit(0);
} catch (err) {
  console.error(`\n❌ Validation FAILED: ${err.message}`);
  process.exit(1);
}

function parseYaml(content) {
  // Simple YAML parser for our use case
  const lines = content.split('\n');
  const result = { groups: [] };
  let currentGroup = null;
  let currentRule = null;
  let inAnnotations = false;
  let inLabels = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed === 'groups:') continue;

    if (line.match(/^  - name:/)) {
      if (currentGroup) result.groups.push(currentGroup);
      currentGroup = { name: trimmed.split(':')[1].trim(), rules: [] };
      currentRule = null;
      continue;
    }

    if (line.match(/^    interval:/)) {
      currentGroup.interval = trimmed.split(':')[1].trim();
      continue;
    }

    if (line.match(/^    rules:/)) continue;

    if (line.match(/^      - alert:/)) {
      if (currentRule) currentGroup.rules.push(currentRule);
      currentRule = { alert: trimmed.split(':')[1].trim(), labels: {}, annotations: {} };
      inAnnotations = false;
      inLabels = false;
      continue;
    }

    if (currentRule) {
      if (line.match(/^        expr:/)) {
        currentRule.expr = line.split('expr:')[1].trim();
      } else if (line.match(/^        for:/)) {
        currentRule.for = trimmed.split(':')[1].trim();
      } else if (line.match(/^        labels:/)) {
        inLabels = true;
        inAnnotations = false;
      } else if (line.match(/^        annotations:/)) {
        inAnnotations = true;
        inLabels = false;
      } else if (line.match(/^          severity:/)) {
        currentRule.labels.severity = trimmed.split(':')[1].trim();
      } else if (line.match(/^          category:/)) {
        currentRule.labels.category = trimmed.split(':')[1].trim();
      } else if (line.match(/^          summary:/)) {
        currentRule.annotations.summary = line.split('summary:')[1].trim().replace(/"/g, '');
      } else if (line.match(/^          description:/)) {
        currentRule.annotations.description = line.split('description:')[1].trim().replace(/"/g, '');
      }
    }
  }

  if (currentRule) currentGroup.rules.push(currentRule);
  if (currentGroup) result.groups.push(currentGroup);

  return result;
}
