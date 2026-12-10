import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import tls from 'node:tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildConnection } from '../src/config/db';
import { READONLY_OPTION } from '../src/config/db-guard';

/**
 * TLS readiness of the database client, tested offline.
 *
 * What is under test: how the connection settings produced by `buildConnection` (db.ts) behave when the server's
 * certificate is verified. Nothing here touches a real database. A fake server on the loopback interface does the
 * PostgreSQL TLS negotiation (SSLRequest, then a TLS handshake), accepts the startup packet and answers just enough
 * protocol for `select 1`. Certificates are generated at run time with openssl into a temporary folder that is deleted
 * afterwards, so no key or certificate is stored in the repository. The tests are skipped when openssl is missing.
 *
 * `NODE_EXTRA_CA_CERTS` is read once when a Node process starts, so every client runs in a child process that gets
 * (or does not get) that variable. Certificate verification is never switched off in the application code.
 */

function findOpenssl(): string | undefined {
  const candidates = ['openssl', 'C:\\Program Files\\Git\\usr\\bin\\openssl.exe', '/usr/bin/openssl'];
  for (const bin of candidates) {
    try {
      execFileSync(bin, ['version'], { stdio: 'ignore' });
      return bin;
    } catch {
      /* try the next one */
    }
  }
  return undefined;
}

const openssl = findOpenssl();
const describeIfOpenssl = openssl ? describe : describe.skip;

type Seen = { tls: boolean; startup?: Record<string, string>; queries: number };
type Child = { ok: boolean; code: string; message: string };

let dir = '';
const file = (name: string) => path.join(dir, name);

function ossl(args: string[]) {
  execFileSync(openssl!, args, { stdio: 'pipe' });
}

function makeCa(name: string) {
  writeFileSync(
    file(`${name}.cnf`),
    '[req]\ndistinguished_name=dn\nprompt=no\nx509_extensions=ext\n[dn]\nCN=DeepFinCorp test CA ' +
      `${name}\n[ext]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\n`,
  );
  ossl([
    ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
    ...[
      '-days',
      '2',
      '-config',
      file(`${name}.cnf`),
      '-keyout',
      file(`${name}.key`),
      '-out',
      file(`${name}.pem`),
    ],
  ]);
}

function makeServerCert(name: string, ca: string, san: string) {
  writeFileSync(file(`${name}.cnf`), '[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=database\n');
  writeFileSync(
    file(`${name}.ext`),
    `subjectAltName=${san}\nbasicConstraints=CA:FALSE\nextendedKeyUsage=serverAuth\nkeyUsage=digitalSignature\n`,
  );
  ossl([
    ...['req', '-new', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
    ...['-config', file(`${name}.cnf`), '-keyout', file(`${name}.key`), '-out', file(`${name}.csr`)],
  ]);
  ossl([
    ...['x509', '-req', '-in', file(`${name}.csr`), '-CA', file(`${ca}.pem`), '-CAkey', file(`${ca}.key`)],
    ...['-CAcreateserial', '-days', '2', '-extfile', file(`${name}.ext`), '-out', file(`${name}.pem`)],
  ]);
}

/** A fake PostgreSQL server: optional TLS, records what the client sent, never touches data. */
async function fakeServer(cert: string) {
  const seen: Seen = { tls: false, queries: 0 };
  const secureContext = tls.createSecureContext({ cert: read(`${cert}.pem`), key: read(`${cert}.key`) });

  const serve = (socket: net.Socket | tls.TLSSocket, first: Buffer | undefined) => {
    const onData = (buf: Buffer) => {
      if (!seen.startup) {
        const length = buf.readInt32BE(0);
        const parts = buf.subarray(8, length).toString('utf8').split('\0');
        const params: Record<string, string> = {};
        for (let i = 0; i + 1 < parts.length && parts[i]; i += 2) params[parts[i]!] = parts[i + 1]!;
        seen.startup = params;
        const authOk = Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0]); // AuthenticationOk
        const ready = Buffer.from([0x5a, 0, 0, 0, 5, 0x49]); // ReadyForQuery (idle)
        socket.write(Buffer.concat([authOk, ready]));
        return;
      }
      if (buf[0] === 0x51) {
        seen.queries += 1; // simple Query: answer with one text column called "version" (knex asks for it)
        const name = Buffer.from('version\0');
        const field = Buffer.concat([name, int32(0), int16(0), int32(25), int16(-1), int32(-1), int16(0)]);
        const desc = Buffer.concat([Buffer.from([0x54]), int32(4 + 2 + field.length), int16(1), field]);
        const text = Buffer.from('PostgreSQL 16.0 (fake)');
        const row = Buffer.concat([
          Buffer.from([0x44]),
          int32(4 + 2 + 4 + text.length),
          int16(1),
          int32(text.length),
          text,
        ]);
        const tag = Buffer.from('SELECT 1\0');
        const done = Buffer.concat([Buffer.from([0x43]), int32(4 + tag.length), tag]);
        socket.write(Buffer.concat([desc, row, done, Buffer.from([0x5a, 0, 0, 0, 5, 0x49])]));
      }
    };
    socket.on('data', onData);
    socket.on('error', () => undefined);
    if (first) onData(first);
  };

  const server = net.createServer((raw) => {
    raw.on('error', () => undefined);
    raw.once('data', (buf) => {
      if (buf.length === 8 && buf.readInt32BE(4) === 80877103) {
        raw.write('S');
        const secure = new tls.TLSSocket(raw, { isServer: true, secureContext });
        secure.on('secure', () => {
          seen.tls = true;
        });
        serve(secure, undefined);
      } else {
        serve(raw, buf); // no SSLRequest: the client is speaking plain text
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  return { port, seen, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const int32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
};
const int16 = (n: number) => {
  const b = Buffer.alloc(2);
  b.writeInt16BE(n);
  return b;
};
const read = (name: string) => readFileSync(file(name));

const CHILD = `
const pg = require('pg');
const knex = require('knex');
const cfg = JSON.parse(process.env.CONN);
(async () => {
  try {
    if (process.env.VIA === 'knex') {
      const k = knex({ client: 'pg', connection: cfg, pool: { min: 0, max: 2 }, acquireConnectionTimeout: 4000 });
      await k.raw('select 1');
      await k.destroy();
    } else {
      const c = new pg.Client(cfg);
      c.on('error', () => {});
      await c.connect();
      await c.end();
    }
    console.log(JSON.stringify({ ok: true, code: '', message: '' }));
  } catch (e) {
    const code = e.code || (e.cause && e.cause.code) || '';
    console.log(JSON.stringify({ ok: false, code: String(code), message: String(e.message) }));
  }
  process.exit(0);
})();
`;

/** Runs a client in a fresh Node process. `ca` becomes NODE_EXTRA_CA_CERTS; without it the variable is removed. */
function client(opts: {
  port: number;
  ssl: boolean;
  ca?: string;
  query?: string;
  options?: string;
  via?: 'pg' | 'knex';
}): Promise<Child> {
  const url = `postgres://u:p@127.0.0.1:${opts.port}/mock${opts.query ?? ''}`;
  const conn = buildConnection({ url, ssl: opts.ssl, ...(opts.options ? { options: opts.options } : {}) });
  const childEnv: NodeJS.ProcessEnv = { ...process.env, CONN: JSON.stringify(conn), VIA: opts.via ?? 'pg' };
  delete childEnv.NODE_EXTRA_CA_CERTS;
  delete childEnv.PGSSLMODE;
  delete childEnv.PGOPTIONS;
  if (opts.ca) childEnv.NODE_EXTRA_CA_CERTS = file(`${opts.ca}.pem`);
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', CHILD], { cwd: path.join(__dirname, '..'), env: childEnv });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('close', () => {
      try {
        resolve(JSON.parse(out.trim().split('\n').pop()!) as Child);
      } catch {
        reject(new Error(`child produced no result. stderr: ${err.slice(0, 300)}`));
      }
    });
  });
}

async function withServer<T>(cert: string, run: (s: Awaited<ReturnType<typeof fakeServer>>) => Promise<T>) {
  const server = await fakeServer(cert);
  try {
    return await run(server);
  } finally {
    await server.close();
  }
}

describeIfOpenssl('database TLS verification (fake loopback server, generated certificates)', () => {
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'dk-tls-'));
    makeCa('caA'); // the CA the owner would trust (stands in for the provider's CA)
    makeCa('caB'); // a CA nobody trusts
    makeServerCert('srvA', 'caA', 'IP:127.0.0.1,DNS:localhost'); // valid for the address we connect to
    makeServerCert('srvB', 'caB', 'IP:127.0.0.1'); // right address, wrong CA
    makeServerCert('srvName', 'caA', 'DNS:other-host.invalid'); // trusted CA, wrong name
  }, 60000);

  afterAll(() => {
    if (dir && existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  });

  it('DATABASE_SSL=true refuses a certificate from a CA that is not trusted, and sends nothing to the server', async () => {
    await withServer('srvA', async (s) => {
      const r = await client({ port: s.port, ssl: true });
      expect(r.ok).toBe(false);
      expect(r.code).toMatch(/SELF_SIGNED_CERT|UNABLE_TO_VERIFY|CERT/);
      expect(s.seen.startup).toBeUndefined(); // the password-bearing startup packet was never sent
    });
  });

  it('trusts the same server once NODE_EXTRA_CA_CERTS points at its CA, and connects over TLS', async () => {
    await withServer('srvA', async (s) => {
      const r = await client({ port: s.port, ssl: true, ca: 'caA' });
      expect(r.ok).toBe(true);
      expect(s.seen.tls).toBe(true);
      expect(s.seen.startup?.user).toBe('u');
    });
  });

  it('still refuses a certificate signed by a different CA when another CA is trusted', async () => {
    await withServer('srvB', async (s) => {
      const r = await client({ port: s.port, ssl: true, ca: 'caA' });
      expect(r.ok).toBe(false);
      expect(s.seen.startup).toBeUndefined();
    });
  });

  it('refuses a trusted certificate that does not name the host being connected to', async () => {
    await withServer('srvName', async (s) => {
      const r = await client({ port: s.port, ssl: true, ca: 'caA' });
      expect(r.ok).toBe(false);
      expect(r.code).toBe('ERR_TLS_CERT_ALTNAME_INVALID');
      expect(s.seen.startup).toBeUndefined();
    });
  });

  it('carries the read-only startup option over a verified TLS connection', async () => {
    await withServer('srvA', async (s) => {
      const r = await client({ port: s.port, ssl: true, ca: 'caA', options: READONLY_OPTION });
      expect(r.ok).toBe(true);
      expect(s.seen.tls).toBe(true);
      expect(s.seen.startup?.options).toBe(READONLY_OPTION);
    });
  });

  it('applies certificate verification to pooled connections (knex), not just a single client', async () => {
    await withServer('srvA', async (s) => {
      const bad = await client({ port: s.port, ssl: true, via: 'knex' });
      expect(bad.ok).toBe(false);
      expect(s.seen.startup).toBeUndefined();
      const good = await client({ port: s.port, ssl: true, ca: 'caA', via: 'knex' });
      expect(good.ok).toBe(true);
      expect(s.seen.tls).toBe(true);
      expect(s.seen.queries).toBeGreaterThanOrEqual(1);
    });
  });

  it('DATABASE_SSL=false sends no TLS request at all, even to a server that offers TLS', async () => {
    await withServer('srvA', async (s) => {
      const r = await client({ port: s.port, ssl: false });
      expect(r.ok).toBe(true);
      expect(s.seen.tls).toBe(false);
      expect(s.seen.startup?.user).toBe('u'); // user and database travel in plain text
    });
  });
});

/**
 * A `sslmode`, `ssl` or similar parameter in DATABASE_URL used to replace the verified-TLS setting built from
 * DATABASE_SSL (Step 2G, finding F2). Those URLs are now refused before any client is created, so no connection
 * can reach the server below with weaker settings. The full parameter list is covered in tls-enforcement.test.ts.
 */
describeIfOpenssl('TLS parameters in DATABASE_URL (refused before connecting)', () => {
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'dk-tls-'));
    makeCa('caA');
    makeServerCert('srvA', 'caA', 'IP:127.0.0.1,DNS:localhost');
  }, 60000);

  afterAll(() => {
    if (dir && existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  });

  it.each(['sslmode=no-verify', 'sslmode=disable', 'uselibpqcompat=true&sslmode=require', 'ssl=no-verify'])(
    'never reaches the server with %s',
    async (query) => {
      await withServer('srvA', async (s) => {
        expect(() =>
          buildConnection({ url: `postgres://u:p@127.0.0.1:${s.port}/mock?${query}`, ssl: true }),
        ).toThrow(/may not use the TLS query parameter/);
        expect(s.seen.startup).toBeUndefined();
        expect(s.seen.tls).toBe(false);
      });
    },
  );
});
