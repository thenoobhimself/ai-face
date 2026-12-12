import axe from 'axe-core'
import { expect } from 'vitest'

/**
 * Automated WCAG 2.2 A/AA checks with axe-core. jsdom has no layout, so rules that need
 * rendering (color-contrast) are off here: contrast is guaranteed by the design tokens.
 */
export async function expectNoA11yViolations(root: Element = document.body) {
  const results = await axe.run(root, {
    runOnly: {
      type: 'tag',
      values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
    },
    rules: { 'color-contrast': { enabled: false } },
  })
  const summary = results.violations.map(
    (v) =>
      `${v.id} (${v.impact ?? '?'}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(' ')).join('\n  ')}`,
  )
  expect(summary, summary.join('\n\n')).toEqual([])
}
