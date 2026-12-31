/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'web-does-not-load-mcp',
      severity: 'error',
      from: { path: '^apps/web/' },
      to: { path: '^packages/mcp/' }
    },
    {
      name: 'layers-do-not-control-interaction',
      severity: 'error',
      from: { path: '^packages/renderer/src/layers/' },
      to: { path: '^packages/renderer/src/interaction/' }
    },
    {
      name: 'remote-does-not-load-local-bridge',
      severity: 'error',
      from: { path: '^packages/mcp/src/(remote/|remote-entry|server)' },
      to: { path: '^packages/mcp/src/(index|cli|local/)|node_modules/ws/' }
    },
    {
      name: 'web-store-does-not-import-ui',
      severity: 'error',
      from: { path: '^apps/web/src/store/' },
      to: { path: '^apps/web/src/.*[.]tsx$' }
    },
    {
      name: 'surface-is-independent-of-floorplan',
      severity: 'error',
      from: { path: '^packages/core/src/placement/surface[.]ts$' },
      to: { path: '^packages/core/src/(floorplan|engine)/' }
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Forbid circular dependencies across workspace packages.',
      from: {},
      to: { circular: true }
    },
    {
      name: 'no-node-in-headless',
      severity: 'error',
      comment: 'Platform-neutral packages cannot call Node built-ins.',
      from: { path: '^packages/(schema|catalog|core)/src/' },
      to: { dependencyTypes: ['core'] }
    },
    {
      name: 'no-production-imports-from-tests',
      severity: 'error',
      comment: 'Production code cannot import tests, fixtures, mocks or test frameworks.',
      from: { path: '^(packages|apps)/[^/]+/src/' },
      to: {
        path: '(^|/)(tests?|__tests__|fixtures|mocks|__mocks__|vitest|@vitest|fast-check|@playwright|playwright|playwright-core)(/|$)|\\.(test|spec)\\.[cm]?[jt]sx?$'
      }
    },
    {
      name: 'schema-is-leaf',
      severity: 'error',
      comment: '@traceroom/schema must stay a pure contract layer.',
      from: { path: '^packages/schema' },
      to: {
        path: '^(packages/(core|catalog|renderer|mcp)|apps/)|node_modules/(three|react)'
      }
    },
    {
      name: 'core-is-headless',
      severity: 'error',
      comment: '@traceroom/core must never import rendering, React, or Node-only APIs.',
      from: { path: '^packages/core' },
      to: {
        path: '^(packages/(renderer|mcp)|apps/)|node_modules/(three|react|react-dom|ws)'
      }
    },
    {
      name: 'catalog-is-headless',
      severity: 'error',
      comment: '@traceroom/catalog must stay decoupled from renderer and UI.',
      from: { path: '^packages/catalog' },
      to: {
        path: '^(packages/(core|renderer|mcp)|apps/)|node_modules/(three|react|react-dom|ws)'
      }
    },
    {
      name: 'renderer-decoupled-from-ui',
      severity: 'error',
      comment: '@traceroom/renderer must stay decoupled from React and MCP.',
      from: { path: '^packages/renderer' },
      to: {
        path: '^(packages/mcp|apps/)|node_modules/(react|react-dom)'
      }
    }
  ],
  options: {
    // Only ignore workspace outputs. Dependencies such as Vitest publish their entry in dist/.
    exclude: { path: '^(packages|apps)/[^/]+/(dist|coverage)/|^(dist|coverage)/' },
    doNotFollow: {
      path: 'node_modules'
    },
    tsConfig: { fileName: 'tsconfig.arch.json' },
    tsPreCompilationDeps: true
  }
}
