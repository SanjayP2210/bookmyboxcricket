import net from 'node:net';

export interface DelayProxy {
  port: number;
  close(): Promise<void>;
}

/**
 * A TCP proxy that holds every chunk back by `oneWayDelayMs` in each direction, to imitate the network round trip
 * between the API (e.g. a Vercel function) and a remote database (Atlas). One round trip costs 2 × oneWayDelayMs.
 * Chunks keep their order: timers of equal length fire in the order they were set.
 */
export async function startDelayProxy(targetHost: string, targetPort: number, oneWayDelayMs: number): Promise<DelayProxy> {
  const sockets = new Set<net.Socket>();

  const server = net.createServer((client) => {
    const upstream = net.connect(targetPort, targetHost);
    for (const socket of [client, upstream]) {
      socket.setNoDelay(true);
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
    }

    const forward = (from: net.Socket, to: net.Socket) => {
      from.on('data', (chunk) => {
        setTimeout(() => {
          if (!to.destroyed) to.write(chunk);
        }, oneWayDelayMs);
      });
      from.on('end', () => {
        setTimeout(() => {
          if (!to.destroyed) to.end();
        }, oneWayDelayMs);
      });
      from.on('error', () => to.destroy());
    };
    forward(client, upstream);
    forward(upstream, client);
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('The delay proxy has no port');

  return {
    port: address.port,
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
