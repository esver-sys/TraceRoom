/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Forbid circular dependencies across workspace packages.',
      from: {},
      to: { circular: true }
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
        path: '^(packages/(renderer|mcp)|apps/)|node_modules/(three|react|react-dom)'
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
    doNotFollow: {
      path: 'node_modules'
    },
    tsPreCompilationDeps: true
  }
}
