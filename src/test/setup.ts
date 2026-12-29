import '@testing-library/jest-dom/vitest'

// jsdom lacks browser canvas; stub getContext to null explicitly so code paths
// that require canvas fail fast with our own error message in tests.
// (Node-environment test files have no HTMLCanvasElement — skip safely.)
if (typeof HTMLCanvasElement !== 'undefined') {
  const originalGetContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    ...args: Parameters<HTMLCanvasElement['getContext']>
  ): ReturnType<HTMLCanvasElement['getContext']> {
    try {
      return originalGetContext.apply(this, args)
    } catch {
      return null
    }
  } as HTMLCanvasElement['getContext']
}
