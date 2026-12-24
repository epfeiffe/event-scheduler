import { execFileSync } from 'node:child_process'

if (process.env.VERCEL_ENV === 'production') {
  execFileSync('prisma', ['migrate', 'deploy'], { stdio: 'inherit' })
}
