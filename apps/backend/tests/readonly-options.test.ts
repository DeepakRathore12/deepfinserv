import net from 'node:net';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { buildConnection } from '../src/config/db';
import { READONLY_OPTION } from '../src/config/db-guard';

/**
 * Does the PostgreSQL client send the read-only option to the server, and does a server honour it?
 *
 *  - The first group starts a fake "server" on the loopback interface that only records the connection handshake.
 *    It speaks no SQL and no real database is involved.
 *  - The last group runs against the disposable local test database (TEST_DATABASE_URL, checked by global-setup).
 *    It never writes: the one write attempt is expected to be refused by PostgreSQL.
 */
type Startup = Record<string, string>;

/** Connects a pg Client to a fake server and returns the parameters from the startup packet. */
function captureStartup(config: ReturnType<typeof buildConnection>): Promise<Startup> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no startup packet received')), 5000);
    const server = net.createServer((socket) => {
      socket.once('data', (buf) => {
        const length = buf.readInt32BE(0);
        const parts = buf.subarray(8, length).toString('utf8').split('\0');
        const params: Startup = { protocol: String(buf.readInt32BE(4)) };
        for (let i = 0; i + 1 < parts.length && parts[i]; i += 2) params[parts[i]!] = parts[i + 1]!;
        clearTimeout(timer);
        socket.destroy();
        server.close();
        resolve(params);
      });
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      const client = new pg.Client({
        ...(config as pg.ClientConfig),
        connectionString: `postgres://u:p@127.0.0.1:${port}/mock`,
      });
      client.on('error', () => undefined);
      client.connect().catch(() => undefined);
    });
  });
}

const savedPgOptions = process.env.PGOPTIONS;
afterEach(() => {
  if (savedPgOptions === undefined) delete process.env.PGOPTIONS;
  else process.env.PGOPTIONS = savedPgOptions;
});

describe('buildConnection', () => {
  it('is unchanged when read-only mode is off', () => {
    expect(buildConnection({ url: 'postgres://h/db', ssl: false })).toEqual({
      connectionString: 'postgres://h/db',
      ssl: false,
    });
    expect(buildConnection({ url: 'postgres://h/db', ssl: true })).toEqual({
      connectionString: 'postgres://h/db',
      ssl: { rejectUnauthorized: true },
    });
  });

  it('adds only the startup options for a read-only run, and leaves the URL and TLS choice alone', () => {
    expect(buildConnection({ url: 'postgres://h/db', ssl: false, options: READONLY_OPTION })).toEqual({
      connectionString: 'postgres://h/db',
      ssl: false,
      options: READONLY_OPTION,
    });
  });
});

describe('PostgreSQL client handshake (fake loopback server, no database)', () => {
  it('sends the read-only option when the connection config carries it', async () => {
    delete process.env.PGOPTIONS;
    const startup = await captureStartup(buildConnection({ url: 'x', ssl: false, options: READONLY_OPTION }));
    expect(startup.protocol).toBe(String(196608)); // protocol 3.0 startup, no TLS request first
    expect(startup.options).toBe(READONLY_OPTION);
    expect(startup.user).toBe('u');
    expect(startup.database).toBe('mock');
  });

  it('sends no options at all when read-only mode is off and PGOPTIONS is unset', async () => {
    delete process.env.PGOPTIONS;
    const startup = await captureStartup(buildConnection({ url: 'x', ssl: false }));
    expect(startup).not.toHaveProperty('options');
  });

  it('also honours the PGOPTIONS environment variable (the client falls back to it)', async () => {
    process.env.PGOPTIONS = READONLY_OPTION;
    const startup = await captureStartup(buildConnection({ url: 'x', ssl: false }));
    expect(startup.options).toBe(READONLY_OPTION);
  });

  it('prefers the explicit connection option over PGOPTIONS', async () => {
    process.env.PGOPTIONS = '-c search_path=elsewhere';
    const startup = await captureStartup(buildConnection({ url: 'x', ssl: false, options: READONLY_OPTION }));
    expect(startup.options).toBe(READONLY_OPTION);
  });
});

describe('PostgreSQL server behaviour (disposable local test database)', () => {
  async function session(options?: string) {
    const config = buildConnection({ url: process.env.DATABASE_URL!, ssl: false, options });
    const client = new pg.Client(config as pg.ClientConfig);
    await client.connect();
    return client;
  }

  it('makes the session read-only when the option is sent, and refuses a write', async () => {
    const client = await session(READONLY_OPTION);
    try {
      expect(
        (await client.query('show default_transaction_read_only')).rows[0].default_transaction_read_only,
      ).toBe('on');
      expect((await client.query('show transaction_read_only')).rows[0].transaction_read_only).toBe('on');
      await expect(client.query('create table readonly_probe_must_not_exist (i int)')).rejects.toMatchObject({
        code: '25006', // read_only_sql_transaction
      });
    } finally {
      await client.end();
    }
  });

  it('keeps ordinary sessions writable when the option is not sent', async () => {
    const client = await session();
    try {
      expect(
        (await client.query('show default_transaction_read_only')).rows[0].default_transaction_read_only,
      ).toBe('off');
    } finally {
      await client.end();
    }
  });
});
