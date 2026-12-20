export interface ShutdownResource {
  name: string;
  close: () => Promise<void>;
}


export function createGracefulShutdown(
  resources: ShutdownResource[],
  timeoutMs = 10_000
): () => Promise<void> {
  let shutdownPromise: Promise<void> | null = null;

  return () => {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    shutdownPromise = (async () => {
      const timer = setTimeout(() => {
        console.error(`Graceful shutdown timed out after ${timeoutMs}ms`);
      }, timeoutMs);
      timer.unref();

      try {
        for (const resource of resources) {
          try {
            await resource.close();
          } catch (err) {
            console.error(`Error closing ${resource.name}:`, err);
          }
        }
      } finally {
        clearTimeout(timer);
      }
    })();

    return shutdownPromise;
  };
}
