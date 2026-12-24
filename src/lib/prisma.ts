import { PrismaClient } from '../generated/prisma/client'

// Never let a preview fall back to a shared production DATABASE_URL.
const url = process.env.VERCEL_ENV === 'preview' ? process.env.PREVIEW_DATABASE_URL : process.env.DATABASE_URL

const prisma = url ? new PrismaClient({ datasourceUrl: url }) : null

export default prisma
