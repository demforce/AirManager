import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { prisma } from '../src/server/db/prisma';
import { bootstrapEmailAdmin } from '../src/server/services/bootstrap-email-admin';

export { bootstrapEmailAdmin };

async function main() {
  try {
    if (process.argv.length !== 3 || !['--apply', '--retry-due'].includes(process.argv[2])) throw new Error('Explicit operator invocation required.');
    const status = await bootstrapEmailAdmin(process.argv[2] === '--retry-due');
    console.log('Admin email onboarding:', status);
    if (status === 'attention' || status === 'uncertain') process.exitCode = 2;
  } finally { await prisma.$disconnect(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => { console.error('Admin email onboarding refused or unavailable.'); process.exitCode = 1; });
}
