import 'dotenv/config';
import { setTimeout as sleep } from 'node:timers/promises';
import { sampleAccessTransport } from '../src/server/services/access-transport-health';
import { prisma } from '../src/server/db/prisma';

async function main() {
  const once = process.argv.includes('--once');
  try {
    do {
      try { await sampleAccessTransport(); }
      catch {
        console.error('Email access transport monitor sample unavailable.');
        if (once) process.exitCode = 1;
      }
      if (!once) await sleep(30_000);
    } while (!once);
  } finally { await prisma.$disconnect(); }
}
main().catch(() => { console.error('Email access transport monitor unavailable.'); process.exitCode = 1; });
