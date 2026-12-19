type Level = 'info' | 'warn' | 'error';

function format(level: Level, message: string, meta?: unknown): string {
  const line = `${new Date().toISOString()} [${level.toUpperCase()}] ${message}`;
  if (meta === undefined) return line;
  if (meta instanceof Error) return `${line} — ${meta.stack ?? meta.message}`;
  try {
    return `${line} ${JSON.stringify(meta)}`;
  } catch {
    return `${line} ${String(meta)}`;
  }
}

export interface Logger {
  info(message: string, meta?: unknown): void;
  warn(message: string, meta?: unknown): void;
  error(message: string, meta?: unknown): void;
}

export const logger: Logger = {
  info: (message, meta) => console.log(format('info', message, meta)),
  warn: (message, meta) => console.warn(format('warn', message, meta)),
  error: (message, meta) => console.error(format('error', message, meta)),
};

export const silentLogger: Logger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};
